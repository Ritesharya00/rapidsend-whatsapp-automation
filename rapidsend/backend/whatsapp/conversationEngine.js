/**
 * Conversation Engine — AI-powered bilingual lead qualification.
 * State machine: INITIAL → INTERESTED_CHECK → COLLECTING → COMPLETE
 */

const { run, get, all } = require('../db');
const { sendText, sendPDFWithCaption } = require('./sender');
const { detectLanguage, checkInterestSync } = require('../utils/aiBrain');
const { sleep } = require('../utils/delayManager');

let io = null;
function setIO(socketIO) { io = socketIO; }

/**
 * Simulate typing indicator before sending.
 */
async function sendWithTyping(sock, jid, message) {
  try {
    const formattedJid = jid.includes('@') ? jid : jid.replace(/\D/g, '') + '@s.whatsapp.net';
    await sock.sendPresenceUpdate('composing', formattedJid);
    const typingDelay = Math.min(message.length * 30, 3000); // 30ms per char, max 3s
    await sleep(typingDelay);
    await sock.sendPresenceUpdate('paused', formattedJid);
  } catch (err) {
    // Typing indicator is optional, don't fail on it
  }
  await sendText(sock, jid, message);
}

/**
 * Get company info from settings.
 */
async function getCompanyInfo() {
  try {
    const name = await get("SELECT value FROM settings WHERE key = 'company_name'");
    const desc = await get("SELECT value FROM settings WHERE key = 'business_description'");
    return {
      name: name?.value || 'Our Pharma Company',
      description: desc?.value || 'PCD Pharma Franchise opportunity'
    };
  } catch {
    return { name: 'Our Pharma Company', description: 'PCD Pharma Franchise opportunity' };
  }
}

/**
 * Get last N conversation messages for AI context.
 */
async function getHistory(phone, limit = 10) {
  return all(
    'SELECT role, content FROM conversation_messages WHERE phone = ? ORDER BY created_at DESC LIMIT ?',
    [phone, limit]
  ).then(rows => rows.reverse());
}

/**
 * Get messages config from DB.
 */
async function getMessagesConfig() {
  try {
    const rows = await all('SELECT config_key, config_value FROM messages_config');
    const config = {};
    for (const row of rows) {
      config[row.config_key] = row.config_value;
    }
    return config;
  } catch {
    return {};
  }
}

/**
 * Save a conversation message.
 */
async function saveMessage(phone, role, content) {
  await run(
    'INSERT INTO conversation_messages (phone, role, content) VALUES (?, ?, ?)',
    [phone, role, content]
  );
  if (io && role === 'assistant') {
    io.emit('reply:received', { from: phone });
  }
}

/**
 * Get or create conversation for this phone.
 */
async function getOrCreateConversation(phone, receiverNumber) {
  let conv = await get('SELECT * FROM conversations WHERE phone = ?', [phone]);

  if (conv && !conv.campaign_id) {
    // Attempt backfill if they were later added to a campaign
    const msgRow = await get(
      "SELECT campaign_id, contact_name FROM messages WHERE contact_phone = ? AND status = 'sent' ORDER BY message_sent_at DESC LIMIT 1",
      [phone]
    );
    if (msgRow && msgRow.campaign_id) {
      await run("UPDATE conversations SET campaign_id = ?, name = ? WHERE phone = ?", [msgRow.campaign_id, msgRow.contact_name, phone]);
      conv.campaign_id = msgRow.campaign_id;
      if (!conv.name) conv.name = msgRow.contact_name;
    }
  }

  if (!conv) {
    // Check if this phone was part of any campaign
    const msgRow = await get(
      "SELECT campaign_id, contact_name FROM messages WHERE contact_phone = ? AND status = 'sent' ORDER BY message_sent_at DESC LIMIT 1",
      [phone]
    );
    const campaignId = msgRow?.campaign_id || null;
    const name = msgRow?.contact_name || '';

    await run(
      'INSERT OR IGNORE INTO conversations (phone, name, campaign_id, step, data, lang, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [phone, name, campaignId, 'INITIAL', '{}', 'hindi', 'active']
    );
    conv = await get('SELECT * FROM conversations WHERE phone = ?', [phone]);
  }
  return conv;
}

/**
 * Main process function — handles incoming customer messages.
 */
