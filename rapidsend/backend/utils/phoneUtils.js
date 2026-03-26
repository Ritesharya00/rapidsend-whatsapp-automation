/**
 * Validate and normalize Indian phone numbers.
 * Rules: 10 digits, starts with 6/7/8/9, removes +91 prefix.
 */

function normalizePhone(phone) {
  if (!phone) return '';
  let cleaned = String(phone).replace(/\D/g, '');
  // Remove country code prefixes
  if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('091') && cleaned.length === 13) {
    cleaned = cleaned.slice(3);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }
  return cleaned;
}

function isValidIndianPhone(phone) {
  const normalized = normalizePhone(phone);
  if (normalized.length !== 10) return false;
  if (!/^[6-9]/.test(normalized)) return false;
  return true;
}

function formatForWhatsApp(phone) {
  const digits = String(phone).replace(/\D/g, '');
  // Remove 91 prefix if present, keep 10 digits
  const clean = digits.startsWith('91') && digits.length === 12
    ? digits.slice(2)
    : digits;
  // Always use @s.whatsapp.net for individual chats
  // Never use @g.us (groups) or @broadcast
  return '91' + clean + '@s.whatsapp.net';
}

function extractFromJid(jid) {
  if (!jid) return '';
  return String(jid).split(':')[0].split('@')[0].replace(/\D/g, '');
}

function sanitizeName(name) {
  if (!name) return '';
  return String(name)
    .replace(/<[^>]*>/g, '')     // Strip HTML tags
    .replace(/[<>"'&]/g, '')     // Strip dangerous chars
    .trim()
    .slice(0, 100);              // Max 100 chars
}

module.exports = { normalizePhone, isValidIndianPhone, formatForWhatsApp, extractFromJid, sanitizeName };
