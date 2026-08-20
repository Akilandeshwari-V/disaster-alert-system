/**
 * db.js
 * ----------------------------------------------------------------------
 * A tiny, dependency-free JSON-file datastore.
 * Each "table" is a JSON file inside /data. This keeps the project easy
 * to install (no native SQLite/Mongo bindings) while still behaving like
 * a real persistence layer: atomic writes, auto-create on first run,
 * and a small collection-style API (find, findOne, insert, update, remove).
 * ----------------------------------------------------------------------
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');

function filePath(table) {
  return path.join(DATA_DIR, `${table}.json`);
}

function ensureFile(table) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const fp = filePath(table);
  if (!fs.existsSync(fp)) fs.writeFileSync(fp, '[]', 'utf-8');
  return fp;
}

function readTable(table) {
  const fp = ensureFile(table);
  try {
    const raw = fs.readFileSync(fp, 'utf-8');
    return raw.trim() ? JSON.parse(raw) : [];
  } catch (err) {
    console.error(`[db] Failed to read table "${table}":`, err.message);
    return [];
  }
}

function writeTable(table, records) {
  const fp = ensureFile(table);
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(records, null, 2), 'utf-8');
  fs.renameSync(tmp, fp); // atomic replace, avoids partial writes/corruption
}

const db = {
  all(table) {
    return readTable(table);
  },
  find(table, predicate) {
    return readTable(table).filter(predicate);
  },
  findOne(table, predicate) {
    return readTable(table).find(predicate) || null;
  },
  findById(table, id) {
    return readTable(table).find((r) => r.id === id) || null;
  },
  insert(table, record) {
    const records = readTable(table);
    records.push(record);
    writeTable(table, records);
    return record;
  },
  update(table, id, patch) {
    const records = readTable(table);
    const idx = records.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    records[idx] = { ...records[idx], ...patch, updatedAt: new Date().toISOString() };
    writeTable(table, records);
    return records[idx];
  },
  remove(table, id) {
    const records = readTable(table);
    const next = records.filter((r) => r.id !== id);
    const removed = next.length !== records.length;
    if (removed) writeTable(table, next);
    return removed;
  },
  replaceAll(table, records) {
    writeTable(table, records);
    return records;
  },
};

module.exports = db;
