// Validates content coming from the admin panel before it is stored.
// Everything is plain text; the page template escapes it on output.
const defaults = require('./defaults');

const str = (v, max, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

function httpsUrl(v, fallback) {
  const s = str(v, 300);
  if (!s) return '';
  try {
    const u = new URL(s.startsWith('http') ? s : 'https://' + s);
    return u.protocol === 'https:' ? u.href : fallback;
  } catch { return fallback; }
}

function email(v, fallback) {
  const s = str(v, 200);
  if (!s) return '';
  return /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(s) ? s : fallback;
}

function brandSrc(v) {
  const s = str(v, 200);
  return /^\/(brands|uploads)\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/.test(s) ? s : null;
}

function cleanContent(c) {
  const d = defaults;
  const sec = c.sections || {};
  return {
    available: bool(c.available, d.available),
    name: str(c.name, 60, d.name) || d.name,
    rotating: list(c.rotating, 6).map((w) => str(w, 60)).filter(Boolean).concat().slice(0, 6),
    intro: str(c.intro, 600),
    marquee: list(c.marquee, 16).map((w) => str(w, 40)).filter(Boolean),
    aboutHeading: str(c.aboutHeading, 160),
    aboutText1: str(c.aboutText1, 800),
    aboutText2: str(c.aboutText2, 800),
    stats: list(c.stats, 3).map((s) => ({ value: str(s && s.value, 12), label: str(s && s.label, 60) })),
    services: list(c.services, 8).map((s) => ({ title: str(s && s.title, 60), text: str(s && s.text, 240) })).filter((s) => s.title),
    experienceHeading: str(c.experienceHeading, 120),
    experience: list(c.experience, 30)
      .map((e) => ({ when: str(e && e.when, 30), role: str(e && e.role, 80), company: str(e && e.company, 80), current: bool(e && e.current, false) }))
      .filter((e) => e.role),
    education: list(c.education, 8).map((s) => str(s, 100)).filter(Boolean),
    brandsIntro: str(c.brandsIntro, 240),
    brands: list(c.brands, 40)
      .map((b) => ({ id: str(b && b.id, 40).replace(/[^A-Za-z0-9_-]/g, ''), name: str(b && b.name, 80), src: brandSrc(b && b.src), show: bool(b && b.show, true) }))
      .filter((b) => b.id && b.name && b.src),
    contactHeading: str(c.contactHeading, 120),
    contactText: str(c.contactText, 400),
    formServices: list(c.formServices, 10).map((s) => str(s, 40)).filter(Boolean),
    email: email(c.email, d.email),
    phone: str(c.phone, 30).replace(/[^0-9+ ()-]/g, ''),
    linkedin: httpsUrl(c.linkedin, d.linkedin),
    notifyEmail: email(c.notifyEmail, d.notifyEmail),
    sections: {
      about: bool(sec.about, true), services: bool(sec.services, true), experience: bool(sec.experience, true),
      work: bool(sec.work, true), contact: bool(sec.contact, true), form: bool(sec.form, true)
    }
  };
}

module.exports = { cleanContent, str };
