/**
 * WhatsApp Session Manager — Multi-number QR-based connections.
 * No phone number input needed — auto-detected after QR scan.
 */

const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode');
const path = require('path');
const fs = require('fs');
const { run, get, all } = require('../db');

const sessions = {};
let io = null;
const receiptCache = new Map();
const reconnectAttempts = {};  // { phone: count } — track reconnect retries
const MAX_RECONNECT_ATTEMPTS = 5;

function getRecentReceipt(msgId) {
  return receiptCache.get(msgId) || null;
}

function setIO(socketIO) { io = socketIO; }
function getSessions() { return sessions; }

/**
 * Start a new connection — generates temporary session,
 * phone is auto-detected after QR scan.
 */
async function startNewConnection() {
  const tempId = `session_${Date.now()}`;
  return createSession(tempId, null);
}

/**
 * Create or restore a WhatsApp session.
 * @param {string} sessionId - Temporary or phone-based session ID
 * @param {string|null} knownPhone - If restoring, the known phone number
 */
async function createSession(sessionId, knownPhone) {
  try {
    const sessionsDir = path.join(__dirname, '../sessions');
    if (!fs.existsSync(sessionsDir)) fs.mkdirSync(sessionsDir, { recursive: true });

    const sessionDir = path.join(sessionsDir, sessionId);
    if (!fs.existsSync(sessionDir)) fs.mkdirSync(sessionDir, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      browser: Browsers.macOS('Desktop'),
      keepAliveIntervalMs: 30000,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: undefined,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      logger: require('pino')({ level: 'warn' })
    });

    // Track this session and keep storageId stable for Baileys file writes
    sessions[sessionId] = { sock, status: 'connecting', phone: knownPhone, storageId: sessionId };

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const qrDataURL = await qrcode.toDataURL(qr, { margin: 2, width: 256 });
          if (io) {
            io.emit('wa:qr', { sessionId, qr: qrDataURL });
          }
          console.log(`📱 QR generated for session: ${sessionId}`);
        } catch (err) {
          console.error('QR generation error:', err.message);
        }
      }

      if (connection === 'open') {
        // Phone auto-detected from sock.user.id
        const rawId = sock.user?.id || '';
        const phone = rawId.split(':')[0].replace(/\D/g, '');

        if (!phone) {
          console.error('Could not detect phone number from session');
          return;
        }

        // Remove Indian country code if present for consistency
        let cleanPhone = phone;
        if (cleanPhone.startsWith('91') && cleanPhone.length === 12) {
          cleanPhone = cleanPhone.slice(2);
        }

        console.log(`✅ Connected: ${cleanPhone} (session: ${sessionId})`);

        // Reset reconnect counter on successful connection
        reconnectAttempts[cleanPhone] = 0;

        // Never rename a live auth folder; Baileys keeps file handles to the original path.
        // Instead, keep the original storage path and create a snapshot copy for phone-based restore.
        sessions[sessionId] = { sock, status: 'connected', phone: cleanPhone, storageId: sessionId };
        sessions[cleanPhone] = sessions[sessionId];

        if (sessionId.startsWith('session_') && sessionId !== cleanPhone) {
          const liveDir = path.join(sessionsDir, sessionId);
          const phoneDir = path.join(sessionsDir, cleanPhone);
          try {
            if (fs.existsSync(liveDir)) {
              if (fs.existsSync(phoneDir)) {
                fs.rmSync(phoneDir, { recursive: true, force: true });
              }
              fs.cpSync(liveDir, phoneDir, { recursive: true });
            }
          } catch (copyErr) {
            console.warn('Session folder snapshot copy failed:', copyErr.message);
          }
        }

        // Save to DB
        const existing = await get('SELECT id FROM wa_numbers WHERE phone = ?', [cleanPhone]);
        if (existing) {
          await run("UPDATE wa_numbers SET status = 'connected', last_active = CURRENT_TIMESTAMP WHERE phone = ?", [cleanPhone]);
        } else {
          await run("INSERT INTO wa_numbers (phone, status, last_active) VALUES (?, 'connected', CURRENT_TIMESTAMP)", [cleanPhone]);
        }

        if (io) {
          io.emit('wa:connected', { phone: cleanPhone });
        }
      }

      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const currentSession = sessions[sessionId] || sessions[knownPhone] || null;
        const phone = currentSession?.phone || knownPhone;
        const storageId = currentSession?.storageId || sessionId;
        console.log(`❌ Disconnected: ${phone || sessionId} (code: ${statusCode})`);

        if (statusCode === DisconnectReason.loggedOut) {
          // User manually logged out — don't reconnect
          delete sessions[sessionId];
          if (phone) {
            delete sessions[phone];
            await run("UPDATE wa_numbers SET status = 'disconnected' WHERE phone = ?", [phone]);
            // Clean up phone folder
            const phoneDir = path.join(sessionsDir, phone);
            if (fs.existsSync(phoneDir)) {
              fs.rmSync(phoneDir, { recursive: true, force: true });
            }
          }
          // Clean up live storage folder if it used a temp session id
          const storageDir = path.join(sessionsDir, storageId);
          if (storageDir !== path.join(sessionsDir, phone || '') && fs.existsSync(storageDir)) {
            fs.rmSync(storageDir, { recursive: true, force: true });
          }
          if (io) io.emit('wa:disconnected', { phone: phone || sessionId });
        } else {
          // Connection lost — auto-reconnect with exponential backoff
          const reconnectKey = storageId || sessionId;
          const attempts = (reconnectAttempts[reconnectKey] || 0) + 1;
          reconnectAttempts[reconnectKey] = attempts;

          if (phone) {
            await run("UPDATE wa_numbers SET status = 'reconnecting' WHERE phone = ?", [phone]);
            if (io) io.emit('wa:reconnecting', { phone });
          }
          delete sessions[sessionId];
          if (phone) delete sessions[phone];

          if (attempts > MAX_RECONNECT_ATTEMPTS) {
            console.log(`⛔ Max reconnect attempts (${MAX_RECONNECT_ATTEMPTS}) reached for ${reconnectKey}. Marking disconnected.`);
            if (phone) {
              await run("UPDATE wa_numbers SET status = 'disconnected' WHERE phone = ?", [phone]);
            }
            if (io) io.emit('wa:disconnected', { phone: phone || reconnectKey });
            reconnectAttempts[reconnectKey] = 0;
          } else {
            const backoffMs = Math.min(5000 * Math.pow(2, attempts - 1), 120000); // 5s, 10s, 20s, 40s, 80s, max 2min
            console.log(`🔄 Reconnecting ${phone || reconnectKey} in ${backoffMs / 1000}s (attempt ${attempts}/${MAX_RECONNECT_ATTEMPTS})`);
            setTimeout(() => {
              createSession(reconnectKey, phone || knownPhone || null);
            }, backoffMs);
          }
        }
      }
    });

    // Handle incoming message receipts (specifically READ receipts)
    sock.ev.on('message-receipt.update', async (receipts) => {
      if (!receipts || !Array.isArray(receipts)) return;
      for (const receipt of receipts) {
        if (!receipt || !receipt.key || !receipt.key.id) continue;
        const { key, receiptType, type } = receipt;

        let newStatus = null;
        if (receiptType === 'read' || receiptType === 'played' || type === 'read' || type === 'played') newStatus = 'read';

        // Let's also check if it just has a readTimestamp
        if (!newStatus && receipt.receipt && receipt.receipt.readTimestamp) {
          newStatus = 'read';
        }

        if (newStatus) {
          try {
            receiptCache.set(key.id, newStatus);
            setTimeout(() => receiptCache.delete(key.id), 60000);

            await run("UPDATE conversation_messages SET status = ? WHERE message_id = ?", [newStatus, key.id]);

            if (io) {
              const msgRow = await get('SELECT phone FROM conversation_messages WHERE message_id = ?', [key.id]);
              if (msgRow && msgRow.phone) {
                io.emit('chat:receipt', { messageId: key.id, status: newStatus, phone: msgRow.phone });
              }
            }
          } catch (err) {
            console.error('Receipt update error:', err.message);
          }
        }
      }
    });

    // Handle incoming messages
    // Baileys typically fires duplicate webhooks for the exact same message payload, requiring a strict runtime deduplication buffer.
    const processedMessages = new Set();
    sock.ev.on('messages.upsert', ({ messages: msgs, type }) => {
      // Process both notify and append — do not skip append
      for (const msg of msgs) {
        try {
          const jid = msg.key?.remoteJid || '';

          // Only individual WhatsApp chats
          if (!jid.endsWith('@s.whatsapp.net')) continue;
          if (jid.includes('@g.us')) continue;
          if (jid.includes('broadcast')) continue;
          if (msg.key.fromMe) continue;

          // Extract phone and validate strictly
          const rawPhone = jid.replace('@s.whatsapp.net', '');
          const fromPhone = rawPhone.startsWith('91') && rawPhone.length === 12
            ? rawPhone.slice(2)
            : rawPhone;

          // Must be exactly 10 digits starting with 6 7 8 or 9
          if (!/^[6-9][0-9]{9}$/.test(fromPhone)) continue;

          if (msg.message && msg.key.id) {
            if (processedMessages.has(msg.key.id)) continue;
            processedMessages.add(msg.key.id);
            if (processedMessages.size > 2000) processedMessages.clear(); // prevent memory bloat
          }

          // Safe to process
          (async () => {
            try {
              // We removed the 'known contact' restriction so anyone who messages the bot can be processed.
              const replyHandler = require('./replyHandler');
              // Resolve receiver phone dynamically — sessionId may be stale after QR rename
              // Look up by sock object reference to handle post-rename correctly
              let receiverPhone = null;
              for (const [key, sess] of Object.entries(sessions)) {
                if (sess.sock === sock) { receiverPhone = sess.phone; break; }
              }
              if (!receiverPhone) {
                receiverPhone = sessions[sessionId]?.phone || knownPhone;
              }
              if (!receiverPhone) {
                // Final fallback: extract from sock.user.id directly
                const rawId = sock.user?.id || '';
                const extracted = rawId.split(':')[0].replace(/\D/g, '');
                receiverPhone = (extracted.startsWith('91') && extracted.length === 12)
                  ? extracted.slice(2)
                  : extracted;
              }
              if (!receiverPhone) return;
              await replyHandler.process(msg, receiverPhone, sessions, io);
            } catch (err) {
              console.error('Reply error from', jid, ':', err.message);
            }
          })();

        } catch (err) {
          console.error('messages.upsert error:', err.message);
        }
      }
    });

    // Handle outgoing message status updates (delivered, read)
    sock.ev.on('messages.update', async (updates) => {
      if (!updates || !Array.isArray(updates)) return;
      for (const updateObj of updates) {
        const { key, update } = updateObj || {};
        if (!key || !key.id || !update || !update.status) continue;
        console.log(`[DEBUG msgs.update] ID: ${key.id}, Status enum: ${update.status}`);

        // Status Enums in Baileys:
        // 2: SERVER_ACK (sent)
        // 3: DELIVERY_ACK (delivered)
        // 4: READ (read)
        // 5: PLAYED
        let newStatus = null;
        if (update.status === 3) newStatus = 'delivered';
        if (update.status === 4 || update.status === 5) newStatus = 'read';

        if (newStatus) {
          try {
            receiptCache.set(key.id, newStatus);
            setTimeout(() => receiptCache.delete(key.id), 60000); // 1 minute TTL

            await run("UPDATE conversation_messages SET status = ? WHERE message_id = ?", [newStatus, key.id]);

            if (io) {
              const msgRow = await get('SELECT phone FROM conversation_messages WHERE message_id = ?', [key.id]);
              if (msgRow && msgRow.phone) {
                io.emit('chat:receipt', { messageId: key.id, status: newStatus, phone: msgRow.phone });
              }
            }
          } catch (err) {
            console.error('Receipt update error:', err.message);
          }
        }
      }
    });

    return sessionId;

  } catch (err) {
    console.error(`Session creation error for ${sessionId}:`, err.message);
    throw err;
  }
}

