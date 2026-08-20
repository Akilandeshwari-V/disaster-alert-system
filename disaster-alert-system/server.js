const path = require('path');

require('dotenv').config({
  path: path.join(__dirname, '.env'),
  override: true
});

const express = require('express');
const http = require('http');
const cors = require('cors');
const morgan = require('morgan');
const { Server } = require('socket.io');

const authRoutes = require('./routes/auth');
const alertRoutes = require('./routes/alerts');
const reportRoutes = require('./routes/reports');
const gdacsRoutes = require('./routes/gdacs');
const seed = require('./utils/seed');

// Make sure default admin + sample data exist on first boot
seed();

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*'
  }
});

app.set('io', io);

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/gdacs', gdacsRoutes);
app.use('/api/disasters', gdacsRoutes);

// Google Maps configuration
app.get('/api/config', (req, res) => {
  res.json({
    success: true,
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || ''
  });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Disaster Alert Management System API is running.',
    time: new Date().toISOString()
  });
});

// Socket.io
let connectedClients = 0;

io.on('connection', (socket) => {
  connectedClients++;

  io.emit('presence:count', connectedClients);

  socket.on('disconnect', () => {
    connectedClients--;

    io.emit('presence:count', connectedClients);
  });
});

// SPA fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return next();
  }

  res.sendFile(
    path.join(__dirname, 'public', 'index.html')
  );
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);

  res.status(500).json({
    success: false,
    message: 'Something went wrong on the server.'
  });
});

// Start server
const PORT = process.env.PORT || 5000;

server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('🚨 Disaster Alert Management System');
  console.log(`🌐 http://localhost:${PORT}`);
  console.log('');
});