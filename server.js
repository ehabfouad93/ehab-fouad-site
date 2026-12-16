const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const { open } = require('./lib/db');
const { render } = require('./lib/render');
const { str } = require('./lib/content');

const PROD = process.env.NODE_ENV !== 'development';
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UPLOADS = path.join(DATA_DIR, 'uploads');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_DAYS = 7;

if (ADMIN_PASSWORD.length < 10 && PROD) {
  console.error('Set ADMIN_PASSWORD to at least 10 characters before starting the site.');
  process.exit(1);
}

fs.mkdirSync(UPLOADS, { recursive: true });
const db = open(DATA_DIR);

// The admin password is kept only as a salted scrypt hash in memory.
const PW_SALT = crypto.randomBytes(16);
const PW_HASH = crypto.scryptSync(ADMIN_PASSWORD, PW_SALT, 64);
const passwordOk = (pw) => typeof pw === 'string' && pw.length <= 200 && crypto.timingSafeEqual(crypto.scryptSync(pw, PW_SALT, 64), PW_HASH);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Small in-memory rate limiter: max hits per window, per key.
function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, windowMs).unref();
  return (key) => {
    const now = Date.now();
    let h = hits.get(key);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    h.n += 1;
    return h.n <= max;
  };
}
const contactLimit = limiter(5, 10 * 60 * 1000);
const loginLimit = limiter(8, 15 * 60 * 1000);

// Optional email alert for each new message (needs SMTP_* settings).
let mailer = null;
if (process.env.SMTP_HOST) {
  const nodemailer = require('nodemailer');
  mailer = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
  });
}
async function notify(m) {
  const to = db.getContent().notifyEmail || process.env.NOTIFY_TO;
  if (!mailer || !to) return;
  const oneLine = (s) => String(s).replace(/[\r\n]+/g, ' ');
  try {
    await mailer.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      replyTo: m.email,
      subject: oneLine(`New enquiry from ${m.name} — ${m.service || 'website'}`),
      text: `Name: ${m.name}\nEmail: ${m.email}\nPhone: ${m.phone || '-'}\nCompany: ${m.company || '-'}\nService: ${m.service || '-'}\n\n${m.message}\n\nOpen the inbox: ${process.env.SITE_URL || ''}/admin`
    });
  } catch (err) {
    console.error('Email alert failed:', err.message);
  }
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  });
  if (PROD) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: PROD ? '1d' : 0, index: false }));
app.use('/uploads', express.static(UPLOADS, { maxAge: '7d', fallthrough: false }));

app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /admin\nDisallow: /api/\n'));
app.get('/healthz', (req, res) => res.send('ok'));

app.get('/', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.send(render(db.getContent(), { sent: req.query.sent === '1' }));
});

// ---------- Public contact form ----------
const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
app.post('/api/contact', express.json({ limit: '20kb' }), express.urlencoded({ extended: false, limit: '20kb' }), (req, res) => {
  const wantsJson = req.is('application/json');
  const fail = (code, msg) => (wantsJson ? res.status(code).json({ error: msg }) : res.status(code).send(render(db.getContent(), { error: msg })));
  const b = req.body || {};
  if (str(b.website, 200)) return wantsJson ? res.json({ ok: true }) : res.redirect(303, '/?sent=1#contact'); // bot trap
  if (!contactLimit(req.ip)) return fail(429, 'Too many messages from your connection. Please try again later or email me directly.');
  const content = db.getContent();
  const m = {
    name: str(b.name, 100),
    email: str(b.email, 200),
    phone: str(b.phone, 30).replace(/[^0-9+ ()-]/g, ''),
    company: str(b.company, 120),
    service: content.formServices.includes(b.service) ? b.service : '',
    message: str(b.message, 4000)
  };
  if (!m.name || !EMAIL_RE.test(m.email) || !m.message) return fail(400, 'Please fill in your name, a valid email and a message.');
  db.addMessage(m);
  notify(m);
  return wantsJson ? res.json({ ok: true }) : res.redirect(303, '/?sent=1#contact');
});

