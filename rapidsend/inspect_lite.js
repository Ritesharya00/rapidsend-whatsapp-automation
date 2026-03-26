const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const dbPath = path.join(__dirname, 'backend', 'database.sqlite');
const db = new sqlite3.Database(dbPath);

db.all("SELECT id, phone FROM conversations ORDER BY id DESC LIMIT 10", (err, rows) => {
  console.log("CONVERSATIONS:", rows);
  db.all("SELECT id, phone, role, substr(content, 1, 20) as msg FROM conversation_messages ORDER BY id DESC LIMIT 10", (err, rows) => {
    console.log("CONV_MESSAGES:", rows);
    db.all("SELECT id, contact_phone, status FROM messages ORDER BY id DESC LIMIT 10", (err, rows) => {
      console.log("CAMPAIGN_MESSAGES:", rows);
      db.close();
    });
  });
});
