const express = require('express');
const { v4: uuid } = require('uuid');
const { body, validationResult } = require('express-validator');
const db = require('../utils/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/alerts  (public — anyone can view active alerts, filterable)
router.get('/', (req, res) => {
  const { severity, type, status } = req.query;
  let alerts = db.all('alerts');

  if (severity) alerts = alerts.filter((a) => a.severity === severity);
  if (type) alerts = alerts.filter((a) => a.type === type);
  if (status) alerts = alerts.filter((a) => a.status === status);

  alerts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return res.json({ success: true, count: alerts.length, alerts });
});

// GET /api/alerts/stats  (public — counts for dashboard widgets)
router.get('/stats', (req, res) => {
  const alerts = db.all('alerts');
  const reports = db.all('reports');
  const stats = {
    total: alerts.length,
    active: alerts.filter((a) => a.status === 'active').length,
    resolved: alerts.filter((a) => a.status === 'resolved').length,
    critical: alerts.filter((a) => a.severity === 'critical').length,
    totalReports: reports.length,
    byType: alerts.reduce((acc, a) => {
      acc[a.type] = (acc[a.type] || 0) + 1;
      return acc;
    }, {}),
  };
  return res.json({ success: true, stats });
});

// GET /api/alerts/:id
router.get('/:id', (req, res) => {
  const alert = db.findById('alerts', req.params.id);
  if (!alert) return res.status(404).json({ success: false, message: 'Alert not found.' });
  return res.json({ success: true, alert });
});

// POST /api/alerts  (admin/responder only)
router.post(
  '/',
  requireAuth,
  requireRole('admin', 'responder'),
  [
    body('title').trim().notEmpty().withMessage('Title is required'),
    body('type').trim().notEmpty().withMessage('Disaster type is required'),
    body('severity').isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid severity level'),
    body('description').trim().notEmpty().withMessage('Description is required'),
    body('location').trim().notEmpty().withMessage('Location is required'),
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    const { title, type, severity, description, location, lat, lng } = req.body;
    const alert = db.insert('alerts', {
      id: uuid(),
      title,
      type,
      severity,
      description,
      location,
      lat: lat != null ? Number(lat) : null,
      lng: lng != null ? Number(lng) : null,
      status: 'active',
      createdBy: req.user.name,
      createdAt: new Date().toISOString(),
    });

    // Broadcast the new alert instantly to every connected client
    const io = req.app.get('io');
    if (io) io.emit('alert:new', alert);

    return res.status(201).json({ success: true, message: 'Alert broadcast successfully.', alert });
  }
);

// PATCH /api/alerts/:id  (admin/responder only — e.g. mark resolved, edit details)
router.patch('/:id', requireAuth, requireRole('admin', 'responder'), (req, res) => {
  const allowed = ['title', 'type', 'severity', 'description', 'location', 'lat', 'lng', 'status'];
  const patch = {};
  allowed.forEach((key) => {
    if (req.body[key] !== undefined) patch[key] = req.body[key];
  });

  const updated = db.update('alerts', req.params.id, patch);
  if (!updated) return res.status(404).json({ success: false, message: 'Alert not found.' });

  const io = req.app.get('io');
  if (io) io.emit('alert:update', updated);

  return res.json({ success: true, message: 'Alert updated successfully.', alert: updated });
});

// DELETE /api/alerts/:id  (admin only)
router.delete('/:id', requireAuth, requireRole('admin'), (req, res) => {
  const removed = db.remove('alerts', req.params.id);
  if (!removed) return res.status(404).json({ success: false, message: 'Alert not found.' });

  const io = req.app.get('io');
  if (io) io.emit('alert:delete', { id: req.params.id });

  return res.json({ success: true, message: 'Alert removed successfully.' });
});

module.exports = router;
