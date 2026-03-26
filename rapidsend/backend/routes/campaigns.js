const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { run, get, all } = require('../db');
const { enqueueCampaign, pauseQueue, resumeQueue, getQueueStats } = require('../queues/messageQueue');
const { pdfUpload } = require('../middleware/upload');

// GET /api/campaigns — all campaigns with stats
router.get('/', async (req, res) => {
  try {
    const rows = await all(
      'SELECT * FROM campaigns ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/create
router.post('/create', async (req, res) => {
  try {
    const { name, uploadId, templateText, pdfFilename, waNumbers } = req.body;

    // Validation
    if (!name || !name.trim()) return res.status(400).json({ error: 'Campaign name is required' });
    if (!uploadId) return res.status(400).json({ error: 'Contact list is required' });
    if (!pdfFilename && (!templateText || !templateText.trim())) return res.status(400).json({ error: 'Either a PDF or message template is required' });
    if (!waNumbers || !waNumbers.length) return res.status(400).json({ error: 'At least 1 WhatsApp number is required' });

    // Check duplicate campaign (same upload_id that is running/pending)
    const dupCampaign = await get(
      "SELECT id FROM campaigns WHERE upload_id = ? AND status IN ('pending', 'running')",
      [uploadId]
    );
    if (dupCampaign) {
      return res.status(409).json({ error: 'A campaign with this contact list is already running or pending' });
    }

    // Verify PDF exists if specified
    if (pdfFilename) {
      const pdfPath = path.join(__dirname, '../pdfs', pdfFilename);
      if (!fs.existsSync(pdfPath)) {
        return res.status(400).json({ error: `PDF file "${pdfFilename}" not found on server` });
      }
    }

    // Verify connected WA numbers
    const connectedNumbers = await all(
      "SELECT phone FROM wa_numbers WHERE status = 'connected' AND phone IN (" +
      waNumbers.map(() => '?').join(',') + ')',
      waNumbers
    );
    if (connectedNumbers.length === 0) {
      return res.status(400).json({ error: 'No selected WhatsApp numbers are currently connected' });
    }
    const activeNumbers = connectedNumbers.map(r => r.phone);

    // Get valid contacts
    const contacts = await all(
      'SELECT * FROM contacts WHERE upload_id = ? AND is_valid = 1',
      [uploadId]
    );
    if (contacts.length === 0) {
      return res.status(400).json({ error: 'No valid contacts found for this upload' });
    }

    // Create campaign
    const result = await run(
      'INSERT INTO campaigns (name, upload_id, template_text, pdf_filename, total_contacts) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), uploadId, templateText, pdfFilename || null, contacts.length]
    );
    const campaignId = result.lastID;
    const campaign = await get('SELECT * FROM campaigns WHERE id = ?', [campaignId]);

    // Create message rows for each contact
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const sender = activeNumbers[i % activeNumbers.length];
      await run(
        'INSERT INTO messages (campaign_id, contact_phone, contact_name, sender_number, status) VALUES (?, ?, ?, ?, ?)',
        [campaignId, c.phone, c.name || '', sender, 'queued']
      );
    }

    // Enqueue for sending
    await enqueueCampaign(campaign, contacts, activeNumbers);

    res.json({
      success: true,
      campaignId,
      totalQueued: contacts.length,
      numbersUsed: activeNumbers.length,
      perNumber: Math.ceil(contacts.length / activeNumbers.length)
    });
  } catch (err) {
    console.error('Campaign create error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/:id/pause
router.post('/:id/pause', async (req, res) => {
  try {
    const id = req.params.id;
    const campaign = await get('SELECT * FROM campaigns WHERE id = ?', [id]);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

    // Get unique sender numbers for this campaign
    const senders = await all(
      'SELECT DISTINCT sender_number FROM messages WHERE campaign_id = ?', [id]
    );
    for (const s of senders) {
      pauseQueue(s.sender_number);
    }

    await run("UPDATE campaigns SET status = 'paused' WHERE id = ?", [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/:id/resume
router.post('/:id/resume', async (req, res) => {
  try {
    const id = req.params.id;
    const campaign = await get('SELECT * FROM campaigns WHERE id = ?', [id]);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

    const senders = await all(
      'SELECT DISTINCT sender_number FROM messages WHERE campaign_id = ?', [id]
    );
    for (const s of senders) {
      resumeQueue(s.sender_number);
    }

    await run("UPDATE campaigns SET status = 'running' WHERE id = ?", [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/upload-pdf
router.post('/upload-pdf', pdfUpload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    res.json({
      success: true,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/campaigns/pdfs
router.get('/pdfs', (req, res) => {
  try {
    const pdfsDir = path.join(__dirname, '../pdfs');
    if (!fs.existsSync(pdfsDir)) {
      fs.mkdirSync(pdfsDir, { recursive: true });
      return res.json([]);
    }
    const files = fs.readdirSync(pdfsDir).filter(f => !f.startsWith('.'));
    res.json(files);
  } catch (e) {
    res.json([]);
  }
});

// GET /api/campaigns/queue-stats
router.get('/queue-stats', (req, res) => {
  try {
    res.json(getQueueStats());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/campaigns/:id/retry — re-enqueue unsent messages from a stuck campaign
router.post('/:id/retry', async (req, res) => {
  try {
    const id = req.params.id;
    const campaign = await get('SELECT * FROM campaigns WHERE id = ?', [id]);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });

    // Get unsent messages
    const unsentMessages = await all(
      "SELECT DISTINCT contact_phone, contact_name, sender_number FROM messages WHERE campaign_id = ? AND status IN ('queued', 'sending', 'failed')",
      [id]
    );

    if (unsentMessages.length === 0) {
      return res.json({ success: true, message: 'No unsent messages to retry' });
    }

    // Reset failed messages back to queued
    await run(
      "UPDATE messages SET status = 'queued', retry_count = 0 WHERE campaign_id = ? AND status IN ('failed', 'sending')",
      [id]
    );

    // Get connected numbers
    const senderNumbers = [...new Set(unsentMessages.map(m => m.sender_number))];
    const connectedNumbers = await all(
      "SELECT phone FROM wa_numbers WHERE status = 'connected' AND phone IN (" +
      senderNumbers.map(() => '?').join(',') + ')',
      senderNumbers
    );

    if (connectedNumbers.length === 0) {
      return res.status(400).json({ error: 'No WhatsApp numbers are currently connected' });
    }

    const activeNumbers = connectedNumbers.map(r => r.phone);
    const contacts = unsentMessages.map(m => ({
      phone: m.contact_phone,
      name: m.contact_name || 'Friend',
      city: '',
      company: ''
    }));

    await run("UPDATE campaigns SET status = 'running' WHERE id = ?", [id]);
    await enqueueCampaign(campaign, contacts, activeNumbers);

    res.json({
      success: true,
      retried: contacts.length,
      numbersUsed: activeNumbers.length
    });
  } catch (err) {
    console.error('Campaign retry error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/campaigns/:id
router.delete('/:id', async (req, res) => {
  try {
    const id = req.params.id;
    // Delete all messages associated with the campaign
    await run('DELETE FROM messages WHERE campaign_id = ?', [id]);
    // Delete the campaign itself
    await run('DELETE FROM campaigns WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
