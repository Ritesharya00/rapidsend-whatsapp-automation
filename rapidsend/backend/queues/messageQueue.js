/**
 * Message Queue using p-queue (no Redis needed).
 * One queue per WhatsApp number, concurrency 1.
 * Round Robin contact distribution.
 * 3-layer delay: random + batch break + night mode.
 */

const PQueue = require('p-queue').default;
const path = require('path');
const fs = require('fs');
const { run, get, all } = require('../db');
const { sendPDFWithCaption, sendText } = require('../whatsapp/sender');
const { personalize } = require('../utils/templateEngine');
const { applyDelay, isDailyLimitReached } = require('../utils/delayManager');
const { recordFailure, recordSuccess, isBanned } = require('../utils/banDetector');

const queues = {};      // { phone: PQueue }
const queueStats = {};  // { phone: { sent, failed, total } }
const pausedQueues = new Set();
let io = null;

function setIO(socketIO) { io = socketIO; }

function getOrCreateQueue(phone) {
  if (!queues[phone]) {
    queues[phone] = new PQueue({ concurrency: 1 });
    queueStats[phone] = { sent: 0, failed: 0, total: 0, active: false };
  }
  return queues[phone];
}

/**
 * Enqueue an entire campaign for sending.
 * Round Robin: contacts[i] → waNumbers[i % waNumbers.length]
 */
async function enqueueCampaign(campaign, contacts, waNumbers) {
  if (!waNumbers || waNumbers.length === 0) {
    throw new Error('No WhatsApp numbers provided');
  }
  if (!contacts || contacts.length === 0) {
    throw new Error('No contacts to send to');
  }

  // Update campaign to running
  await run("UPDATE campaigns SET status = 'running', started_at = CURRENT_TIMESTAMP WHERE id = ?", [campaign.id]);

  for (let i = 0; i < contacts.length; i++) {
    const contact = contacts[i];
    const senderNumber = waNumbers[i % waNumbers.length];
    const queue = getOrCreateQueue(senderNumber);

    queueStats[senderNumber].total++;
    queueStats[senderNumber].active = true;

    queue.add(async () => {
      // Check if paused
      while (pausedQueues.has(senderNumber)) {
        await new Promise(r => setTimeout(r, 2000));
      }

      await processMessage({
        campaignId: campaign.id,
        contactPhone: contact.phone,
        contactName: contact.name || 'Friend',
        contactCity: contact.city || '',
        contactCompany: contact.company || '',
        senderNumber,
        pdfFilename: campaign.pdf_filename,
        templateText: campaign.template_text,
        messageIndex: i
      });
    }).catch(err => {
      console.error(`Queue task error for ${contact.phone}:`, err.message);
    });
  }
}

// Before enqueueing any message, validate JID
function isValidIndividualJid(jid) {
  return jid.endsWith('@s.whatsapp.net')
    && !jid.includes('@g.us')
    && !jid.includes('@broadcast');
}

/**
 * Process a single message — the core send logic.
 */
