const { all, get, run } = require('./backend/db.js');
const { personalize } = require('./backend/utils/templateEngine.js');

async function sync() {
  console.log('Starting backfill of old messages...');
  try {
    const sentMessages = await all("SELECT * FROM messages WHERE status = 'sent'");
    console.log(`Found ${sentMessages.length} sent messages`);
    
    let synced = 0;
    const campaigns = {};
    for (const msg of sentMessages) {
      if (!campaigns[msg.campaign_id]) {
         const camp = await get("SELECT template_text FROM campaigns WHERE id = ?", [msg.campaign_id]);
         campaigns[msg.campaign_id] = camp ? camp.template_text : '';
      }
      const templateText = campaigns[msg.campaign_id];
      if (!templateText) continue;

      // We need contact city/company but the messages table doesn't have it directly. 
      // We'll query contacts table just in case.
      const contact = await get("SELECT city, company FROM contacts WHERE phone = ? LIMIT 1", [msg.contact_phone]) || {};

      await run(
        'INSERT OR IGNORE INTO conversations (phone, name, campaign_id, step, data, lang, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [msg.contact_phone, msg.contact_name || 'Friend', msg.campaign_id, 'INITIAL', '{}', 'hindi', 'active']
      );

      const caption = personalize(templateText, {
        name: msg.contact_name || 'Friend',
        phone: msg.contact_phone,
        city: contact.city || '',
        company: contact.company || ''
      });

      const existingMsg = await get("SELECT id FROM conversation_messages WHERE phone = ? AND content = ? AND role = 'assistant'", [msg.contact_phone, caption]);
      
      if (!existingMsg) {
        let sentAtStr = msg.message_sent_at;
        // fallback to current timestamp if somehow null
        if (!sentAtStr) {
          sentAtStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
        }
        
        await run(
          'INSERT INTO conversation_messages (phone, role, content, created_at) VALUES (?, ?, ?, ?)',
          [msg.contact_phone, 'assistant', caption, sentAtStr]
        );
        synced++;
      }
    }
    
    // Also explicitly make sure there's no weird empty updated_at.
    await run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL");
    
    console.log(`Sync complete! Added ${synced} messages into chat history.`);
  } catch (err) {
    console.error('Sync failed:', err);
  } finally {
    process.exit(0);
  }
}

sync();