// ---------- Admin ----------
function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}
function sessionCookie(token, maxAge) {
  return `sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${PROD ? '; Secure' : ''}`;
}
function isAdmin(req) {
  const t = readCookie(req, 'sid');
  if (!t || t.length > 100) return false;
  const s = db.getSession(sha(t));
  return !!s && s.expires_at > Date.now();
}
// Mutating admin calls must be JSON from this same site.
function sameOrigin(req) {
  const origin = req.get('origin');
  if (!origin) return req.get('sec-fetch-site') ? req.get('sec-fetch-site') === 'same-origin' : true;
  try { return new URL(origin).host === req.get('host'); } catch { return false; }
}
function requireAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (!isAdmin(req)) return res.status(401).json({ error: 'Please sign in.' });
  if (req.method !== 'GET') {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Blocked request.' });
    if (req.method !== 'DELETE' && !req.is('application/json')) return res.status(415).json({ error: 'JSON only.' });
  }
  next();
}

app.get('/admin', (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

app.post('/api/admin/login', express.json({ limit: '2kb' }), (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Blocked request.' });
  if (!loginLimit(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (!passwordOk(req.body && req.body.password)) return res.status(401).json({ error: 'Wrong password.' });
  db.purgeSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  db.addSession(sha(token), Date.now() + SESSION_DAYS * 86400000);
  res.set('Set-Cookie', sessionCookie(token, SESSION_DAYS * 86400));
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  const t = readCookie(req, 'sid');
  if (t) db.deleteSession(sha(t));
  res.set('Set-Cookie', sessionCookie('', 0));
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ signedIn: isAdmin(req), email: !!mailer }); });

app.use('/api/admin', requireAdmin);

app.get('/api/admin/messages', (req, res) => res.json(db.listMessages()));

app.get('/api/admin/messages.csv', (req, res) => {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formulas
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const cols = ['id', 'created_at', 'status', 'name', 'email', 'phone', 'company', 'service', 'message', 'note'];
  const rows = [cols.join(',')].concat(db.listMessages().map((m) => cols.map((c) => cell(m[c])).join(',')));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="messages.csv"' });
  res.send('\uFEFF' + rows.join('\r\n'));
});

app.patch('/api/admin/messages/:id', express.json({ limit: '10kb' }), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || !db.getMessage(id)) return res.status(404).json({ error: 'Not found.' });
  const { status, note } = req.body || {};
  if (status !== undefined) {
    if (!['new', 'replied', 'archived'].includes(status)) return res.status(400).json({ error: 'Bad status.' });
    db.setStatus(id, status);
  }
  if (note !== undefined) db.setNote(id, str(note, 2000));
  res.json(db.getMessage(id));
});

app.delete('/api/admin/messages/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || !db.deleteMessage(id)) return res.status(404).json({ error: 'Not found.' });
  res.json({ ok: true });
});

app.get('/api/admin/content', (req, res) => res.json(db.getContent()));
app.put('/api/admin/content', express.json({ limit: '200kb' }), (req, res) => {
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Bad content.' });
  res.json(db.saveContent(req.body));
});

// Logo upload: PNG, JPEG or WebP sent as a data URL, max 2 MB.
app.post('/api/admin/upload', express.json({ limit: '3mb' }), (req, res) => {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec((req.body && req.body.dataUrl) || '');
  if (!m) return res.status(400).json({ error: 'Use a PNG, JPG or WebP image.' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 2 * 1024 * 1024) return res.status(413).json({ error: 'Image is larger than 2 MB.' });
  const sig = buf.subarray(0, 12);
  const real = sig.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'png'
    : sig[0] === 0xff && sig[1] === 0xd8 && sig[2] === 0xff ? 'jpg'
    : sig.subarray(0, 4).toString() === 'RIFF' && sig.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;
  if (!real) return res.status(400).json({ error: 'That file is not a valid image.' });
  const name = crypto.randomBytes(12).toString('hex') + '.' + real;
  fs.writeFileSync(path.join(UPLOADS, name), buf);
  res.json({ src: '/uploads/' + name });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((req, res) => res.status(404).type('text/plain').send('Not found'));
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request.' });
  if (err.status === 404) return res.status(404).type('text/plain').send('Not found');
  console.error(err);
  res.status(500).json({ error: 'Server error.' });
});

if (require.main === module) {
  const HOST = process.env.HOST || "0.0.0.0";
  app.listen(PORT, HOST, () => console.log(`Site running on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}  (admin: /admin)`));
}
module.exports = { app, db };
