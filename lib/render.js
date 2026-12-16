// Renders the public one-page site from the stored content.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MARK = (id, fg, cut) => `<svg aria-hidden="true" width="40" height="40" viewBox="0 0 48 48"><defs><clipPath id="${id}"><path d="M10 8H23V15H16V20.5H22V27.5H16V33H23V40H10Q4 40 4 34V14Q4 8 10 8Z"/></clipPath></defs><path d="M10 8H23V15H16V20.5H22V27.5H16V33H23V40H10Q4 40 4 34V14Q4 8 10 8Z" fill="${fg}"/><g clip-path="url(#${id})" stroke="${cut}" stroke-width="1.6"><path d="M2 37L12 27M2 42L14 30M5 44L16 33"/></g><path d="M26 8H44V15H33V20.5H41V27.5H33V40H26Z" fill="${fg}"/><rect x="36" y="33" width="7" height="7" rx="1.5" fill="#C6F432"/></svg>`;

const ICONS = [
  '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  '<path d="M12 3l2.6 5.6L20 9.5l-4 4 1 5.5-5-2.8-5 2.8 1-5.5-4-4 5.4-.9z"/>'
];

function splitName(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return esc(name);
  return esc(parts.slice(0, -1).join(' ')) + '<br>' + esc(parts[parts.length - 1]);
}