/**
 * Disconnect and remove a WhatsApp number.
 */
async function disconnectNumber(phone) {
  const cleanPhone = phone.replace(/\D/g, '');
  const tracked = sessions[cleanPhone] || null;
  const storageId = tracked?.storageId || cleanPhone;

  try {
    if (tracked?.sock) {
      await tracked.sock.logout();
    }
  } catch (err) {
    console.warn('Logout error (may already be disconnected):', err.message);
  }

  delete sessions[cleanPhone];
  if (storageId && storageId !== cleanPhone) {
    delete sessions[storageId];
  }

  // Delete session folder
  const sessionDir = path.join(__dirname, '../sessions', cleanPhone);
  if (fs.existsSync(sessionDir)) {
    fs.rmSync(sessionDir, { recursive: true, force: true });
  }
  const storageDir = path.join(__dirname, '../sessions', storageId);
  if (storageId !== cleanPhone && fs.existsSync(storageDir)) {
    fs.rmSync(storageDir, { recursive: true, force: true });
  }

  await run("UPDATE wa_numbers SET status = 'disconnected' WHERE phone = ?", [cleanPhone]);

  if (io) io.emit('wa:disconnected', { phone: cleanPhone });
}

/**
 * Restore all previously connected sessions on server start.
 */
async function restoreAllSessions() {
  try {
    const rows = await all("SELECT phone FROM wa_numbers WHERE status IN ('connected', 'reconnecting')");
    console.log(`🔄 Restoring ${rows.length} WhatsApp sessions...`);

    for (const row of rows) {
      try {
        const sessionDir = path.join(__dirname, '../sessions', row.phone);
        if (fs.existsSync(sessionDir)) {
          await createSession(row.phone, row.phone);
          // Stagger connections by 1 second to avoid rate limits
          await new Promise(r => setTimeout(r, 1000));
        } else {
          // No session folder — mark as disconnected
          await run("UPDATE wa_numbers SET status = 'disconnected' WHERE phone = ?", [row.phone]);
          console.log(`⚠️ No session data for ${row.phone}, marked disconnected`);
        }
      } catch (err) {
        console.error(`Failed to restore session for ${row.phone}:`, err.message);
        await run("UPDATE wa_numbers SET status = 'disconnected' WHERE phone = ?", [row.phone]);
      }
    }

    console.log('✅ Session restoration complete');
  } catch (err) {
    console.error('restoreAllSessions error:', err.message);
  }
}

module.exports = { setIO, startNewConnection, createSession, disconnectNumber, restoreAllSessions, getSessions, sessions, getRecentReceipt };