async function process(msg, receiverNumber, sessions, ioInstance) {
  if (ioInstance) io = ioInstance;

  try {
    require('fs').writeFileSync('last_webhook.json', JSON.stringify(msg, null, 2));

    // Strict phone validation
    const jid = msg.key?.remoteJid || '';
    if (!jid.endsWith('@s.whatsapp.net')) return;
    if (jid.includes('@g.us')) return;
    if (jid.includes('broadcast')) return;

    const rawPhone = jid.replace('@s.whatsapp.net', '');
    const fromPhone = rawPhone.startsWith('91') && rawPhone.length === 12
      ? rawPhone.slice(2)
      : rawPhone;

    // Reject anything that is not a valid Indian mobile number
    if (!/^[6-9][0-9]{9}$/.test(fromPhone)) return;

    let text = msg.message?.conversation
      || msg.message?.extendedTextMessage?.text
      || msg.message?.imageMessage?.caption
      || '';

    if (!text && msg.message) {
      if (msg.message.imageMessage) text = '📷 [Image Received]';
      else if (msg.message.audioMessage) text = '🎤 [Audio Note Received]';
      else if (msg.message.videoMessage) text = '🎥 [Video Received]';
      else if (msg.message.documentMessage) text = '📄 [Document Received]';
      else if (msg.message.reactionMessage) text = `👍 [Reaction: ${msg.message.reactionMessage.text || ''}]`;
      else if (msg.message.stickerMessage) text = '👾 [Sticker Received]';
      else if (msg.message.contactMessage) text = '👤 [Contact Card Received]';
      else if (msg.message.locationMessage) text = '📍 [Location Received]';
    }

    if (!text) return;

    console.log(`📩 Incoming message from ${jid} → normalized: ${fromPhone} | text: "${text.slice(0, 50)}"`);

    // Check blacklist
    const blacklisted = await get('SELECT id FROM blacklist WHERE phone = ?', [fromPhone]);
    if (blacklisted) {
      console.log(`  🚫 Blacklisted: ${fromPhone}`);
      return;
    }

    // Save reply to replies table — ONLY if this person was part of a campaign
    const campaignMsg = await get(
      "SELECT campaign_id FROM messages WHERE contact_phone = ? AND status = 'sent' ORDER BY message_sent_at DESC LIMIT 1",
      [fromPhone]
    );

    // Get or create conversation so we can log the message
    const conv = await getOrCreateConversation(fromPhone, receiverNumber);

    // Always log incoming messages so they appear in Chat UI
    await saveMessage(fromPhone, 'user', text);
    await run('UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE phone = ?', [fromPhone]);
    if (io) io.emit('chat:incoming', { phone: fromPhone });

    // Only log into the replies analytic table if they were a campaign contact
    if (campaignMsg) {
      await run(
        'INSERT INTO replies (from_phone, to_number, campaign_id, message_text) VALUES (?, ?, ?, ?)',
        [fromPhone, receiverNumber, campaignMsg.campaign_id, text]
      );
    }


    // Handle STOP command
    if (text.trim().toUpperCase() === 'STOP') {
      await run('INSERT OR IGNORE INTO blacklist (phone) VALUES (?)', [fromPhone]);
      await run("UPDATE conversations SET status = 'closed' WHERE phone = ?", [fromPhone]);
      const sock = sessions[receiverNumber]?.sock;
      if (sock) {
        await sendText(sock, fromPhone, 'You have been unsubscribed. / Aapko unsubscribe kar diya gaya hai. Aage koi message nahi aayega. 🙏');
      }
      return;
    }

    // Instead of blocking on status, reopen conversation if user shows positive intent
    if (conv.status === 'closed' || conv.status === 'completed' || conv.status === 'abandoned') {
      const reEntryIntent = checkInterestSync(text);
      if (reEntryIntent.interested === true) {
        console.log(`🔄 Reopening closed/completed conversation for ${fromPhone} — positive intent detected`);
        await run("UPDATE conversations SET step = 'INTERESTED_CHECK', status = 'active', updated_at = CURRENT_TIMESTAMP WHERE phone = ?", [fromPhone]);
        conv.step = 'INTERESTED_CHECK';
        conv.status = 'active';
        // fall through to process the message
      } else {
        console.log(`⏭️ Skipping closed conversation for ${fromPhone} — no positive intent in: "${text.slice(0, 50)}"`);
        return;
      }
    }

    let data = {};
    try { data = JSON.parse(conv.data || '{}'); } catch { data = {}; }

    // Detect language on first message, then keep consistent
    let lang = conv.lang || 'hindi';
    if (conv.step === 'INITIAL') {
      lang = detectLanguage(text);
      await run('UPDATE conversations SET lang = ? WHERE phone = ?', [lang, fromPhone]);
    }

    const sock = sessions[receiverNumber]?.sock;
    if (!sock) {
      console.error(`No active session for ${receiverNumber}`);
      return;
    }

    const contactName = conv.name || fromPhone;
    const msgConfig = await getMessagesConfig();

    // State machine
    let step = conv.step;
    console.log(`[ConvEngine] Phone: ${fromPhone} | Step: ${step} | Status: ${conv.status} | Campaign: ${conv.campaign_id} | Text: "${text.slice(0, 50)}"`);

    if (step === 'INITIAL') {
      if (conv.campaign_id) {
        step = 'INTERESTED_CHECK';
        await run("UPDATE conversations SET step = 'INTERESTED_CHECK', updated_at = CURRENT_TIMESTAMP WHERE phone = ?", [fromPhone]);
        console.log(`[ConvEngine] Transitioned ${fromPhone} from INITIAL → INTERESTED_CHECK`);
      } else {
        // Do not trigger auto-reply flow for people who just messaged the bot directly without a campaign message
        console.log(`[ConvEngine] No campaign_id for ${fromPhone}, skipping auto-reply`);
        return;
      }
    }

    if (step === 'INTERESTED_CHECK') {
      const interest = checkInterestSync(text);
      console.log(`[Auto-Reply Logic] Phone: ${fromPhone} | Text: "${text}" | Detected Interest: ${interest.interested}`);
      if (interest.interested === true) {
        console.log(`✅ Positive intent detected → triggering auto-reply for ${fromPhone}`);
      }

      if (interest.interested === true) {
        // Interested — send auto-reply PDF + thank you, then complete
        step = 'COMPLETE';
        await run("UPDATE conversations SET step = 'COMPLETE', status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE phone = ?", [fromPhone]);

        // Send auto-reply PDF if configured
        const autoReplyPdf = msgConfig.auto_reply_pdf;
        const autoReplyMessage = msgConfig.auto_reply_message || 'Here is the product catalog you requested.';

        if (autoReplyPdf) {
          const path = require('path');
          const fs = require('fs');
          const pdfPath = path.join(__dirname, '../pdfs', autoReplyPdf);
          if (fs.existsSync(pdfPath)) {
            await sendWithTyping(sock, fromPhone, autoReplyMessage);
            await saveMessage(fromPhone, 'assistant', autoReplyMessage);
            await sendPDFWithCaption(sock, fromPhone, pdfPath, '');
            await saveMessage(fromPhone, 'assistant', `📄 [Sent: ${autoReplyPdf}]`);
          } else {
            // PDF not found, send text only
            await sendWithTyping(sock, fromPhone, autoReplyMessage);
            await saveMessage(fromPhone, 'assistant', autoReplyMessage);
          }
        } else {
          // No PDF configured, just send the reply message
          await sendWithTyping(sock, fromPhone, autoReplyMessage);
          await saveMessage(fromPhone, 'assistant', autoReplyMessage);
        }

        // Send thank you message
        const thankYouMsg = msgConfig.thankyou_message || `Thank you ${contactName}! 🙏 Our team will contact you soon.`;
        const personalizedThanks = thankYouMsg.replace(/\{Name\}/gi, contactName);
        await sleep(1500);
        await sendWithTyping(sock, fromPhone, personalizedThanks);
        await saveMessage(fromPhone, 'assistant', personalizedThanks);

        // Save as interested lead
        let campaignName = '';
        if (conv.campaign_id) {
          const camp = await get('SELECT name FROM campaigns WHERE id = ?', [conv.campaign_id]);
          campaignName = camp?.name || '';
        }

        await run(
          `INSERT OR REPLACE INTO leads (name, phone, sender_number, campaign_id, campaign_name, status, lead_created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'interested', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [contactName, fromPhone, receiverNumber, conv.campaign_id, campaignName]
        );

        // Mark replies as lead
        await run('UPDATE replies SET is_lead = 1 WHERE from_phone = ?', [fromPhone]);

        // Emit events
        const lead = await get('SELECT * FROM leads WHERE phone = ?', [fromPhone]);
        if (io) {
          io.emit('lead:new', { lead });
          io.emit('dashboard:update', {});
        }
        return;

      } else if (interest.interested === false) {
        // Not interested — close
        await run("UPDATE conversations SET step = 'COMPLETE', status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE phone = ?", [fromPhone]);

        // Save as not_interested lead
        await run(
          `INSERT OR REPLACE INTO leads (name, phone, sender_number, campaign_id, status, lead_created_at, updated_at)
           VALUES (?, ?, ?, ?, 'not_interested', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [contactName, fromPhone, receiverNumber, conv.campaign_id]
        );

        const notInterestedMsg = msgConfig.not_interested_message
          || `Thank you ${contactName}. No worries at all. If you change your mind, feel free to reach out anytime. 🙏`;
        const personalizedNotInterested = notInterestedMsg.replace(/\{Name\}/gi, contactName);

        await sendWithTyping(sock, fromPhone, personalizedNotInterested);
        await saveMessage(fromPhone, 'assistant', personalizedNotInterested);

        if (io) {
          io.emit('lead:not_interested', { phone: fromPhone });
          io.emit('dashboard:update', {});
        }
        return;

      } else {
        // Unclear — re-prompt
        const unknownMsg = msgConfig.unknown_reply_message
          || 'Please reply with:\n\n1️⃣ Yes, I am interested\n2️⃣ No, not at the moment';
        await sendWithTyping(sock, fromPhone, unknownMsg);
        await saveMessage(fromPhone, 'assistant', unknownMsg);
        return;
      }
    }

  } catch (err) {
    console.error('ConversationEngine error:', err.message);
  }
}

/**
 * Clean stale conversations older than 48 hours.
 */
async function cleanStaleConversations() {
  try {
    const result = await run(
      "UPDATE conversations SET status = 'abandoned' WHERE status = 'active' AND updated_at < datetime('now', '-48 hours')"
    );
    return result.changes;
  } catch (err) {
    console.error('Stale cleanup error:', err.message);
    return 0;
  }
}

module.exports = { process, cleanStaleConversations, setIO };
