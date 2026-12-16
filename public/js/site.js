(() => {
  // Rotating words in the hero
  const words = Array.from(document.querySelectorAll('.words .word'));
  if (words.length > 1) {
    let i = 0;
    setInterval(() => {
      words[i].classList.remove('on'); words[i].setAttribute('aria-hidden', 'true');
      i = (i + 1) % words.length;
      words[i].classList.add('on'); words[i].removeAttribute('aria-hidden');
    }, 2200);
  }

  // Reveal sections on scroll
  if ('IntersectionObserver' in window) {
    const els = document.querySelectorAll('.wrap > *:not(.contact), .contact');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    els.forEach((el) => { el.classList.add('reveal'); io.observe(el); });
  }

  // Contact form
  const form = document.getElementById('contact-form');
  if (!form) return;
  const F = form.elements;
  const sent = document.getElementById('sent');
  const topError = form.querySelector('.form-error');
  const btn = form.querySelector('button[type=submit]');
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

  function check(field, ok) {
    const err = field.parentElement.querySelector('.err');
    field.setAttribute('aria-invalid', ok ? 'false' : 'true');
    if (err) err.hidden = ok;
    return ok;
  }
  function validate() {
    const a = check(F.name, F.name.value.trim().length > 0);
    const b = check(F.email, emailOk(F.email.value));
    const c = check(F.message, F.message.value.trim().length > 0);
    return a && b && c;
  }
  ['name', 'email', 'message'].forEach((n) => F[n].addEventListener('input', () => { if (F[n].getAttribute('aria-invalid') === 'true') validate(); }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    topError.hidden = true;
    if (!validate()) { form.querySelector('[aria-invalid="true"]').focus(); return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const data = Object.fromEntries(new FormData(form).entries());
      const res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Something went wrong. Please try again or email me directly.');
      const first = F.name.value.trim().split(/\s+/)[0];
      sent.querySelector('h3').textContent = 'Thanks, ' + first + '. Message received.';
      form.reset(); form.hidden = true; sent.hidden = false;
      sent.querySelector('h3').focus();
    } catch (err) {
      topError.textContent = err.message; topError.hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = 'Send message →';
    }
  });
  document.getElementById('again').addEventListener('click', () => { sent.hidden = true; form.hidden = false; F.name.focus(); });
})();
