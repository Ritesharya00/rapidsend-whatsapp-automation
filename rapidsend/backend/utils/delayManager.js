/**
 * 3-Layer delay system:
 * Layer 1: Random delay between minDelay and maxDelay (per message)
 * Layer 2: Batch break after every batchSize messages
 * Layer 3: Night mode check — pause 10PM–9AM
 */

const { get } = require('../db');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getSettings() {
  const rows = {};
  const keys = ['min_delay', 'max_delay', 'batch_size', 'batch_break', 'night_mode', 'night_start', 'night_end'];
  for (const key of keys) {
    const row = await get('SELECT value FROM settings WHERE key = ?', [key]);
    rows[key] = row ? row.value : null;
  }
  return {
    minDelay: parseInt(rows.min_delay) || 15,
    maxDelay: parseInt(rows.max_delay) || 45,
    batchSize: parseInt(rows.batch_size) || 50,
    batchBreak: parseInt(rows.batch_break) || 300,
    nightMode: rows.night_mode === 'true',
    nightStart: parseInt(rows.night_start) || 22,
    nightEnd: parseInt(rows.night_end) || 9
  };
}

function randomDelay(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function isNightTime(nightStart, nightEnd) {
  const hour = new Date().getHours();
  if (nightStart > nightEnd) {
    // e.g., 22 to 9 — wraps midnight
    return hour >= nightStart || hour < nightEnd;
  }
  return hour >= nightStart && hour < nightEnd;
}

async function waitUntilMorning(nightEnd) {
  const now = new Date();
  const target = new Date();
  target.setHours(nightEnd, 0, 0, 0);
  if (target <= now) {
    target.setDate(target.getDate() + 1);
  }
  const waitMs = target - now;
  console.log(`🌙 Night mode: sleeping until ${nightEnd}:00 (${Math.round(waitMs / 60000)} minutes)`);
  await sleep(waitMs);
}

/**
 * Apply the 3-layer delay system.
 * @param {number} messageIndex - Current message index in the batch
 * @returns {Promise<void>}
 */
async function applyDelay(messageIndex) {
  const settings = await getSettings();

  // Layer 3: Night mode check
  if (settings.nightMode && isNightTime(settings.nightStart, settings.nightEnd)) {
    console.log(`[DEBUG Delay] Night mode active. Pausing queue.`);
    await waitUntilMorning(settings.nightEnd);
  }

  // Layer 2: Batch break
  if (messageIndex > 0 && messageIndex % settings.batchSize === 0) {
    console.log(`📦 Batch break: pausing ${settings.batchBreak}s after ${messageIndex} messages`);
    await sleep(settings.batchBreak * 1000);
  }

  // Layer 1: Random delay per message
  const delaySeconds = randomDelay(settings.minDelay, settings.maxDelay);
  console.log(`[DEBUG Delay] Message ${messageIndex} waiting for random delay: ${delaySeconds}s...`);
  await sleep(delaySeconds * 1000);
  console.log(`[DEBUG Delay] Message ${messageIndex} random delay finished.`);
}

/**
 * Check if daily limit reached for a sender number.
 */
async function isDailyLimitReached(senderNumber) {
  const settings = await getSettings();
  const row = await get(
    "SELECT COUNT(*) as cnt FROM messages WHERE sender_number = ? AND status = 'sent' AND DATE(message_sent_at) = DATE('now')",
    [senderNumber]
  );
  return (row?.cnt || 0) >= settings.dailyLimit;
}

module.exports = { applyDelay, isDailyLimitReached, sleep, getSettings, isNightTime };
