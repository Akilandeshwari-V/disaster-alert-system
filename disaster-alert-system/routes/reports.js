const express = require('express');
const { v4: uuid } = require('uuid');
const { body, validationResult } = require('express-validator');
const db = require('../utils/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/reports  (admin/responder only — the incoming queue)
router.get('/', requireAuth, requireRole('admin', 'responder'), (req, res) => {
  const reports = db.all('reports').sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return res.json({ success: true, count: reports.length, reports });
});

// GET /api/reports/mine  (a citizen's own submitted reports)
router.get('/mine', requireAuth, (req, res) => {
  const reports = db
    .find('reports', (r) => r.reportedById === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return res.json({ success: true, count: reports.length, reports });
});

// POST /api/reports  (any logged-in user can report an incident)
router.post(
  '/',
  requireAuth,
  [
    body('type').trim().notEmpty().withMessage('Incident type is required'),
    body('description').trim().notEmpty().withMessage('Description is required'),
    body('location').trim().notEmpty().withMessage('Location is required'),
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    const { type, description, location, lat, lng, severity } = req.body;
    const report = db.insert('reports', {
      id: uuid(),
      type,
      description,
      location,
      lat: lat != null ? Number(lat) : null,
      lng: lng != null ? Number(lng) : null,
      severity: severity || 'unknown',
      status: 'pending',
      reportedById: req.user.id,
      reportedByName: req.user.name,
      createdAt: new Date().toISOString(),
    });

    const io = req.app.get('io');
    if (io) io.emit('report:new', report);

    return res.status(201).json({ success: true, message: 'Incident reported. Emergency teams have been notified.', report });
  }
);

// PATCH /api/reports/:id  (admin/responder — triage: acknowledge, resolve, escalate to alert)
router.patch('/:id', requireAuth, requireRole('admin', 'responder'), (req, res) => {
  const allowed = ['status'];
  const patch = {};
  allowed.forEach((key) => {
    if (req.body[key] !== undefined) patch[key] = req.body[key];
  });

  const updated = db.update('reports', req.params.id, patch);
  if (!updated) return res.status(404).json({ success: false, message: 'Report not found.' });

  const io = req.app.get('io');
  if (io) io.emit('report:update', updated);

  return res.json({ success: true, message: 'Report status updated.', report: updated });
});

module.exports = router;
