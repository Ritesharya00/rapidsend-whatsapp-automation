const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db');
const { startNewConnection, createSession, disconnectNumber } = require('../whatsapp/sessionManager');
const { connectLimiter } = require('../middleware/rateLimiter');

// GET /api/whatsapp/numbers
router.get('/numbers', async (req, res) => {
  try {
    const rows = await all('SELECT * FROM wa_numbers ORDER BY added_at DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/whatsapp/stats?range=...
router.get('/stats', async (req, res) => {
  try {
    const { range = 'today', start, end } = req.query;

    let dateClause = "DATE(message_sent_at) = DATE('now')";
    let leadDateClause = "DATE(lead_created_at) = DATE('now')";
    const params = [];
    const leadParams = [];

    if (range === 'custom' && start && end) {
      dateClause = 'message_sent_at BETWEEN ? AND ?';
      params.push(start, end + ' 23:59:59');
      leadDateClause = 'lead_created_at BETWEEN ? AND ?';
      leadParams.push(start, end + ' 23:59:59');
    } else if (range === 'week') {
      dateClause = "message_sent_at >= datetime('now', '-7 days')";
      leadDateClause = "lead_created_at >= datetime('now', '-7 days')";
    } else if (range === 'month') {
      dateClause = "message_sent_at >= datetime('now', '-30 days')";
      leadDateClause = "lead_created_at >= datetime('now', '-30 days')";
    } else if (range === 'year') {
      dateClause = "message_sent_at >= datetime('now', '-365 days')";
      leadDateClause = "lead_created_at >= datetime('now', '-365 days')";
    }

    // Messages sent (date filtered)
    const msgRow = await get(
      `SELECT COUNT(*) as cnt FROM messages WHERE status = 'sent' AND ${dateClause}`, params
    );

    // Leads generated (date filtered)
    const leadRow = await get(
      `SELECT COUNT(*) as cnt FROM leads WHERE ${leadDateClause}`, leadParams
    );

    // Performance per number (date filtered)
    const performance = await all(
      `SELECT m.sender_number as number, COUNT(m.id) as sent,
       (SELECT COUNT(*) FROM leads l WHERE l.sender_number = m.sender_number AND ${leadDateClause}) as leads
       FROM messages m WHERE m.status = 'sent' AND ${dateClause}
       GROUP BY m.sender_number`, [...params, ...leadParams]
    );

    res.json({
      msgsSent: msgRow?.cnt || 0,
      leadsGenerated: leadRow?.cnt || 0,
      performance
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/whatsapp/connect — no phone input needed
router.post('/connect', connectLimiter, async (req, res) => {
  try {
    const sessionId = await startNewConnection();
    res.json({ success: true, sessionId, message: 'QR code will arrive via Socket.io' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/whatsapp/:phone/reconnect
router.post('/:phone/reconnect', connectLimiter, async (req, res) => {
  try {
    const phone = req.params.phone.replace(/\D/g, '');
    await createSession(phone, phone);
    res.json({ success: true, message: 'Reconnecting, QR will arrive via Socket.io' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/whatsapp/:phone
router.delete('/:phone', async (req, res) => {
  try {
    const phone = req.params.phone.replace(/\D/g, '');
    await disconnectNumber(phone);
    await run('DELETE FROM wa_numbers WHERE phone = ?', [phone]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
