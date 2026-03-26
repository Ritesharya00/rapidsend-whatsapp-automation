/**
 * WhatsApp message sender with 30-second timeout.
 * Supports PDF/image documents and text messages.
 */

const fs = require('fs');
const path = require('path');
const { formatForWhatsApp } = require('../utils/phoneUtils');

const SEND_TIMEOUT = 30000; // 30 seconds

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
    )
  ]);
}

/**
 * Send a document (PDF/image) with caption.
 */
async function sendPDFWithCaption(sock, toPhone, pdfPath, caption) {
  const formattedPhone = formatForWhatsApp(toPhone);

  // Check file exists
  if (!fs.existsSync(pdfPath)) {
    throw new Error(`File not found: ${pdfPath}`);
  }

  // Check file size (max 25MB)
  const stats = fs.statSync(pdfPath);
  if (stats.size > 25 * 1024 * 1024) {
    throw new Error(`File too large: ${(stats.size / 1024 / 1024).toFixed(1)}MB (max 25MB)`);
  }

  const ext = path.extname(pdfPath).toLowerCase();
  const fileName = path.basename(pdfPath);
  const fileBuffer = fs.readFileSync(pdfPath);

  let messageContent;

  // Send as image if image file, else as document
  if (['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext)) {
    messageContent = {
      image: fileBuffer,
      caption: caption || '',
      mimetype: ext === '.png' ? 'image/png'
        : ext === '.gif' ? 'image/gif'
        : ext === '.webp' ? 'image/webp'
        : 'image/jpeg'
    };
  } else {
    messageContent = {
      document: fileBuffer,
      mimetype: ext === '.pdf' ? 'application/pdf' : 'application/octet-stream',
      fileName: fileName,
      caption: caption || ''
    };
  }

  console.log(`[DEBUG Sender] sendPDF to ${toPhone} starting...`);
  const result = await withTimeout(
    sock.sendMessage(formattedPhone, messageContent),
    SEND_TIMEOUT,
    `sendPDF to ${toPhone}`
  );
  console.log(`[DEBUG Sender] sendPDF complete. Returning ID:`, result?.key?.id);

  return result;
}

/**
 * Send a text message.
 */
async function sendText(sock, toPhone, text) {
  const formattedPhone = formatForWhatsApp(toPhone);

  // Limit text to 4096 chars (WhatsApp limit)
  const truncated = text && text.length > 4096 ? text.slice(0, 4096) : text;

  console.log(`[DEBUG Sender] sendText to ${toPhone} starting...`);
  const result = await withTimeout(
    sock.sendMessage(formattedPhone, { text: truncated }),
    SEND_TIMEOUT,
    `sendText to ${toPhone}`
  );
  console.log(`[DEBUG Sender] sendText complete. Returning ID:`, result?.key?.id);

  return result;
}

module.exports = { sendPDFWithCaption, sendText };
