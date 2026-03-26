require('dotenv').config({ path: require('path').join(__dirname, '.env') });

// Global error handlers — log only, never crash
process.on('uncaughtException', (err) => {
  console.error('💥 Uncaught Exception:', err.message);
  console.error(err.stack);
});
process.on('unhandledRejection', (reason) => {
  console.error('💥 Unhandled Rejection:', reason);
});

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');

// Initialize DB first
const { run } = require('./db');

// Import routes
const dashboardRoutes = require('./routes/dashboard');
const whatsappRoutes = require('./routes/whatsapp');
const messagesRoutes = require('./routes/messages');
const contactRoutes = require('./routes/contacts');
const campaignRoutes = require('./routes/campaigns');
const leadRoutes = require('./routes/leads');
const settingsRoutes = require('./routes/settings');
const chatRoutes = require('./routes/chat');

// Import services
const { setIO: setSessionIO, restoreAllSessions } = require('./whatsapp/sessionManager');
const { setIO: setQueueIO, resumeStuckCampaigns } = require('./queues/messageQueue');
const { setIO: setConvIO } = require('./whatsapp/conversationEngine');
const { startCronJobs } = require('./utils/cron');

// Import middleware
const { generalLimiter, uploadLimiter } = require('./middleware/rateLimiter');
const { requireAuth } = require('./middleware/auth');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  },
  pingTimeout: 60000,
  pingInterval: 25000
});

// Middleware
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Static files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/pdfs', express.static(path.join(__dirname, 'pdfs')));

// Make io accessible
app.set('io', io);

// Rate limiters
app.use('/api', generalLimiter);
app.use('/api/contacts', uploadLimiter);

// Routes
// Public — no auth needed
app.use('/api/auth', require('./routes/auth'));

// Protected — all require login
app.use('/api/dashboard', requireAuth, dashboardRoutes);
app.use('/api/whatsapp',  requireAuth, whatsappRoutes);
app.use('/api/messages',  requireAuth, messagesRoutes);
app.use('/api/contacts',  requireAuth, uploadLimiter, contactRoutes);
app.use('/api/campaigns', requireAuth, campaignRoutes);
app.use('/api/leads',     requireAuth, leadRoutes);
app.use('/api/settings',  requireAuth, settingsRoutes);
app.use('/api/chat',      requireAuth, chatRoutes);

// Health check
app.get('/api/health', (req, res) => res.json({
  status: 'ok',
  time: new Date().toISOString(),
  uptime: process.uptime()
}));

// 404 handler
app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Express error:', err.message);

  // Multer errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File too large. Maximum size exceeded.' });
  }
  if (err.message && err.message.includes('Only')) {
    return res.status(400).json({ error: err.message });
  }

  res.status(500).json({ error: 'Internal server error' });
});

// Socket.io
io.on('connection', (socket) => {
  console.log('🔌 Client connected:', socket.id);
  socket.on('disconnect', () => {
    console.log('🔌 Client disconnected:', socket.id);
  });
});

// Inject io into services
setSessionIO(io);
setQueueIO(io);
setConvIO(io);

// Start server
const PORT = process.env.PORT || 3001;
server.listen(PORT, async () => {
  console.log(`\n🚀 RapidSend backend running on http://localhost:${PORT}`);
  console.log(`📡 Socket.io ready`);
  console.log(`📁 Routes: dashboard, whatsapp, messages, contacts, campaigns, leads, settings\n`);

  try {
    await run(`DELETE FROM leads WHERE length(phone) != 10`);
    await run(`DELETE FROM leads WHERE phone NOT LIKE '6%' AND phone NOT LIKE '7%' AND phone NOT LIKE '8%' AND phone NOT LIKE '9%'`);
    await run(`DELETE FROM replies WHERE length(from_phone) != 10`);
    await run(`DELETE FROM conversations WHERE length(phone) != 10`);
    console.log('✅ Cleaned up old database records');
  } catch (err) {
    console.warn('⚠️ DB Cleanup error:', err.message);
  }

  // Restore WhatsApp sessions
  try {
    await restoreAllSessions();
    console.log('✅ WhatsApp sessions restored');
  } catch (err) {
    console.warn('⚠️ Session restore warning:', err.message);
  }

  // Start cron jobs
  try {
    startCronJobs();
  } catch (err) {
    console.warn('⚠️ Cron jobs warning:', err.message);
  }

  // Resume stuck campaigns after a short delay (let sessions fully connect)
  setTimeout(async () => {
    try {
      await resumeStuckCampaigns();
    } catch (err) {
      console.warn('⚠️ Campaign resume warning:', err.message);
    }
  }, 15000);
});

module.exports = { app, server, io };
