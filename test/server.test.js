const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ehab-site-'));
process.env.DATA_DIR = dir;
process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.NODE_ENV = 'development';
const { app, db } = require('../server');

let server, base, cookie = '';
before(async () => { server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = 'http://127.0.0.1:' + server.address().port; });
after(() => { server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const req = (p, o = {}) => fetch(base + p, { ...o, headers: { ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(o.headers || {}) }, body: o.body ? JSON.stringify(o.body) : undefined, redirect: 'manual' });

test('home page renders content and escapes it', async () => {
  const r = await req('/');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Ehab<br>Fouad/);
  assert.match(html, /Brands I've worked with/);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
});

test('contact form validates and stores', async () => {
  let r = await req('/api/contact', { method: 'POST', body: { name: '', email: 'x', message: '' } });
  assert.equal(r.status, 400);
  r = await req('/api/contact', { method: 'POST', body: { name: 'Test <b>User</b>', email: 'test@example.com', message: 'Hello', service: 'Training', phone: '+20 100' } });
  assert.equal(r.status, 200);
  r = await req('/api/contact', { method: 'POST', body: { name: 'Bot', email: 'bot@example.com', message: 'spam', website: 'http://spam' } });
  assert.equal(r.status, 200);
  assert.equal(db.listMessages().length, 1);
});

test('form works without JavaScript', async () => {
  const r = await fetch(base + '/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'name=Plain&email=plain%40example.com&message=Hi', redirect: 'manual' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/?sent=1#contact');
});

test('admin API needs sign-in', async () => {
  assert.equal((await req('/api/admin/messages')).status, 401);
  assert.equal((await req('/api/admin/content', { method: 'PUT', body: {} })).status, 401);
  assert.equal((await req('/api/admin/login', { method: 'POST', body: { password: 'wrong' } })).status, 401);
});

test('admin can sign in, manage messages and edit content', async () => {
  const r = await req('/api/admin/login', { method: 'POST', body: { password: 'test-password-123' } });
  assert.equal(r.status, 200);
  cookie = r.headers.get('set-cookie').split(';')[0];
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);

  const msgs = await (await req('/api/admin/messages')).json();
  assert.equal(msgs.length, 2);
  const id = msgs.find((m) => m.email === 'test@example.com').id;
  let m = await (await req('/api/admin/messages/' + id, { method: 'PATCH', body: { status: 'replied', note: 'called' } })).json();
  assert.equal(m.status, 'replied');
  assert.equal((await req('/api/admin/messages/' + id, { method: 'PATCH', body: { status: 'bogus' } })).status, 400);

  const csv = await (await req('/api/admin/messages.csv')).text();
  assert.match(csv, /Test <b>User<\/b>/);

  const content = await (await req('/api/admin/content')).json();
  content.name = 'Ehab <script>x</script> Fouad';
  content.linkedin = 'javascript:alert(1)';
  content.brands.push({ id: 'evil', name: 'Evil', src: 'https://evil.example/x.png', show: true });
  content.sections.services = false;
  const saved = await (await req('/api/admin/content', { method: 'PUT', body: content })).json();
  assert.equal(saved.linkedin, 'https://www.linkedin.com/in/ehab-fouad');
  assert.ok(!saved.brands.some((b) => b.id === 'evil'));

  const html = await (await req('/')).text();
  assert.ok(!html.includes('<script>x</script>'));
  assert.match(html, /&lt;script&gt;/);
  assert.ok(!html.includes('id="services"'));

  // cross-site write is refused
  assert.equal((await req('/api/admin/messages/' + id, { method: 'PATCH', body: { status: 'new' }, headers: { Origin: 'https://evil.example' } })).status, 403);

  assert.equal((await req('/api/admin/messages/' + id, { method: 'DELETE' })).status, 200);
  await req('/api/admin/logout', { method: 'POST' });
  assert.equal((await req('/api/admin/messages')).status, 401);
});

test('upload accepts only real images', async () => {
  const r = await req('/api/admin/login', { method: 'POST', body: { password: 'test-password-123' } });
  cookie = r.headers.get('set-cookie').split(';')[0];
  const bad = await req('/api/admin/upload', { method: 'POST', body: { dataUrl: 'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64') } });
  assert.equal(bad.status, 400);
  const png = fs.readFileSync(path.join(__dirname, '..', 'public', 'brands', 'amer.png'));
  const ok = await (await req('/api/admin/upload', { method: 'POST', body: { dataUrl: 'data:image/png;base64,' + png.toString('base64') } })).json();
  assert.match(ok.src, /^\/uploads\/[a-f0-9]+\.png$/);
  assert.equal((await req(ok.src)).status, 200);
});
