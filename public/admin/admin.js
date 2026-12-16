(() => {
  'use strict';
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');

  // Build elements safely: every string becomes a text node.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }
  async function api(path, opts = {}) {
    const res = await fetch(path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin'
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/api/admin/login') { state.signedIn = false; render(); throw new Error('Signed out'); }
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }
  const MARK = '<svg aria-hidden="true" width="36" height="36" viewBox="0 0 48 48"><defs><clipPath id="admE"><path d="M10 8H23V15H16V20.5H22V27.5H16V33H23V40H10Q4 40 4 34V14Q4 8 10 8Z"/></clipPath></defs><path d="M10 8H23V15H16V20.5H22V27.5H16V33H23V40H10Q4 40 4 34V14Q4 8 10 8Z" fill="#F6F5F0"/><g clip-path="url(#admE)" stroke="#121316" stroke-width="1.6"><path d="M2 37L12 27M2 42L14 30M5 44L16 33"/></g><path d="M26 8H44V15H33V20.5H41V27.5H33V40H26Z" fill="#F6F5F0"/><rect x="36" y="33" width="7" height="7" rx="1.5" fill="#C6F432"/></svg>';
  const mark = () => { const s = document.createElement('span'); s.innerHTML = MARK; return s.firstChild; }; // static markup only

  const state = { signedIn: false, email: false, tab: 'inbox', msgs: [], filter: 'inbox', q: '', selId: null, content: null, draft: null, dirty: false };

  const fmtDate = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const initials = (n) => n.trim().split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase();
  const digits = (p) => String(p || '').replace(/[^0-9]/g, '');

  // ---------- Sign in ----------
  function loginView() {
    const err = h('p', { class: 'err', role: 'alert', hidden: true });
    const pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
    const btn = h('button', { class: 'btn btn-dark', type: 'submit' }, 'Sign in');
    const form = h('form', {
      class: 'fade',
      onsubmit: async (e) => {
        e.preventDefault(); err.hidden = true; btn.disabled = true;
        try { await api('/api/admin/login', { method: 'POST', body: { password: pw.value } }); await boot(); }
        catch (ex) { err.textContent = ex.message; err.hidden = false; pw.select(); }
        finally { btn.disabled = false; }
      }
    },
      h('h1', {}, 'Site admin'),
      h('p', {}, 'Sign in to read messages and edit your website.'),
      h('label', { class: 'f', for: 'pw' }, 'Password', pw),
      err, btn,
      h('a', { href: '/' }, '← Back to the site'));
    setTimeout(() => pw.focus());
    return h('main', { class: 'login' }, form);
  }

  // ---------- Shell ----------
  function shell(content) {
    const nNew = state.msgs.filter((m) => m.status === 'new').length;
    const tabs = [['inbox', 'Inbox', nNew || ''], ['content', 'Content', ''], ['brands', 'Brands', state.content ? state.content.brands.filter((b) => b.show).length : '']];
    return h('div', { class: 'shell' },
      h('aside', { class: 'side' },
        h('div', { class: 'who' }, mark(), h('div', {}, h('b', {}, 'Ehab Fouad'), h('small', {}, 'Site admin'))),
        h('nav', { 'aria-label': 'Admin sections' }, tabs.map(([id, label, badge]) =>
          h('button', { class: 'tab', type: 'button', 'aria-current': state.tab === id ? 'page' : false, onclick: () => go(id) }, h('span', {}, label), badge !== '' ? h('span', { class: 'badge' }, badge) : null))),
        h('div', { class: 'bottom' },
          h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'View live site →'),
          h('button', { type: 'button', onclick: logout }, 'Sign out'))),
      h('main', { class: 'main' }, content));
  }
  function go(tab) {
    if (state.dirty && tab !== state.tab && !confirm('You have unsaved changes. Leave without saving?')) return;
    if (tab !== state.tab) { state.dirty = false; state.draft = state.content ? structuredClone(state.content) : null; }
    state.tab = tab; render();
  }
  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    state.signedIn = false; render();
  }

  // ---------- Inbox ----------
  function shownMsgs() {
    const q = state.q.trim().toLowerCase();
    return state.msgs
      .filter((m) => (state.filter === 'inbox' ? m.status !== 'archived' : m.status === state.filter))
      .filter((m) => !q || [m.name, m.email, m.company, m.service, m.message].join(' ').toLowerCase().includes(q));
  }
  async function setStatus(m, status, msg) {
    try { Object.assign(m, await api('/api/admin/messages/' + m.id, { method: 'PATCH', body: { status } })); toast(msg); render(); }
    catch (e) { toast(e.message); }
  }
  function inboxView() {
    const all = state.msgs;
    const count = (s) => all.filter((m) => m.status === s).length;
    const rows = shownMsgs();
    if (!rows.some((m) => m.id === state.selId)) state.selId = rows.length ? rows[0].id : null;
    const sel = all.find((m) => m.id === state.selId);

    const filters = [['inbox', 'Inbox', all.length - count('archived')], ['new', 'New', count('new')], ['replied', 'Replied', count('replied')], ['archived', 'Archived', count('archived')]];
    const search = h('input', { type: 'search', placeholder: 'Search messages', 'aria-label': 'Search messages', value: state.q,
      oninput: (e) => { state.q = e.target.value; const pos = e.target.selectionStart; render(); const s = app.querySelector('input[type=search]'); s.focus(); s.setSelectionRange(pos, pos); } });

    const table = rows.length ? h('table', { class: 't' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', style: 'width:40%' }, 'From'), h('th', { scope: 'col', style: 'width:24%' }, 'Service'),
        h('th', { scope: 'col', style: 'width:18%' }, 'Received'), h('th', { scope: 'col', style: 'width:18%' }, 'Status'))),
      h('tbody', {}, rows.map((m) => h('tr', {
        class: m.status === 'new' ? 'unread' : '', 'aria-selected': m.id === state.selId ? 'true' : 'false', tabindex: '0',
        onclick: () => { state.selId = m.id; render(); },
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.selId = m.id; render(); } }
      },
        h('td', {}, h('div', { class: 'from' }, h('span', { class: 'av', 'aria-hidden': 'true' }, initials(m.name)), h('span', { style: 'min-width:0' }, h('span', { class: 'nm' }, m.name), h('span', { class: 'em' }, m.email)))),
        h('td', {}, m.service || '—'),
        h('td', { style: 'color:#6B6D66;white-space:nowrap' }, fmtDate(m.created_at)),
        h('td', {}, h('span', { class: 'chip ' + m.status }, m.status[0].toUpperCase() + m.status.slice(1)))))))
      : h('div', { class: 'empty' }, all.length ? 'No messages match.' : 'No messages yet. New contact-form messages will appear here.');

    let detail;
    if (sel) {
      const note = h('textarea', { rows: '2', placeholder: 'Private note (only you see this)', value: sel.note || '',
        onchange: async (e) => { try { Object.assign(sel, await api('/api/admin/messages/' + sel.id, { method: 'PATCH', body: { note: e.target.value } })); toast('Note saved'); } catch (ex) { toast(ex.message); } } });
      const subject = encodeURIComponent('Re: your ' + (sel.service ? sel.service.toLowerCase() + ' ' : '') + 'enquiry');
      const greet = encodeURIComponent('Hi ' + sel.name.split(' ')[0] + ',\n\nThanks for reaching out.\n\n');
      detail = h('aside', { class: 'detail fade', 'aria-label': 'Message from ' + sel.name },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start' },
          h('div', { style: 'min-width:0' }, h('h2', {}, sel.name), h('div', { class: 'sub' }, [sel.company, fmtDate(sel.created_at)].filter(Boolean).join(' · '))),
          sel.service ? h('span', { class: 'chip', style: 'background:#C6F432' }, sel.service) : null),
        h('dl', {}, h('dt', {}, 'Email'), h('dd', {}, h('a', { href: 'mailto:' + sel.email }, sel.email)), h('dt', {}, 'Phone'), h('dd', {}, sel.phone || '—')),
        h('p', { class: 'msg' }, sel.message),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn-dark', href: 'mailto:' + encodeURIComponent(sel.email) + '?subject=' + subject + '&body=' + greet, onclick: () => { if (sel.status === 'new') setStatus(sel, 'replied', 'Marked as replied'); } }, 'Reply by email'),
          digits(sel.phone) ? h('a', { class: 'btn btn-ghost', href: 'https://wa.me/' + digits(sel.phone), target: '_blank', rel: 'noopener' }, 'WhatsApp') : null),
        note,
        h('div', { class: 'row sep' },
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => setStatus(sel, sel.status === 'replied' ? 'new' : 'replied', sel.status === 'replied' ? 'Marked as new' : 'Marked as replied') }, sel.status === 'replied' ? 'Mark as new' : 'Mark as replied'),
          h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => setStatus(sel, sel.status === 'archived' ? 'new' : 'archived', sel.status === 'archived' ? 'Moved to inbox' : 'Archived') }, sel.status === 'archived' ? 'Move to inbox' : 'Archive'),
          h('button', { class: 'btn btn-danger btn-sm push', type: 'button', onclick: async () => {
            if (!confirm('Delete this message for good?')) return;
            try { await api('/api/admin/messages/' + sel.id, { method: 'DELETE' }); state.msgs = state.msgs.filter((m) => m.id !== sel.id); toast('Message deleted'); render(); } catch (e) { toast(e.message); }
          } }, 'Delete')));
    }

    return h('section', { class: 'fade', style: 'display:flex;flex-direction:column;gap:24px' },
      h('header', { class: 'head' },
        h('div', {}, h('div', { class: 'eyebrow' }, 'Contact form'), h('h1', {}, 'Inbox')),
        h('div', { class: 'stats' },
          h('div', { class: 'stat hot' }, h('span', {}, 'New'), h('b', {}, count('new'))),
          h('div', { class: 'stat' }, h('span', {}, 'Replied'), h('b', {}, count('replied'))),
          h('div', { class: 'stat' }, h('span', {}, 'Total'), h('b', {}, all.length)))),
      h('div', { class: 'bar' },
        h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter' }, filters.map(([id, label, n]) =>
          h('button', { type: 'button', 'aria-pressed': state.filter === id ? 'true' : 'false', onclick: () => { state.filter = id; render(); } }, label + ' · ' + n))),
        h('div', { class: 'bar-right' }, search, h('a', { class: 'btn btn-ghost btn-sm', href: '/api/admin/messages.csv' }, 'Export CSV'))),
      h('div', { class: 'split' }, h('div', { class: 'tbl-box' }, table), detail || null),
      state.email ? null : h('p', { class: 'note' }, 'Email alerts are off. Add SMTP settings on your host to get an email for every new message.'));
  }

  // ---------- Content ----------
  const field = (label, obj, key, opts = {}) => {
    const input = h(opts.rows ? 'textarea' : 'input', {
      type: opts.rows ? null : (opts.type || 'text'), rows: opts.rows || null, value: obj[key] ?? '', maxlength: opts.max || null,
      oninput: (e) => { obj[key] = e.target.value; markDirty(); }
    });
    return h('label', { class: 'f' }, label, opts.hint ? h('span', { class: 'hint' }, opts.hint) : null, input);
  };
  const linesField = (label, obj, key, hint) => h('label', { class: 'f' }, label, h('span', { class: 'hint' }, hint || 'One per line'),
    h('textarea', { rows: String(Math.max(3, obj[key].length + 1)), value: obj[key].join('\n'), oninput: (e) => { obj[key] = e.target.value.split('\n'); markDirty(); } }));
  const sw = (label, get, set) => h('div', { class: 'toggle-row' }, h('span', {}, label),
    h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': label, 'aria-checked': get() ? 'true' : 'false',
      onclick: (e) => { set(!get()); e.currentTarget.setAttribute('aria-checked', get() ? 'true' : 'false'); markDirty(); } }));
  function markDirty() {
    if (!state.dirty) { state.dirty = true; const n = app.querySelector('.savebar .note'); if (n) n.textContent = 'Unsaved changes'; }
  }
  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }
  function moveIn(arr, i, d) { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; markDirty(); rerender(); }
  const tools = (arr, i) => h('div', { class: 'tools' },
    h('button', { type: 'button', class: 'icon', 'aria-label': 'Move up', onclick: () => moveIn(arr, i, -1) }, '↑'),
    h('button', { type: 'button', class: 'icon', 'aria-label': 'Move down', onclick: () => moveIn(arr, i, 1) }, '↓'),
    h('button', { type: 'button', class: 'icon del', 'aria-label': 'Remove', onclick: () => { arr.splice(i, 1); markDirty(); rerender(); } }, '×'));

  async function save() {
    try {
      const d = state.draft;
      ['rotating', 'marquee', 'education', 'formServices'].forEach((k) => { d[k] = d[k].map((s) => s.trim()).filter(Boolean); });
      state.content = await api('/api/admin/content', { method: 'PUT', body: d });
      state.draft = structuredClone(state.content); state.dirty = false;
      toast('Saved. Your site is updated.'); rerender();
    } catch (e) { toast(e.message); }
  }
  const saveBar = () => h('div', { class: 'savebar' }, h('span', { class: 'note', style: 'color:#B9BBB3' }, state.dirty ? 'Unsaved changes' : 'All changes saved'),
    h('button', { type: 'button', class: 'btn btn-lime', onclick: save }, 'Save changes'));

  function contentView() {
    const d = state.draft;
    return h('section', { class: 'fade', style: 'display:flex;flex-direction:column;gap:24px' },
      h('header', { class: 'head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Website'), h('h1', {}, 'Edit content')),
        h('a', { class: 'btn btn-ghost', href: '/', target: '_blank', rel: 'noopener' }, 'Open site ↗')),
      h('div', { class: 'cols' },
        h('div', { class: 'col' },
          h('div', { class: 'panel' }, h('h2', {}, 'Hero'),
            sw('Show “Open to consulting projects”', () => d.available, (v) => { d.available = v; }),
            field('Name', d, 'name', { max: 60 }),
            linesField('Rotating words after “I build …”', d, 'rotating', 'One per line, up to 6'),
            field('Intro paragraph', d, 'intro', { rows: 3, max: 600 })),
          h('div', { class: 'panel' }, h('h2', {}, 'About'),
            field('Heading', d, 'aboutHeading', { max: 160 }),
            field('Paragraph 1', d, 'aboutText1', { rows: 3, max: 800 }),
            field('Paragraph 2', d, 'aboutText2', { rows: 3, max: 800 }),
            h('div', { class: 'grid3' }, d.stats.map((st, i) => h('div', { style: 'display:grid;gap:6px' }, field('Number ' + (i + 1), st, 'value', { max: 12 }), field('Label', st, 'label', { max: 60 }))))),
          h('div', { class: 'panel' }, h('h2', {}, 'Services'),
            d.services.map((sv, i) => h('div', { class: 'item' }, h('div', { class: 'fields' }, field('Title', sv, 'title', { max: 60 }), field('Text', sv, 'text', { rows: 2, max: 240 })), tools(d.services, i))),
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', disabled: d.services.length >= 8, onclick: () => { d.services.push({ title: 'New service', text: '' }); markDirty(); rerender(); } }, '+ Add service')),
          h('div', { class: 'panel' }, h('h2', {}, 'Experience'),
            field('Heading', d, 'experienceHeading', { max: 120 }),
            d.experience.map((ex, i) => h('div', { class: 'item' },
              h('div', { class: 'fields' },
                h('div', { class: 'grid2' }, field('Role', ex, 'role', { max: 80 }), field('Company', ex, 'company', { max: 80 })),
                h('div', { class: 'grid2', style: 'align-items:end' }, field('Years', ex, 'when', { max: 30 }), sw('Current role', () => ex.current, (v) => { ex.current = v; }))),
              tools(d.experience, i))),
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', onclick: () => { d.experience.unshift({ when: '', role: 'New role', company: '', current: false }); markDirty(); rerender(); } }, '+ Add role at top'),
            linesField('Education', d, 'education', 'One per line. The last one is highlighted.'))),
        h('div', { class: 'col' },
          h('div', { class: 'panel' }, h('h2', {}, 'Contact'),
            field('Heading', d, 'contactHeading', { max: 120 }),
            field('Text', d, 'contactText', { rows: 2, max: 400 }),
            h('div', { class: 'grid2' },
              field('Email', d, 'email', { type: 'email' }), field('Phone / WhatsApp', d, 'phone', { type: 'tel' }),
              field('LinkedIn link', d, 'linkedin', { type: 'url' }), field('Send form alerts to', d, 'notifyEmail', { type: 'email' })),
            linesField('Form options: “I need help with”', d, 'formServices')),
          h('div', { class: 'panel' }, h('h2', {}, 'Moving banner'), linesField('Words in the lime banner', d, 'marquee')),
          h('div', { class: 'panel' }, h('h2', {}, 'Sections'),
            [['about', 'About'], ['services', 'Services'], ['experience', 'Experience'], ['work', 'Brands slider'], ['contact', 'Contact'], ['form', 'Contact form']]
              .map(([k, label]) => sw(label, () => d.sections[k], (v) => { d.sections[k] = v; }))),
          h('div', { class: 'panel' }, h('h2', {}, 'Brands section'), field('Intro text', d, 'brandsIntro', { rows: 2, max: 240 }),
            h('button', { type: 'button', class: 'btn btn-ghost btn-sm', style: 'align-self:flex-start', onclick: () => go('brands') }, 'Manage logos →')))),
      saveBar());
  }

  // ---------- Brands ----------
  function brandsView() {
    const d = state.draft;
    const fileIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: 'logo-file' });
    const nameIn = h('input', { type: 'text', id: 'logo-name', placeholder: 'Brand name', maxlength: '80' });
    const addBtn = h('button', { type: 'button', class: 'btn btn-dark btn-sm', onclick: async () => {
      const f = fileIn.files[0];
      if (!f || !nameIn.value.trim()) return toast('Choose an image and type the brand name.');
      if (f.size > 2 * 1024 * 1024) return toast('Image is larger than 2 MB.');
      addBtn.disabled = true;
      try {
        const dataUrl = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
        const { src } = await api('/api/admin/upload', { method: 'POST', body: { dataUrl } });
        d.brands.push({ id: 'b' + Date.now().toString(36), name: nameIn.value.trim(), src, show: true });
        markDirty(); toast('Logo added. Save to put it on the site.'); rerender();
      } catch (e) { toast(e.message); } finally { addBtn.disabled = false; }
    } }, 'Upload logo');

    return h('section', { class: 'fade', style: 'display:flex;flex-direction:column;gap:24px' },
      h('header', { class: 'head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Logo slider'), h('h1', {}, 'Brands')),
        h('span', { class: 'note' }, d.brands.filter((b) => b.show).length + ' of ' + d.brands.length + ' logos in the slider')),
      h('div', { class: 'brands' }, d.brands.map((b, i) => h('div', { class: 'brand' + (b.show ? '' : ' off') },
        h('span', { class: 'n' }, i + 1),
        h('img', { src: b.src, alt: '' }),
        h('input', { type: 'text', 'aria-label': 'Brand name', value: b.name, maxlength: '80', oninput: (e) => { b.name = e.target.value; markDirty(); } }),
        h('div', { class: 'tools' },
          h('button', { type: 'button', class: 'icon', 'aria-label': 'Move ' + b.name + ' earlier', onclick: () => moveIn(d.brands, i, -1) }, '↑'),
          h('button', { type: 'button', class: 'icon', 'aria-label': 'Move ' + b.name + ' later', onclick: () => moveIn(d.brands, i, 1) }, '↓'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => { b.show = !b.show; markDirty(); rerender(); } }, b.show ? 'Hide' : 'Show'),
          h('button', { type: 'button', class: 'icon del', 'aria-label': 'Remove ' + b.name, onclick: () => { if (confirm('Remove ' + b.name + ' from the list?')) { d.brands.splice(i, 1); markDirty(); rerender(); } } }, '×'))))),
      h('div', { class: 'upload' },
        h('label', { class: 'f', for: 'logo-file', style: 'flex:1 1 220px' }, 'New logo', h('span', { class: 'hint' }, 'PNG, JPG or WebP, up to 2 MB'), fileIn),
        h('label', { class: 'f', for: 'logo-name', style: 'flex:1 1 220px' }, 'Brand name', nameIn),
        addBtn),
      saveBar());
  }

  // ---------- Render / boot ----------
  function render() {
    let view;
    if (!state.signedIn) view = loginView();
    else if (state.tab === 'content') view = shell(contentView());
    else if (state.tab === 'brands') view = shell(brandsView());
    else view = shell(inboxView());
    app.replaceChildren(view);
  }
  async function loadMsgs() { state.msgs = await api('/api/admin/messages'); }
  async function boot() {
    const me = await fetch('/api/admin/me', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => ({}));
    state.signedIn = !!me.signedIn; state.email = !!me.email;
    if (state.signedIn) {
      try {
        const [, content] = await Promise.all([loadMsgs(), api('/api/admin/content')]);
        state.content = content; state.draft = structuredClone(content); state.dirty = false;
      } catch { /* handled by api() */ }
    }
    render();
  }
  // Refresh the inbox every minute while it is open.
  setInterval(async () => {
    if (!state.signedIn || state.tab !== 'inbox' || document.hidden || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.type === 'search') return;
    try { await loadMsgs(); render(); } catch { /* ignore */ }
  }, 60000);
  window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
  boot();
})();