async function processMessage(job) {
  const { campaignId, contactPhone, contactName, contactCity, contactCompany, senderNumber, pdfFilename, templateText, messageIndex } = job;

  try {
    const { formatForWhatsApp } = require('../utils/phoneUtils');
    const jid = formatForWhatsApp(contactPhone);
    if (!isValidIndividualJid(jid)) {
      console.error('Invalid JID, skipping:', jid);
      return;
    }

    // 0. Verify campaign still exists (it may have been deleted by the user)
    const campaignExists = await get("SELECT id FROM campaigns WHERE id = ?", [campaignId]);
    if (!campaignExists) {
      console.log(`[Queue] Aborting orphaned message for deleted campaign ${campaignId}`);
      return;
    }

    // 1. Check duplicate (already sent in this campaign)
    const alreadySent = await get(
      "SELECT id FROM messages WHERE campaign_id = ? AND contact_phone = ? AND status NOT IN ('failed', 'queued')",
      [campaignId, contactPhone]
    );
    if (alreadySent) {
      return;
    }

    // 2. Check blacklist
    const blacklisted = await get('SELECT id FROM blacklist WHERE phone = ?', [contactPhone]);
    if (blacklisted) {
      await run(
        "UPDATE messages SET status = 'skipped' WHERE campaign_id = ? AND contact_phone = ?",
        [campaignId, contactPhone]
      );
      return;
    }

    // 3. Check if sender is banned
    if (isBanned(senderNumber)) {
      await run("UPDATE wa_numbers SET status = 'idle' WHERE phone = ?", [senderNumber]);
      if (io) io.emit('wa:banned', { phone: senderNumber });
      return;
    }

    // 4. Check daily limit
    const limitReached = await isDailyLimitReached(senderNumber);
    if (limitReached) {
      console.log(`📊 Daily limit reached for ${senderNumber}, waiting until tomorrow`);
      // Wait until midnight + some buffer
      const now = new Date();
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 5, 0, 0); // 12:05 AM
      const waitMs = tomorrow - now;
      await new Promise(r => setTimeout(r, Math.min(waitMs, 3600000))); // max 1 hour wait
    }

    // 5. Apply 3-layer delay (random + batch break + night mode)
    await applyDelay(messageIndex);

    // 6. Verify session exists
    const { sessions } = require('../whatsapp/sessionManager');
    const session = sessions[senderNumber];
    if (!session || !session.sock || session.status !== 'connected') {
      throw new Error(`No active session for ${senderNumber}`);
    }
    const sock = session.sock;

    // 7. Personalize caption
    const caption = personalize(templateText, {
      name: contactName,
      phone: contactPhone,
      city: contactCity,
      company: contactCompany
    });

    console.log(`[DEBUG] Queue processing message for ${contactPhone} via ${senderNumber}`);

    // 8. Update status to sending
    await run(
      "UPDATE messages SET status = 'sending' WHERE campaign_id = ? AND contact_phone = ?",
      [campaignId, contactPhone]
    );

    // 9. Send the message
    const pdfPath = pdfFilename ? path.join(__dirname, '../pdfs', pdfFilename) : null;

    console.log(`[DEBUG] Calling sender for ${contactPhone}. PDF: ${pdfPath}`);

    let sendResult;
    if (pdfPath && fs.existsSync(pdfPath)) {
      sendResult = await sendPDFWithCaption(sock, contactPhone, pdfPath, caption);
    } else {
      sendResult = await sendText(sock, contactPhone, caption);
    }
    const messageId = sendResult?.key?.id || null;

    // 10. Update DB on success
    await run(
      "UPDATE messages SET status = 'sent', message_sent_at = CURRENT_TIMESTAMP WHERE campaign_id = ? AND contact_phone = ?",
      [campaignId, contactPhone]
    );
    await run("UPDATE campaigns SET sent_count = sent_count + 1 WHERE id = ?", [campaignId]);
    await run("UPDATE wa_numbers SET last_active = CURRENT_TIMESTAMP WHERE phone = ?", [senderNumber]);

    // Also log to conversation history so it appears in Chat
    await run(
      'INSERT OR IGNORE INTO conversations (phone, name, campaign_id, step, data, lang, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [contactPhone, contactName, campaignId, 'INITIAL', '{}', 'hindi', 'active']
    );

    const cachedStatus = require('../whatsapp/sessionManager').getRecentReceipt(messageId);
    await run(
      'INSERT INTO conversation_messages (phone, role, content, attachment, message_id, status) VALUES (?, ?, ?, ?, ?, ?)',
      [contactPhone, 'assistant', caption, pdfFilename || '', messageId, cachedStatus || 'sent']
    );
    await run(
      'UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE phone = ?',
      [contactPhone]
    );

    recordSuccess(senderNumber);
    queueStats[senderNumber].sent++;

    // 11. Check campaign completion
    const campaign = await get('SELECT sent_count, total_contacts FROM campaigns WHERE id = ?', [campaignId]);
    if (campaign && campaign.sent_count >= campaign.total_contacts) {
      await run("UPDATE campaigns SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?", [campaignId]);
      if (io) io.emit('campaign:complete', { campaignId });
    }

    // 12. Emit progress
    if (io) {
      io.emit('campaign:progress', {
        campaignId,
        sent: campaign?.sent_count || 0,
        total: campaign?.total_contacts || 0,
        senderNumber
      });
    }

  } catch (err) {
    console.error(`Send failed [${contactPhone} via ${senderNumber}]:`, err.message);

    // Update failure
    await run(
      "UPDATE messages SET retry_count = retry_count + 1 WHERE campaign_id = ? AND contact_phone = ?",
      [campaignId, contactPhone]
    );

    const msgRow = await get(
      'SELECT retry_count FROM messages WHERE campaign_id = ? AND contact_phone = ?',
      [campaignId, contactPhone]
    );
    const retryCount = msgRow?.retry_count || 0;
    const maxRetries = 3;

    const banResult = recordFailure(senderNumber);
    queueStats[senderNumber].failed++;

    if (retryCount >= maxRetries) {
      await run(
        "UPDATE messages SET status = 'failed' WHERE campaign_id = ? AND contact_phone = ?",
        [campaignId, contactPhone]
      );
      // Still count toward sent for campaign progress
      await run("UPDATE campaigns SET sent_count = sent_count + 1 WHERE id = ?", [campaignId]);
    }

    if (banResult.isBanned) {
      await run("UPDATE wa_numbers SET status = 'idle' WHERE phone = ?", [senderNumber]);
      if (io) io.emit('wa:banned', { phone: senderNumber });
    }

    if (io) {
      io.emit('message:failed', { campaignId, phone: contactPhone, error: err.message });
    }

    // Retry: re-add to queue if under max retries
    if (retryCount < maxRetries) {
      const queue = getOrCreateQueue(senderNumber);
      queue.add(async () => {
        await new Promise(r => setTimeout(r, 30000)); // 30s backoff
        await processMessage({ ...job, messageIndex: job.messageIndex + 1000 }); // offset to avoid same batch timings
      }).catch(() => {});
    }
  }
}

