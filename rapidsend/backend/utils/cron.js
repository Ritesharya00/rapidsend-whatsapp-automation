/**
 * Cron jobs for background maintenance.
 * - Every hour: clean stale conversations (>48h → abandoned)
 * - Every 5 min: auto-complete campaigns where sent >= total
 */

const cron = require('node-cron');
const { run, all } = require('../db');

function startCronJobs() {
  // Every hour: clean stale conversations
  cron.schedule('0 * * * *', async () => {
    try {
      const result = await run(
        "UPDATE conversations SET status = 'abandoned' WHERE status = 'active' AND updated_at < datetime('now', '-48 hours')"
      );
      if (result.changes > 0) {
        console.log(`🧹 Cleaned ${result.changes} stale conversations`);
      }
    } catch (err) {
      console.error('Cron: stale conversation cleanup error:', err.message);
    }
  });

  // Every 5 minutes: mark completed campaigns
  cron.schedule('*/5 * * * *', async () => {
    try {
      const result = await run(
        "UPDATE campaigns SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE status = 'running' AND sent_count >= total_contacts AND total_contacts > 0"
      );
      if (result.changes > 0) {
        console.log(`✅ Auto-completed ${result.changes} campaigns`);
      }
    } catch (err) {
      console.error('Cron: campaign completion error:', err.message);
    }
  });

  // Every 6 hours: clean old completed messages metadata
  cron.schedule('0 */6 * * *', async () => {
    try {
      // Clean conversation_messages older than 7 days for completed/abandoned conversations
      await run(
        "DELETE FROM conversation_messages WHERE phone IN (SELECT phone FROM conversations WHERE status IN ('completed', 'abandoned')) AND created_at < datetime('now', '-7 days')"
      );
    } catch (err) {
      console.error('Cron: message cleanup error:', err.message);
    }
  });

  console.log('⏰ Cron jobs started');
}

module.exports = { startCronJobs };
