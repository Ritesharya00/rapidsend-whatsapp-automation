const express = require('express');
const router = express.Router();
const XLSX = require('xlsx');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { run, get, all } = require('../db');
const { excelUpload } = require('../middleware/upload');
const { normalizePhone, isValidIndianPhone, sanitizeName } = require('../utils/phoneUtils');

// POST /api/contacts/upload
router.post('/upload', excelUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    let rows;
    try {
      const workbook = XLSX.readFile(req.file.path);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(sheet);
    } catch (parseErr) {
      // Clean up temp file
      try { fs.unlinkSync(req.file.path); } catch (e) {}
      return res.status(400).json({ error: 'Could not parse file. Please upload a valid .xlsx or .csv file.' });
    }

    if (!rows || rows.length === 0) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
      return res.status(400).json({ error: 'File is empty or has no valid rows' });
    }

    // Max 50,000 contacts check
    const warnings = [];
    if (rows.length > 50000) {
      warnings.push(`File has ${rows.length} rows. Only first 50,000 will be processed.`);
      rows = rows.slice(0, 50000);
    }

    const uploadId = uuidv4();
    const seen = new Set();
    let total = 0, valid = 0, invalid = 0, duplicates = 0;
    const contacts = [];

    // Auto-detect column names (case-insensitive)
    const sampleRow = rows[0];
    const headers = Object.keys(sampleRow);
    const findCol = (patterns) => headers.find(h =>
      patterns.some(p => h.toLowerCase().replace(/[^a-z]/g, '').includes(p))
    );

    const nameCol = findCol(['name', 'fullname', 'contactname', 'customername']);
    const phoneCol = findCol(['phone', 'mobile', 'contact', 'number', 'cell', 'whatsapp']);
    const cityCol = findCol(['city', 'town']);
    const companyCol = findCol(['company', 'business', 'firm', 'organization']);

    if (!phoneCol) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
      return res.status(400).json({
        error: 'No phone/mobile column found. Please ensure your file has a column named "Phone", "Mobile", or "Contact Number".'
      });
    }

    if (!nameCol) {
      warnings.push('No "Name" column found. Contacts will be saved without names.');
    }

    for (const row of rows) {
      total++;

      let name = nameCol ? sanitizeName(row[nameCol]) : '';
      let phone = row[phoneCol] ? String(row[phoneCol]).trim() : '';
      let city = cityCol ? String(row[cityCol] || '').trim() : '';
      let company = companyCol ? String(row[companyCol] || '').trim() : '';

      // Normalize phone
      phone = normalizePhone(phone);

      // Validate
      if (!isValidIndianPhone(phone)) {
        invalid++;
        continue;
      }

      // Duplicate check within upload
      if (seen.has(phone)) {
        duplicates++;
        continue;
      }
      seen.add(phone);

      valid++;
      contacts.push({ name, phone, city, company, upload_id: uploadId });
    }

    // Batch insert to DB
    const originalFilename = req.file.originalname || 'Unknown file';
    for (const c of contacts) {
      await run(
        'INSERT INTO contacts (name, phone, upload_id, city, company, is_valid, source_file) VALUES (?, ?, ?, ?, ?, 1, ?)',
        [c.name, c.phone, c.upload_id, c.city, c.company, originalFilename]
      );
    }

    // Clean up temp file
    try { fs.unlinkSync(req.file.path); } catch (e) {}

    res.json({
      uploadId,
      originalName: originalFilename,
      total,
      valid,
      invalid,
      duplicatesRemoved: duplicates,
      preview: contacts.slice(0, 10),
      warnings
    });
  } catch (err) {
    console.error('Contact upload error:', err.message);
    res.status(500).json({ error: 'Upload failed: ' + err.message });
  }
});

// GET /api/contacts/uploads — list all upload batches
router.get('/uploads', async (req, res) => {
  try {
    const rows = await all(
      `SELECT upload_id,
              COUNT(*) as total,
              SUM(CASE WHEN is_valid = 1 THEN 1 ELSE 0 END) as valid,
              SUM(CASE WHEN is_valid = 0 THEN 1 ELSE 0 END) as invalid,
              MIN(uploaded_at) as uploaded_at,
              MAX(source_file) as source_file
       FROM contacts GROUP BY upload_id ORDER BY uploaded_at DESC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/contacts/uploads/:upload_id — delete an upload batch
router.delete('/uploads/:upload_id', async (req, res) => {
  try {
    const { upload_id } = req.params;
    await run('DELETE FROM contacts WHERE upload_id = ?', [upload_id]);
    res.json({ success: true, message: 'Upload batch deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
