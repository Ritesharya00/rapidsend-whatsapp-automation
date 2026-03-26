/**
 * Ban detection: tracks consecutive failures per WhatsApp number.
 * 15 consecutive fails → mark number as idle (potentially banned).
 */

const failureCounts = {};
const BAN_THRESHOLD = 15;

function recordFailure(phone) {
  if (!failureCounts[phone]) failureCounts[phone] = 0;
  failureCounts[phone]++;
  const isBanned = failureCounts[phone] >= BAN_THRESHOLD;
  if (isBanned) {
    console.warn(`⚠️ Ban detected for ${phone}: ${failureCounts[phone]} consecutive failures`);
  }
  return { count: failureCounts[phone], isBanned };
}

function recordSuccess(phone) {
  failureCounts[phone] = 0;
}

function isBanned(phone) {
  return (failureCounts[phone] || 0) >= BAN_THRESHOLD;
}

function getStatus(phone) {
  return {
    phone,
    failures: failureCounts[phone] || 0,
    isBanned: isBanned(phone),
    threshold: BAN_THRESHOLD
  };
}

function resetAll() {
  Object.keys(failureCounts).forEach(k => delete failureCounts[k]);
}

module.exports = { recordFailure, recordSuccess, isBanned, getStatus, resetAll };
