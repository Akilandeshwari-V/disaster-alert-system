/**
 * seed.js — populates the datastore with a default admin account and a
 * few sample alerts so the app is demo-ready immediately after install.
 * Run with: npm run seed
 */
const bcrypt = require('bcryptjs');
const { v4: uuid } = require('uuid');
const db = require('./db');

function seed() {
  const users = db.all('users');
  if (!users.find((u) => u.role === 'admin')) {
    const passwordHash = bcrypt.hashSync('Admin@123', 10);
    db.insert('users', {
      id: uuid(),
      name: 'System Administrator',
      email: 'admin@disaster-alert.local',
      password: passwordHash,
      role: 'admin',
      createdAt: new Date().toISOString(),
    });
    console.log('✔ Default admin created -> admin@disaster-alert.local / Admin@123');
  } else {
    console.log('• Admin account already exists, skipping.');
  }

  const alerts = db.all('alerts');
  if (alerts.length) {
    db.replaceAll('alerts', []);
    console.log('• Removed old demo alerts; live alerts now come from GDACS.');
  } else {
    console.log('• No demo alerts seeded; live disaster data comes from GDACS.');
  }

  if (db.all('reports').length === 0) {
    db.replaceAll('reports', []);
  }
}

seed();
module.exports = seed;
