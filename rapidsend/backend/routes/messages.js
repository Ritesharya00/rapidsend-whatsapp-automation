const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { run, get, all } = require('../db');
const { pdfUpload } = require('../middleware/upload');
const { validateTemplate, getPreview } = require('../utils/templateEngine');

// GET /api/messages/config — all message config as key-value
router.get('/config', async (req, res) => {
  try {
    const rows = await all('SELECT config_key, config_value FROM messages_config');
    const config = {};
    for (const row of rows) {
      config[row.config_key] = row.config_value;
    }
    res.json(config);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/messages/config — update multiple keys
router.put('/config', async (req, res) => {
  try {
    const updates = req.body;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ error: 'Invalid request body' });
    }

    for (const [key, value] of Object.entries(updates)) {
      const existing = await get('SELECT id FROM messages_config WHERE config_key = ?', [key]);
      if (existing) {
        await run(
          'UPDATE messages_config SET config_value = ?, updated_at = CURRENT_TIMESTAMP WHERE config_key = ?',
          [value, key]
        );
      } else {
        await run(
          'INSERT INTO messages_config (config_key, config_value) VALUES (?, ?)',
          [key, value]
        );
      }
    }

    res.json({ success: true, updated: Object.keys(updates).length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/messages/upload-pdf — upload PDF to pdfs/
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

// GET /api/messages/pdfs — list all files in pdfs/
router.get('/pdfs', (req, res) => {
  try {
    const pdfsDir = path.join(__dirname, '../pdfs');
    if (!fs.existsSync(pdfsDir)) {
      fs.mkdirSync(pdfsDir, { recursive: true });
      return res.json([]);
    }
    const files = fs.readdirSync(pdfsDir)
      .filter(f => !f.startsWith('.'))
      .map(f => {
        const stat = fs.statSync(path.join(pdfsDir, f));
        return {
          filename: f,
          size: stat.size,
          uploadedAt: stat.mtime
        };
      });
    res.json(files);
  } catch (err) {
    res.json([]);
  }
});

// POST /api/messages/preview — validate template and get previews
router.post('/preview', async (req, res) => {
  try {
    const { template, uploadId } = req.body;
    if (!template) return res.status(400).json({ error: 'Template required' });

    const validation = validateTemplate(template);

    let previews = [];
    if (uploadId) {
      const contacts = await all(
        'SELECT name, phone, city, company FROM contacts WHERE upload_id = ? AND is_valid = 1 LIMIT 3',
        [uploadId]
      );
      previews = getPreview(template, contacts);
    } else {
      previews = getPreview(template, []);
    }

    res.json({ validation, previews });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