function render(c, { sent = false, error = '' } = {}) {
  const s = c.sections;
  const digits = c.phone.replace(/[^0-9]/g, '');
  const nav = [
    s.about && '<a href="#about">About</a>',
    s.services && '<a href="#services">Services</a>',
    s.experience && '<a href="#experience">Experience</a>',
    s.work && '<a href="#work">Work</a>'
  ].filter(Boolean).join('');
  let n = 0;
  const num = () => String(++n).padStart(2, '0');
  const marquee = c.marquee.map((w) => `<span>${esc(w)}</span><span>✦</span>`).join('');
  const brands = c.brands.filter((b) => b.show);
  const logoRow = (hidden) => brands.map((b) => `<div class="lgo"${hidden ? ' aria-hidden="true"' : ''}><img src="${esc(b.src)}" alt="${hidden ? '' : esc(b.name)}" loading="lazy" height="84"></div>`).join('');
  const contactLinks = [
    c.email && `<a class="btn btn-dark" href="mailto:${esc(c.email)}">${esc(c.email)}</a>`,
    c.linkedin && `<a class="btn btn-line" href="${esc(c.linkedin)}" rel="noopener" target="_blank">LinkedIn</a>`,
    digits && `<a class="btn btn-line" href="https://wa.me/${digits}" rel="noopener" target="_blank">WhatsApp</a>`,
    digits && `<a class="btn btn-line" href="tel:+${digits}">${esc(c.phone)}</a>`
  ].filter(Boolean).join('\n');

  const form = `
<div class="form-card">
  <div class="sent" id="sent"${sent ? '' : ' hidden'}>
    <div class="tick" aria-hidden="true">✓</div>
    <h3 id="sent-title" tabindex="-1">Thanks. Message received.</h3>
    <p>I'll get back to you within one working day.</p>
    <button type="button" class="btn btn-dark" id="again">Send another message</button>
  </div>
  <form id="contact-form" method="post" action="/api/contact" novalidate${sent ? ' hidden' : ''}>
    <div class="form-head"><h3>Send me a message</h3><span>* required</span></div>
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : '<p class="form-error" role="alert" hidden></p>'}
    <div class="grid2">
      <label>Your name *<input name="name" autocomplete="name" required maxlength="100"><span class="err" hidden>Please enter your name.</span></label>
      <label>Email *<input name="email" type="email" autocomplete="email" required maxlength="200"><span class="err" hidden>Please enter a valid email.</span></label>
      <label>Phone / WhatsApp<input name="phone" type="tel" autocomplete="tel" maxlength="30"></label>
      <label>Company<input name="company" autocomplete="organization" maxlength="120"></label>
    </div>
    <fieldset class="chips"><legend>I need help with</legend>
      ${c.formServices.map((sv, i) => `<label class="chip"><input type="radio" name="service" value="${esc(sv)}"${i === 0 ? ' checked' : ''}><span>${esc(sv)}</span></label>`).join('')}
    </fieldset>
    <label>Message *<textarea name="message" rows="4" required maxlength="4000" placeholder="A few lines about your goals, timeline and budget"></textarea><span class="err" hidden>Please add a short message.</span></label>
    <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
    <button type="submit" class="btn btn-dark btn-big">Send message →</button>
  </form>
</div>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.name)} — Marketing Manager &amp; Consultant</title>
<meta name="description" content="${esc(c.intro)}">
<meta property="og:title" content="${esc(c.name)}">
<meta property="og:description" content="${esc(c.intro)}">
<meta property="og:image" content="/img/portrait.jpg">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/site.css">
<script src="/js/site.js" defer></script>
</head>
<body>
<div class="page">
<nav class="nav up">
  <a href="#top" class="brand" aria-label="${esc(c.name)}, home">${MARK('navE', '#121316', '#F6F5F0')}<span>${esc(c.name)}</span></a>
  <div class="links">${nav}${s.contact ? '<a href="#contact" class="btn btn-lime">Let\'s talk</a>' : ''}</div>
</nav>

<header id="top" class="hero">
  <div class="hero-text">
    ${c.available ? '<div class="pill up d1"><span class="dot"></span>Open to consulting projects</div>' : ''}
    <h1 class="up d2">${splitName(c.name)}<span class="accent">.</span></h1>
    ${c.rotating.length ? `<div class="build up d3"><span class="muted">I build</span><span class="words" aria-live="off">${c.rotating.map((w, i) => `<span class="word${i === 0 ? ' on' : ''}"${i ? ' aria-hidden="true"' : ''}>${esc(w)}</span>`).join('')}</span></div>` : ''}
    <p class="intro up d4">${esc(c.intro)}</p>
    <div class="cta up d5">
      ${s.work ? '<a href="#work" class="btn btn-lime btn-big">See my work →</a>' : ''}
      ${s.contact ? '<a href="#contact" class="btn btn-line2 btn-big">Get in touch</a>' : ''}
    </div>
  </div>
  <div class="portrait up d2">
    <div class="offset" aria-hidden="true"></div>
    <img src="/img/portrait.jpg" alt="Portrait of ${esc(c.name)}" width="960" height="1200">
    <div class="ring" aria-hidden="true"><svg viewBox="0 0 200 200" width="180" height="180"><defs><path id="c" d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0"/></defs><text font-family="Space Grotesk" font-size="15" letter-spacing="5" fill="#121316"><textPath href="#c">MARKETING · MEDIA · GROWTH · STRATEGY · </textPath></text></svg></div>
    <div class="blob" aria-hidden="true"></div>
  </div>
</header>

${c.marquee.length ? `<div class="marquee" aria-hidden="true"><div class="marq-track">${marquee}${marquee}</div></div>` : ''}

${s.about ? `<section id="about" class="wrap about">
  <div><div class="eyebrow">${num()} — About</div><h2>${esc(c.aboutHeading)}</h2></div>
  <div class="about-text">
    ${c.aboutText1 ? `<p>${esc(c.aboutText1)}</p>` : ''}
    ${c.aboutText2 ? `<p>${esc(c.aboutText2)}</p>` : ''}
    <div class="stats">${c.stats.map((st) => `<div><span class="big">${esc(st.value)}</span><span>${esc(st.label)}</span></div>`).join('')}</div>
    <div class="line" aria-hidden="true"></div>
  </div>
</section>` : ''}

${s.services ? `<section id="services" class="wrap">
  <div class="eyebrow">${num()} — Services</div>
  <h2 class="h2">What I do</h2>
  <div class="services">${c.services.map((sv, i) => `<div class="card">
    <svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#4F6B00" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[i % ICONS.length]}</svg>
    <h3>${esc(sv.title)}</h3><p>${esc(sv.text)}</p></div>`).join('')}</div>
</section>` : ''}

${s.experience ? `<section id="experience" class="wrap">
  <div class="eyebrow">${num()} — Experience</div>
  <h2 class="h2">${esc(c.experienceHeading)}</h2>
  <ol class="jobs">${c.experience.map((e) => `<li class="card job">
    <span class="when">${esc(e.when)}</span><span class="node${e.current ? ' now' : ''}" aria-hidden="true"></span>
    <div class="job-main"><h3>${esc(e.role)}</h3><span>${esc(e.company)}</span></div></li>`).join('')}</ol>
  ${c.education.length ? `<div class="edu">${c.education.map((ed, i, a) => `<span${i === a.length - 1 ? ' class="edu-last"' : ''}>${esc(ed)}</span>`).join('')}</div>` : ''}
</section>` : ''}

${s.work && brands.length ? `<section id="work" class="wrap">
  <div class="work-head">
    <div><div class="eyebrow">${num()} — Selected work</div><h2 class="h2 flush">Brands I've worked with</h2></div>
    <p>${esc(c.brandsIntro)}</p>
  </div>
  <div class="slider"><div class="track">${logoRow(false)}${logoRow(true)}</div></div>
</section>` : ''}

${s.contact ? `<section id="contact" class="wrap contact-wrap">
  <div class="contact">
    <div class="circle" aria-hidden="true"></div>
    <div class="eyebrow dark">${num()} — Contact</div>
    <h2 class="contact-h">${esc(c.contactHeading)}</h2>
    <div class="contact-row">
      <div class="contact-side">
        <p>${esc(c.contactText)}</p>
        <div class="contact-links">${contactLinks}</div>
      </div>
      ${s.form ? form : ''}
    </div>
  </div>
</section>` : ''}

<footer class="wrap foot">
  <span class="foot-brand">${MARK('footE', '#121316', '#F6F5F0')}© ${new Date().getFullYear()} ${esc(c.name)} · Cairo, Egypt</span>
  <a href="#top">Back to top ↑</a>
</footer>
</div>
</body>
</html>`;
}

module.exports = { render, esc };
