// demo-data.js
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('../rapidsend.db');
db.run("INSERT INTO wa_numbers (phone, status) VALUES ('9999999999', 'connected')");
db.run("INSERT INTO contacts (name, phone, upload_id, is_valid) VALUES ('Demo User', '9999999999', 'demo-upload', 1)");
db.run("INSERT INTO campaigns (name, upload_id, template_text, pdf_filename, total_contacts, status) VALUES ('Demo Campaign', 'demo-upload', 'Hello {Name}', NULL, 1, 'running')");
db.run("INSERT INTO messages (campaign_id, contact_phone, contact_name, sender_number, status) VALUES (1, '9999999999', 'Demo User', '9999999999', 'sent')");
db.run("INSERT INTO replies (from_phone, to_number, campaign_id, message_text) VALUES ('9999999999', '9999999999', 1, 'Interested!')");
db.run("INSERT INTO leads (name, phone, business_type, state, city, investment, experience, sender_number, campaign_id, status) VALUES ('Demo User', '9999999999', 'Retail', 'State', 'City', '1L-2L', 'Yes', '9999999999', 1, 'interested')");
db.close();
console.log('Demo data inserted.');
