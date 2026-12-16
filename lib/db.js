const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const defaults = require('./defaults');
const { cleanContent } = require('./content');

function open(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'site.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      service TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','replied','archived')),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
    );
    CREATE INDEX IF NOT EXISTS messages_created ON messages(created_at);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
  `);

  const getSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
  const putSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');

  if (!getSetting.get('content')) putSetting.run('content', JSON.stringify(defaults));

  const q = {
    insertMsg: db.prepare('INSERT INTO messages (name, email, phone, company, service, message) VALUES (?, ?, ?, ?, ?, ?)'),
    listMsgs: db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 1000'),
    getMsg: db.prepare('SELECT * FROM messages WHERE id = ?'),
    setStatus: db.prepare('UPDATE messages SET status = ? WHERE id = ?'),
    setNote: db.prepare('UPDATE messages SET note = ? WHERE id = ?'),
    delMsg: db.prepare('DELETE FROM messages WHERE id = ?'),
    addSession: db.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)'),
    getSession: db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?')
  };

  let cache = null;
  return {
    getContent() {
      if (!cache) {
        let stored = {};
        try { stored = JSON.parse(getSetting.get('content').value); } catch { stored = {}; }
        cache = cleanContent({ ...defaults, ...stored });
      }
      return cache;
    },
    saveContent(next) {
      const clean = cleanContent(next);
      putSetting.run('content', JSON.stringify(clean));
      cache = clean;
      return clean;
    },
    addMessage(m) {
      const r = q.insertMsg.run(m.name, m.email, m.phone, m.company, m.service, m.message);
      return Number(r.lastInsertRowid);
    },
    listMessages: () => q.listMsgs.all(),
    getMessage: (id) => q.getMsg.get(id),
    setStatus: (id, s) => q.setStatus.run(s, id).changes,
    setNote: (id, n) => q.setNote.run(n, id).changes,
    deleteMessage: (id) => q.delMsg.run(id).changes,
    addSession: (h, exp) => q.addSession.run(h, exp),
    getSession: (h) => q.getSession.get(h),
    deleteSession: (h) => q.delSession.run(h),
    purgeSessions: () => q.purgeSessions.run(Date.now()),
    close: () => db.close()
  };
}

module.exports = { open };
