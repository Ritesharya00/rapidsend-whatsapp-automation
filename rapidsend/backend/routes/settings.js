const express = require('express');
const router = express.Router();
const { run, get, all } = require('../db');
const { DEFAULT_SETTINGS, validateSetting, PRESETS } = require('../config/settings');

// GET /api/settings
router.get('/', async (req, res) => {
  try {
    const rows = await all('SELECT key, value FROM settings');
    const dbSettings = {};
    for (const row of rows) {
      dbSettings[row.key] = row.value;
    }
    // Merge with defaults
    const settings = { ...DEFAULT_SETTINGS, ...dbSettings };

    // Get connected WA numbers count for daily limit display
    const waCount = await get("SELECT COUNT(*) as cnt FROM wa_numbers WHERE status = 'connected'");
    settings._connectedNumbers = waCount?.cnt || 0;

    // Check AI status
    settings._aiActive = !!(settings.anthropic_api_key && settings.anthropic_api_key !== '' && settings.anthropic_api_key !== 'sk-ant-your-key-here');

    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/settings
router.put('/', async (req, res) => {
  try {
    const updates = req.body;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ error: 'Invalid request body' });
    }

    // Handle preset
    if (updates._preset && PRESETS[updates._preset]) {
      const preset = PRESETS[updates._preset];
      for (const [key, value] of Object.entries(preset)) {
        await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(value)]);
      }
      delete updates._preset;
    }

    const errors = [];
    for (const [key, value] of Object.entries(updates)) {
      if (key.startsWith('_')) continue; // Skip internal fields

      if (!validateSetting(key, value)) {
        errors.push(`Invalid value for ${key}`);
        continue;
      }

      await run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(value)]);
    }

    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join(', ') });
    }

    // Update env if API key changed
    if (updates.anthropic_api_key) {
      process.env.ANTHROPIC_API_KEY = updates.anthropic_api_key;
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/presets
router.get('/presets', (req, res) => {
  res.json(PRESETS);
});

module.exports = router;
