const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db');

function getDateFilter(range, start, end, column = 'message_sent_at') {
  if (range === 'custom' && start && end) {
    return { clause: `${column} BETWEEN ? AND ?`, params: [start, end + ' 23:59:59'] };
  }
  const ranges = {
    week:  { clause: `${column} >= datetime('now', '-7 days')`, params: [] },
    month: { clause: `${column} >= datetime('now', '-30 days')`, params: [] },
    year:  { clause: `${column} >= datetime('now', '-365 days')`, params: [] },
  };
  if (ranges[range]) return ranges[range];
  // Default: today
  return { clause: `DATE(${column}) = DATE('now')`, params: [] };
}

function getTrendGrouping(range) {
  if (range === 'year') return { format: '%Y-%m', label: 'month' };
  if (range === 'month') return { format: '%Y-%m-%d', label: 'day' };
  if (range === 'week') return { format: '%Y-%m-%d', label: 'day' };
  return { format: '%H:00', label: 'hour' };
}

// GET /api/dashboard
router.get('/', async (req, res) => {
  try {
    const { range = 'today', start, end } = req.query;
    const msgFilter = getDateFilter(range, start, end, 'message_sent_at');
    const replyFilter = getDateFilter(range, start, end, 'reply_received_at');
    const leadFilter = getDateFilter(range, start, end, 'lead_created_at');

    // 1. Messages sent
    const msgRow = await get(
      `SELECT COUNT(*) as cnt FROM messages WHERE status = 'sent' AND ${msgFilter.clause}`,
      msgFilter.params
    );
    const messagesSent = msgRow?.cnt || 0;

    // 2. Replies received
    let repliesReceived = 0;
    try {
      const repRow = await get(
        `SELECT COUNT(*) as cnt FROM replies WHERE ${replyFilter.clause}`,
        replyFilter.params
      );
      repliesReceived = repRow?.cnt || 0;
    } catch (e) { /* graceful */ }

    // 3. Interested leads
    let interestedLeads = 0;
    try {
      const leadRow = await get(
        `SELECT COUNT(*) as cnt FROM leads WHERE status != 'not_interested' AND ${leadFilter.clause}`,
        leadFilter.params
      );
      interestedLeads = leadRow?.cnt || 0;
    } catch (e) { /* graceful */ }

    // 4. Active numbers
    const activeRow = await get("SELECT COUNT(*) as cnt FROM wa_numbers WHERE status = 'connected'");
    const activeNumbers = activeRow?.cnt || 0;

    // 5. Active campaign
    const activeCampaignRow = await get("SELECT name FROM campaigns WHERE status = 'running' LIMIT 1");
    const activeCampaign = activeCampaignRow?.name || null;

    // 6. Number performance (date-filtered)
    const numberPerformance = await all(
      `SELECT sender_number as number, COUNT(*) as sent FROM messages WHERE status = 'sent' AND ${msgFilter.clause} GROUP BY sender_number`,
      msgFilter.params
    );

    // 7. Recent leads (last 5)
    const recentLeads = await all('SELECT * FROM leads ORDER BY lead_created_at DESC LIMIT 5');

    // 8. Recent activity (last 10)
    let recentActivity = [];
    try {
      const leadAct = await all("SELECT 'lead' as type, name, phone, lead_created_at as time FROM leads ORDER BY lead_created_at DESC LIMIT 4");
      const sentAct = await all("SELECT 'sent' as type, contact_name as name, contact_phone as phone, message_sent_at as time FROM messages WHERE status='sent' ORDER BY message_sent_at DESC LIMIT 3");
      let replyAct = [];
      try {
        replyAct = await all("SELECT 'reply' as type, '' as name, from_phone as phone, reply_received_at as time FROM replies ORDER BY reply_received_at DESC LIMIT 3");
      } catch (e) { /* graceful */ }
      recentActivity = [...leadAct, ...sentAct, ...replyAct]
        .sort((a, b) => (b.time || '').localeCompare(a.time || ''))
        .slice(0, 10);
    } catch (e) { /* graceful */ }

    // 9. Trend data
    const trend = getTrendGrouping(range);
    const trendData = await all(
      `SELECT strftime('${trend.format}', message_sent_at) as label, COUNT(*) as count FROM messages WHERE status = 'sent' AND ${msgFilter.clause} GROUP BY label ORDER BY label`,
      msgFilter.params
    );

    // 10. Lead breakdown for donut chart
    const leadBreakdown = {
      interested: 0, qualified: 0, not_interested: 0, called: 0, converted: 0
    };
    try {
      const breakdownRows = await all('SELECT status, COUNT(*) as cnt FROM leads GROUP BY status');
      for (const row of breakdownRows) {
        if (leadBreakdown.hasOwnProperty(row.status)) leadBreakdown[row.status] = row.cnt;
      }
    } catch (e) { /* graceful */ }

    res.json({
      messagesSent,
      repliesReceived,
      interestedLeads,
      activeNumbers,
      activeCampaign,
      numberPerformance,
      recentLeads,
      recentActivity,
      trendData,
      leadBreakdown
    });
  } catch (err) {
    console.error('Dashboard error:', err.message);
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
});

// GET /api/dashboard/settings
router.get('/settings', async (req, res) => {
  try {
    const rows = await all('SELECT key, value FROM settings');
    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/dashboard/settings
router.put('/settings', async (req, res) => {
  try {
    const updates = req.body;
    for (const [key, value] of Object.entries(updates)) {
      await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(value)]);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