function pauseQueue(phone) {
  pausedQueues.add(phone);
  if (queueStats[phone]) queueStats[phone].active = false;
}

function resumeQueue(phone) {
  pausedQueues.delete(phone);
  if (queueStats[phone]) queueStats[phone].active = true;
}

function getQueueStats() {
  const stats = {};
  for (const [phone, s] of Object.entries(queueStats)) {
    const queue = queues[phone];
    stats[phone] = {
      ...s,
      pending: queue ? queue.size : 0,
      isPaused: pausedQueues.has(phone)
    };
  }
  return stats;
}

/**
 * Resume campaigns stuck in 'running' status after server restart.
 * The p-queue is in-memory, so all tasks are lost on restart.
 * This function finds stuck campaigns and re-enqueues unsent messages.
 */
async function resumeStuckCampaigns() {
  try {
    const stuckCampaigns = await all(
      "SELECT * FROM campaigns WHERE status IN ('running', 'paused')"
    );

    if (stuckCampaigns.length === 0) {
      console.log('📋 No stuck campaigns to resume');
      return;
    }

    console.log(`📋 Found ${stuckCampaigns.length} stuck campaign(s) to resume...`);

    for (const campaign of stuckCampaigns) {
      try {
        // Get unsent messages for this campaign
        const unsentMessages = await all(
          "SELECT DISTINCT contact_phone, contact_name, sender_number FROM messages WHERE campaign_id = ? AND status IN ('queued', 'sending')",
          [campaign.id]
        );

        if (unsentMessages.length === 0) {
          // All messages sent/failed — mark campaign as completed
          await run("UPDATE campaigns SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ?", [campaign.id]);
          console.log(`  ✅ Campaign "${campaign.name}" (id:${campaign.id}) — all messages processed, marked complete`);
          continue;
        }

        // Get connected WA numbers that were used in this campaign
        const senderNumbers = [...new Set(unsentMessages.map(m => m.sender_number))];
        const connectedNumbers = await all(
          "SELECT phone FROM wa_numbers WHERE status = 'connected' AND phone IN (" +
          senderNumbers.map(() => '?').join(',') + ')',
          senderNumbers
        );

        if (connectedNumbers.length === 0) {
          console.log(`  ⚠️ Campaign "${campaign.name}" (id:${campaign.id}) — no connected WA numbers, skipping resume (will retry next restart)`);
          continue;
        }

        const activeNumbers = connectedNumbers.map(r => r.phone);

        // Build contacts list from unsent messages
        const contacts = unsentMessages.map(m => ({
          phone: m.contact_phone,
          name: m.contact_name || 'Friend',
          city: '',
          company: ''
        }));

        // Re-enqueue
        await run("UPDATE campaigns SET status = 'running' WHERE id = ?", [campaign.id]);
        await enqueueCampaign(campaign, contacts, activeNumbers);
        console.log(`  🔄 Campaign "${campaign.name}" (id:${campaign.id}) — resumed ${contacts.length} unsent messages on ${activeNumbers.length} number(s)`);

      } catch (err) {
        console.error(`  ❌ Failed to resume campaign ${campaign.id}:`, err.message);
      }
    }
  } catch (err) {
    console.error('resumeStuckCampaigns error:', err.message);
  }
}

module.exports = { setIO, enqueueCampaign, pauseQueue, resumeQueue, getQueueStats, resumeStuckCampaigns };
