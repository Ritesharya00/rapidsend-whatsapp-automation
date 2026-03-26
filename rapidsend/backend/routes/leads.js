const express = require('express');
const router = express.Router();
const XLSX = require('xlsx');
const { run, get, all } = require('../db');

// GET /api/leads — with filters, search, and pagination
router.get('/', async (req, res) => {
  try {
    const { search, status, sender, start, end, page = 1, limit = 50 } = req.query;
    let where = '1=1';
    const params = [];

    if (search) {
      where += ' AND (name LIKE ? OR phone LIKE ? OR city LIKE ? OR state LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status && status !== 'all') {
      where += ' AND status = ?';
      params.push(status);
    }
    if (sender && sender !== 'all') {
      where += ' AND sender_number = ?';
      params.push(sender);
    }
    if (start) {
      where += ' AND DATE(lead_created_at) >= DATE(?)';
      params.push(start);
    }
    if (end) {
      where += ' AND DATE(lead_created_at) <= DATE(?)';
      params.push(end);
    }

    // Get total count
    const countRow = await get(`SELECT COUNT(*) as cnt FROM leads WHERE ${where}`, params);
    const total = countRow?.cnt || 0;

    // Get leads with pagination
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const leads = await all(
      `SELECT * FROM leads WHERE ${where} ORDER BY lead_created_at DESC LIMIT ? OFFSET ?`,
      [...params, parseInt(limit), offset]
    );

    // Get stats
    const statsRows = await all('SELECT status, COUNT(*) as cnt FROM leads GROUP BY status');
    const stats = { total: 0, interested: 0, not_interested: 0, qualified: 0, called: 0, converted: 0 };
    for (const row of statsRows) {
      if (stats.hasOwnProperty(row.status)) stats[row.status] = row.cnt;
      stats.total += row.cnt;
    }

    res.json({ leads, total, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/leads/:id/status
router.patch('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const validStatuses = ['interested', 'qualified', 'called', 'converted', 'not_interested'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Valid: ' + validStatuses.join(', ') });
    }

    let sql = 'UPDATE leads SET status = ?, updated_at = CURRENT_TIMESTAMP';
    const params = [status];

    if (notes !== undefined) {
      sql += ', notes = ?';
      params.push(notes);
    }

    sql += ' WHERE id = ?';
    params.push(id);

    await run(sql, params);
    const lead = await get('SELECT * FROM leads WHERE id = ?', [id]);

    res.json({ success: true, lead });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/leads/:id
router.delete('/:id', async (req, res) => {
  try {
    await run('DELETE FROM leads WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/leads/export — Excel with 2 sheets
router.get('/export', async (req, res) => {
  try {
    const { search, status, sender, start, end } = req.query;
    let where = '1=1';
    const params = [];

    if (search) {
      where += ' AND (name LIKE ? OR phone LIKE ? OR city LIKE ? OR state LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status && status !== 'all') {
      where += ' AND status = ?';
      params.push(status);
    }
    if (sender && sender !== 'all') {
      where += ' AND sender_number = ?';
      params.push(sender);
    }
    if (start) {
      where += ' AND DATE(lead_created_at) >= DATE(?)';
      params.push(start);
    }
    if (end) {
      where += ' AND DATE(lead_created_at) <= DATE(?)';
      params.push(end);
    }

    // Limit to 10,000 rows
    const leads = await all(
      `SELECT name, phone, state, city, business_type, investment, experience, status, campaign_name, sender_number, notes, lead_created_at, updated_at FROM leads WHERE ${where} ORDER BY lead_created_at DESC LIMIT 10000`,
      params
    );

    // Sheet 1: All leads
    const wb = XLSX.utils.book_new();
    const ws1Data = leads.map(l => ({
      'Name': l.name,
      'Phone': l.phone,
      'State': l.state,
      'City': l.city,
      'Business Type': l.business_type,
      'Investment': l.investment,
      'Experience': l.experience,
      'Status': l.status,
      'Campaign': l.campaign_name,
      'Sender Number': l.sender_number,
      'Notes': l.notes,
      'Created At': l.lead_created_at,
      'Updated At': l.updated_at
    }));
    const ws1 = XLSX.utils.json_to_sheet(ws1Data);
    XLSX.utils.book_append_sheet(wb, ws1, 'Leads');

    // Sheet 2: Summary
    const statusCounts = {};
    for (const lead of leads) {
      statusCounts[lead.status] = (statusCounts[lead.status] || 0) + 1;
    }
    const summaryData = Object.entries(statusCounts).map(([s, c]) => ({ Status: s, Count: c }));
    summaryData.push({ Status: 'TOTAL', Count: leads.length });
    const ws2 = XLSX.utils.json_to_sheet(summaryData);
    XLSX.utils.book_append_sheet(wb, ws2, 'Summary');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const today = new Date().toISOString().split('T')[0];
    const filename = `RapidSend_Leads_${today}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
