const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const db = new sqlite3.Database(
  path.join(__dirname, '../rapidsend.db'),
  err => { if (err) console.error('DB Error:', err); else console.log('✅ Database connected'); }
);

db.serialize(() => {
  // Performance
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA synchronous = NORMAL');
  db.run('PRAGMA foreign_keys = ON');
  db.run('PRAGMA busy_timeout = 10000');
  db.run('PRAGMA cache_size = -64000');

  db.run(`CREATE TABLE IF NOT EXISTS wa_numbers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    phone       TEXT UNIQUE NOT NULL,
    status      TEXT DEFAULT 'disconnected',
    added_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_active DATETIME
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS contacts (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT DEFAULT '',
    phone       TEXT NOT NULL,
    upload_id   TEXT NOT NULL,
    city        TEXT DEFAULT '',
    company     TEXT DEFAULT '',
    is_valid    INTEGER DEFAULT 1,
    uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS campaigns (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,
    upload_id      TEXT NOT NULL,
    template_text  TEXT NOT NULL,
    pdf_filename   TEXT,
    status         TEXT DEFAULT 'pending',
    total_contacts INTEGER DEFAULT 0,
    sent_count     INTEGER DEFAULT 0,
    created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
    started_at     DATETIME,
    completed_at   DATETIME
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS messages (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id     INTEGER NOT NULL,
    contact_phone   TEXT NOT NULL,
    contact_name    TEXT DEFAULT '',
    sender_number   TEXT NOT NULL,
    status          TEXT DEFAULT 'queued',
    retry_count     INTEGER DEFAULT 0,
    message_sent_at DATETIME,
    delivered_at    DATETIME,
    read_at         DATETIME
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS replies (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    from_phone        TEXT NOT NULL,
    to_number         TEXT NOT NULL,
    campaign_id       INTEGER,
    message_text      TEXT,
    is_lead           INTEGER DEFAULT 0,
    reply_received_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS conversations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    phone       TEXT UNIQUE NOT NULL,
    name        TEXT DEFAULT '',
    campaign_id INTEGER,
    step        TEXT DEFAULT 'INITIAL',
    data        TEXT DEFAULT '{}',
    lang        TEXT DEFAULT 'hindi',
    status      TEXT DEFAULT 'active',
    started_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS conversation_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    phone      TEXT NOT NULL,
    role       TEXT NOT NULL,
    content    TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_conv_msg_phone ON conversation_messages(phone)`);

  db.run(`CREATE TABLE IF NOT EXISTS leads (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT DEFAULT '',
    phone           TEXT UNIQUE NOT NULL,
    state           TEXT DEFAULT '',
    city            TEXT DEFAULT '',
    business_type   TEXT DEFAULT '',
    investment      TEXT DEFAULT '',
    experience      TEXT DEFAULT '',
    sender_number   TEXT DEFAULT '',
    campaign_id     INTEGER,
    campaign_name   TEXT DEFAULT '',
    status          TEXT DEFAULT 'interested',
    notes           TEXT DEFAULT '',
    lead_created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS blacklist (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    phone    TEXT UNIQUE NOT NULL,
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS messages_config (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    config_key   TEXT UNIQUE NOT NULL,
    config_value TEXT,
    updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // ─── Safe migrations for old databases ───
  // Add columns that may be missing from older schema versions.
  // "duplicate column name" errors are silently ignored.
  const safeAlter = (sql) => {
    db.run(sql, (err) => {
      if (err && !err.message.includes('duplicate column name')) {
        console.warn('Migration warning:', err.message);
      }
    });
  };

  safeAlter('ALTER TABLE contacts ADD COLUMN city TEXT DEFAULT ""');
  safeAlter('ALTER TABLE contacts ADD COLUMN company TEXT DEFAULT ""');
  safeAlter('ALTER TABLE contacts ADD COLUMN source_file TEXT DEFAULT ""');
  safeAlter('ALTER TABLE campaigns ADD COLUMN started_at DATETIME');
  safeAlter('ALTER TABLE campaigns ADD COLUMN completed_at DATETIME');
  safeAlter('ALTER TABLE messages ADD COLUMN delivered_at DATETIME');
  safeAlter('ALTER TABLE messages ADD COLUMN read_at DATETIME');
  safeAlter('ALTER TABLE leads ADD COLUMN notes TEXT DEFAULT ""');
  safeAlter('ALTER TABLE leads ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP');
  safeAlter('ALTER TABLE leads ADD COLUMN sender_number TEXT DEFAULT ""');
  safeAlter('ALTER TABLE leads ADD COLUMN campaign_name TEXT DEFAULT ""');
  safeAlter('ALTER TABLE conversations ADD COLUMN campaign_id INTEGER');
  safeAlter('ALTER TABLE conversation_messages ADD COLUMN attachment TEXT DEFAULT ""');
  safeAlter('ALTER TABLE conversation_messages ADD COLUMN message_id TEXT');
  safeAlter('CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_id ON conversation_messages(message_id)');
  safeAlter('ALTER TABLE conversation_messages ADD COLUMN status TEXT DEFAULT "sent"');
  safeAlter('ALTER TABLE conversations ADD COLUMN lang TEXT DEFAULT "hindi"');
  safeAlter('ALTER TABLE conversations ADD COLUMN name TEXT DEFAULT ""');
  safeAlter('ALTER TABLE conversations ADD COLUMN data TEXT DEFAULT "{}"');
  safeAlter('ALTER TABLE conversations ADD COLUMN status TEXT DEFAULT "active"');
  safeAlter('ALTER TABLE conversations ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP');

  // Default settings
  const si = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  [
    ['min_delay', '15'],
    ['max_delay', '45'],
    ['batch_size', '50'],
    ['batch_break', '300'],
    ['daily_limit', '800'],
    ['night_mode', 'true'],
    ['night_start', '22'],
    ['night_end', '9'],
    ['max_retries', '3'],
    ['send_timeout', '30'],
    ['company_name', 'Our Pharma Company'],
    ['business_description', ''],
    ['anthropic_api_key', '']
  ].forEach(([k, v]) => si.run(k, v));
  si.finalize();

  // Default message templates
  const mc = db.prepare('INSERT OR IGNORE INTO messages_config (config_key, config_value) VALUES (?, ?)');
  [
    ['first_message_caption', ''],
    ['auto_reply_pdf', ''],
    ['auto_reply_message', 'Here is the product catalog you requested.'],
    ['unknown_reply_message', 'Please reply with:\n\n1️⃣ Yes\n2️⃣ No'],
    ['thankyou_message', 'Thank you so much {Name}! 🙏\nOur team will contact you soon.'],
    ['not_interested_message', 'Thank you {Name}. No worries at all. If you change your mind, feel free to reach out anytime. 🙏'],
  ].forEach(([k, v]) => mc.run(k, v));
  mc.finalize();

  console.log('✅ All tables ready');
});

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      db.run(sql, params, function (err) {
        if (err) {
          if (err.code === 'SQLITE_BUSY' && n > 0) setTimeout(() => attempt(n - 1), 100);
          else reject(err);
        } else resolve({ lastID: this.lastID, changes: this.changes });
      });
    };
    attempt(5);
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err); else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err); else resolve(rows || []);
    });
  });
}

module.exports = { db, run, get, all };
