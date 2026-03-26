const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db');
const { getSessions } = require('../whatsapp/sessionManager');
const { sendText } = require('../whatsapp/sender');

// GET /api/chat/conversations — list recently messaged numbers
router.get('/conversations', async (req, res) => {
  try {
    const rows = await all(`
      SELECT phone, name, status, updated_at 
      FROM conversations 
      ORDER BY updated_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/chat/:phone — get message history for a conversation
router.get('/:phone', async (req, res) => {
  try {
    const { phone: from_phone } = req.params;
    const phone = from_phone.replace(/\D/g, '');
    if (phone.length !== 10)       return res.status(400).json({ error: 'invalid phone' });
    if (!/^[6-9]/.test(phone))     return res.status(400).json({ error: 'invalid phone pattern' });
    
    const messages = await all(`
      SELECT role, content, attachment, message_id, status, created_at 
      FROM conversation_messages 
      WHERE phone = ? 
      ORDER BY created_at ASC
    `, [phone]);
    
    const conversation = await get('SELECT name, status, step, lang FROM conversations WHERE phone = ?', [phone]);
    
    res.json({ messages, conversation });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/chat/:phone/send — send a manual message
router.post('/:phone/send', async (req, res) => {
  try {
    const { phone: from_phone } = req.params;
    const phone = from_phone.replace(/\D/g, '');
    if (phone.length !== 10)       return res.status(400).json({ error: 'invalid phone' });
    if (!/^[6-9]/.test(phone))     return res.status(400).json({ error: 'invalid phone pattern' });
    const { text } = req.body;
    
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'Message text is required' });
    }

    const sessions = getSessions();
    const activeSessionKey = Object.keys(sessions).find(k => sessions[k].status === 'connected');
    
    if (!activeSessionKey) {
      return res.status(503).json({ error: 'No active WhatsApp connection available' });
    }

    const sock = sessions[activeSessionKey].sock;
    const { formatForWhatsApp } = require('../utils/phoneUtils');
    const waPhone = formatForWhatsApp(phone);

    // Send the message via WhatsApp
    const sendResult = await sendText(sock, waPhone, text.trim());
    const messageId = sendResult?.key?.id || null;

    // Check for race-condition receipts
    const { getRecentReceipt } = require('../whatsapp/sessionManager');
    const finalStatus = (messageId ? getRecentReceipt(messageId) : null) || 'sent';

    // Save the message to history as 'assistant' (or 'admin')
    const savedContent = text.trim();
    await run(
      'INSERT INTO conversation_messages (phone, role, content, message_id, status) VALUES (?, ?, ?, ?, ?)', 
      [phone, 'assistant', savedContent, messageId, finalStatus]
    );
    
    await run(
      'UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE phone = ?', 
      [phone]
    );

    res.json({ success: true, message: 'Message sent successfully', content: savedContent, message_id: messageId, status: finalStatus });
  } catch (err) {
    console.error('Manual Send Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
