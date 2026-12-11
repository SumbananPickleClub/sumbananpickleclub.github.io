/* Sumbanan Hampakers PC — public registration page */
(function () {
  const $ = s => document.querySelector(s);
  const E = U.esc;
  let events = [], stats = {}, settings = {}, filter = 'all';
  let me = null, profile = null;   // signed-in player (Google) and their saved details
  const GSVG = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  async function googleSignIn(afterEventId) {
    if (afterEventId) sessionStorage.setItem('shpc_after_login', afterEventId);
    try { await API.playerSignIn(); }
    catch (ex) { sessionStorage.removeItem('shpc_after_login'); U.toast(/provider is not enabled|Unsupported provider/i.test(ex.message) ? 'Google sign-in is not turned on yet. Please register as guest.' : ex.message, true); }
  }
  function avatarHtml() {
    return me.avatar ? `<img class="avatar" src="${E(me.avatar)}" alt="" referrerpolicy="no-referrer">`
      : `<span class="avatar">${E((me.name || me.email || '?')[0].toUpperCase())}</span>`;
  }
  function renderAcct() {
    const box = $('#acct');
    if (!me) {
      box.innerHTML = `<button class="btn btn-google btn-sm" id="gTop">${GSVG}<span class="lbl">Sign in</span></button>`;
      $('#gTop').onclick = () => googleSignIn();
      return;
    }
    box.innerHTML = `<button class="acct-btn" id="acctBtn">${avatarHtml()}<span>${E((me.name || me.email).split(' ')[0])}</span></button>`;
    $('#acctBtn').onclick = e => {
      e.stopPropagation();
      if ($('.acct-menu')) return $('.acct-menu').remove();
      const m = document.createElement('div'); m.className = 'acct-menu';
      m.innerHTML = `<div class="who"><b>${E(me.name || 'Player')}</b><small>${E(me.email)}</small></div>
        <button data-a="mine">📋 My Registrations</button><button data-a="out">↩ Sign out</button>`;
      box.appendChild(m);
      m.onclick = async ev => {
        const a = ev.target.closest('button')?.dataset.a; m.remove();
        if (a === 'mine') show('check');
        if (a === 'out') { await API.playerSignOut(); me = profile = null; renderAcct(); renderMine(); U.toast('Signed out.'); }
      };
    };
  }
  document.addEventListener('click', () => $('.acct-menu')?.remove());

  /* ---------- intro (once per visit) ---------- */
  const intro = $('#intro');
  const endIntro = () => intro.classList.add('done');
  if (sessionStorage.getItem('shpc_intro')) intro.remove();
  else { sessionStorage.setItem('shpc_intro', 1); intro.onclick = endIntro; setTimeout(endIntro, 2600); }

  if (API.mode === 'demo') $('#demoStrip').hidden = false;

  /* ---------- views ---------- */
  document.querySelectorAll('.nav button').forEach(b => b.onclick = () => show(b.dataset.view));
  function show(v) {
    document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    $('#view-events').hidden = v !== 'events';
    $('#view-check').hidden = v !== 'check';
    if (v === 'check') renderMine();
  }

  /* ---------- modal ---------- */
  const modal = $('#modal');
  function openModal(html, wide) {
    $('#modalBody').innerHTML = html;
    $('#modalCard').classList.toggle('wide', !!wide);
    modal.hidden = false; document.body.style.overflow = 'hidden';
  }
  function closeModal() { modal.hidden = true; document.body.style.overflow = ''; }
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  /* ---------- load ---------- */
  async function load() {
    try {
      [settings, events, stats] = await Promise.all([API.getSettings(), API.listEvents(), API.eventStats()]);
    } catch (e) {
      $('#eventList').innerHTML = `<div class="empty"><div class="big">⚠️</div>Can't load events right now.<br><small>${E(e.message)}</small></div>`;
      return;
    }
    try { me = await API.player(); if (me) profile = await API.getProfile(); } catch (e) { me = null; }
    renderAcct();
    if (settings.announcement) { $('#announce').hidden = false; $('#announce').textContent = '📣 ' + settings.announcement; }
    if (settings.club_name) $('#clubName').textContent = settings.club_name;
    $('#clubContact').textContent = [settings.contact && 'Contact: ' + settings.contact, settings.facebook && 'FB: ' + settings.facebook].filter(Boolean).join(' · ');
    render();
    const after = sessionStorage.getItem('shpc_after_login');
    if (after) { sessionStorage.removeItem('shpc_after_login'); if (me && events.some(e => e.id === after)) openRegister(after); }
    const q = new URLSearchParams(location.search + '&' + location.hash.slice(1));
    if (q.get('error_description')) { U.toast(q.get('error_description').replace(/\+/g, ' '), true); history.replaceState(null, '', location.pathname); }
  }

  function render() {
    const today = U.today();
    const upcoming = events.filter(e => e.event_date >= today && e.status !== 'done');
    const past = events.filter(e => e.event_date < today || e.status === 'done').reverse().slice(0, 6);
    const counts = { all: upcoming.length };
    upcoming.forEach(e => counts[e.type] = (counts[e.type] || 0) + 1);
    $('#typeTabs').innerHTML = [['all', 'All Events'], ...Object.entries(U.types).map(([k, v]) => [k, v.icon + ' ' + v.label])]
      .map(([k, l]) => `<button class="chip ${filter === k ? 'active' : ''}" data-f="${k}">${l}${counts[k] ? `<span class="n">${counts[k]}</span>` : ''}</button>`).join('');
    $('#typeTabs').querySelectorAll('.chip').forEach(c => c.onclick = () => { filter = c.dataset.f; render(); });

    const list = upcoming.filter(e => filter === 'all' || e.type === filter);
    $('#eventList').className = list.length ? 'grid' : '';
    $('#eventList').innerHTML = list.length ? list.map(card).join('')
      : `<div class="empty"><div class="big">🏓</div>No upcoming ${filter === 'all' ? 'events' : U.types[filter].label} yet.<br>Watch out for announcements from the club!</div>`;
    $('#pastWrap').hidden = !past.length;
    $('#pastList').innerHTML = past.map(card).join('');
    document.querySelectorAll('[data-reg]').forEach(b => b.onclick = () => openRegister(b.dataset.reg));
    document.querySelectorAll('[data-roster]').forEach(b => b.onclick = () => openRoster(b.dataset.roster));
  }

  function card(ev) {
    const s = stats[ev.id] || { taken: 0, waitlist: 0 };
    const d = new Date(ev.event_date + 'T00:00:00');
    const open = U.isOpen(ev), full = ev.slots > 0 && s.taken >= ev.slots;
    const pct = ev.slots > 0 ? Math.min(100, s.taken / ev.slots * 100) : 0;
    const unit = (ev.doubles ? 'team' : 'player') + (s.taken === 1 ? '' : 's');
    const t = U.types[ev.type] || U.types.other;
    let btn;
    if (!open) btn = `<button class="btn btn-ghost" disabled>${ev.event_date < U.today() || ev.status === 'done' ? 'Finished' : 'Closed'}</button>`;
    else btn = `<button class="btn btn-primary" data-reg="${ev.id}">${full ? 'Join Waitlist' : 'Register'}</button>`;
    return `<article class="ev">
      <div class="ev-top ${ev.type}">
        <div class="ev-type">${t.icon} ${t.label}</div>
        <h3>${E(ev.title)}</h3>
        <div class="ev-date"><small>${d.toLocaleDateString('en-PH', { month: 'short' })}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('en-PH', { weekday: 'short' })}</small></div>
      </div>
      <div class="ev-body">
        <div class="meta">
          <div><i>📅</i>${U.fmtDate(ev.event_date)}</div>
          ${ev.start_time ? `<div><i>⏰</i>${U.fmtTime(ev.start_time)}${ev.end_time ? ' – ' + U.fmtTime(ev.end_time) : ''}</div>` : ''}
          ${ev.venue ? `<div><i>📍</i>${E(ev.venue)}</div>` : ''}
          ${ev.reg_deadline ? `<div><i>⏳</i>Register until ${U.fmtDT(ev.reg_deadline)}</div>` : ''}
        </div>
        ${ev.description ? `<div class="ev-desc">${E(ev.description)}</div>` : ''}
        ${(ev.categories || []).length ? `<div class="cats">${ev.categories.map(c => `<span>${E(c)}</span>`).join('')}</div>` : ''}
        <div class="slots">
          ${ev.slots > 0 ? `<div class="bar ${full ? 'full' : ''}"><div style="width:${pct}%"></div></div>` : ''}
          <small><span>${s.taken} ${unit} registered${ev.slots > 0 ? ' / ' + ev.slots : ''}${s.waitlist ? ` · ${s.waitlist} waitlist` : ''}</span>
          <a href="javascript:void 0" data-roster="${ev.id}">See list</a></small>
        </div>
      </div>
      <div class="ev-foot"><div class="fee">${U.peso(ev.fee)}${Number(ev.fee) > 0 ? `<small> / ${ev.doubles ? 'team' : 'player'}</small>` : ''}</div>${btn}</div>
    </article>`;
  }

  /* ---------- roster ---------- */
  async function openRoster(id) {
    const ev = events.find(e => e.id === id);
    openModal(`<div class="modal-head"><small>Registered players</small><h2>${E(ev.title)}</h2></div><div class="modal-body"><div class="spinner"></div></div>`);
    try {
      const list = await API.roster(id);
      const body = !list.length ? `<div class="empty"><div class="big">🙋</div>No one yet — be the first!</div>` :
        `<ul class="roster">${list.map((r, i) => `<li><span class="num">${i + 1}</span>
          <div><b>${E(r.display_name)}</b>${r.partner ? ` &amp; ${E(r.partner)}` : ''}
          ${r.category ? `<div style="font-size:12px;color:var(--muted)">${E(r.category)}</div>` : ''}</div>
          ${r.reg_status === 'waitlist' ? '<span class="pill waitlist">Waitlist</span>' : ''}
          <span class="st" title="${U.skills[r.skill]}">${U.stars(r.skill)}</span></li>`).join('')}</ul>`;
      $('#modalBody .modal-body').innerHTML = body;
    } catch (e) { $('#modalBody .modal-body').innerHTML = `<div class="empty">${E(e.message)}</div>`; }
  }

  /* ---------- registration form ---------- */
  function openRegister(id) {
    const ev = events.find(e => e.id === id);
    const s = stats[ev.id] || { taken: 0 };
    const full = ev.slots > 0 && s.taken >= ev.slots;
    const paid = Number(ev.fee) > 0;
    const saved = me ? { ...(profile || {}), full_name: (profile && profile.full_name) || me.name, email: (profile && profile.email) || me.email }
      : JSON.parse(localStorage.getItem('shpc_me') || '{}');
    const v = k => E(saved[k] || '');
    openModal(`
      <div class="modal-head"><small>${U.types[ev.type].icon} ${U.types[ev.type].label} · ${U.fmtDate(ev.event_date)}</small><h2>${E(ev.title)}</h2></div>
      <div class="modal-body">
        ${full ? `<div class="announce" style="background:#fff2d6;border-color:#f3c96b;color:#7a4c00;margin:0 0 14px">This event is full. You'll be placed on the <b>waitlist</b> and moved up if a slot opens.</div>` : ''}
        ${me ? `<div class="g-chip">${avatarHtml()}<div>Signed in as <b>${E(me.email)}</b><br><small style="color:var(--muted)">This registration will be saved to your account.</small></div></div>`
          : `<div class="g-banner"><p><b>Faster with Google:</b> fills in your details and keeps all your registrations in one place.</p>
              <button type="button" class="btn btn-google btn-sm" id="gForm">${GSVG} Continue with Google</button>
              <p style="flex-basis:100%;margin:0;font-size:12.5px;color:var(--muted)">Or fill in the form below as a guest.</p></div>`}
        <form id="regForm" class="form" novalidate>
          <fieldset class="fieldset"><legend>Player</legend>
            <div class="row">
              <label class="f">Full Name <em>*</em><input class="in" name="full_name" value="${v('full_name')}" required autocomplete="name"></label>
              <label class="f">Nickname <small>(shown on the list)</small><input class="in" name="nickname" value="${v('nickname')}"></label>
            </div>
            <div class="row3">
              <label class="f">Gender<select class="in" name="gender"><option value="">—</option>${['Male', 'Female'].map(g => `<option ${saved.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
              <label class="f">Age<input class="in" name="age" type="number" min="5" max="99" value="${v('age')}"></label>
              <label class="f">Mobile No. <em>*</em><input class="in" name="contact" inputmode="tel" placeholder="09XX XXX XXXX" value="${v('contact')}" required></label>
            </div>
            <div class="row">
              <label class="f">Email <small>(optional)</small><input class="in" name="email" type="email" value="${v('email')}"></label>
              <label class="f">Barangay / Town<input class="in" name="address" value="${v('address')}"></label>
            </div>
            <label class="f">Skill Level <em>*</em>
              <div class="stars" id="stars">${[1, 2, 3, 4, 5, 6].map(n => `<button type="button" data-s="${n}">★</button>`).join('')}<span class="lbl"></span></div>
              <input type="hidden" name="skill" value="${saved.skill || ''}">
            </label>
          </fieldset>

          ${(ev.categories || []).length || ev.doubles ? `<fieldset class="fieldset"><legend>${ev.doubles ? 'Category &amp; Partner' : 'Category'}</legend>
            ${(ev.categories || []).length ? `<label class="f">Category <em>*</em><select class="in" name="category" required><option value="">Choose…</option>${ev.categories.map(c => `<option>${E(c)}</option>`).join('')}</select></label>` : ''}
            ${ev.doubles ? `<div class="row">
              <label class="f">Partner's Full Name <em>*</em><input class="in" name="partner_name" required></label>
              <label class="f">Partner's Mobile No.<input class="in" name="partner_contact" inputmode="tel"></label></div>
              <small style="color:var(--muted)">Only one of you needs to register for the team.</small>` : ''}
          </fieldset>` : ''}

          ${paid ? `<fieldset class="fieldset"><legend>Payment · ${U.peso(ev.fee)}${ev.doubles ? ' per team' : ''}</legend>
            <div class="pay-opts">
              <label><input type="radio" name="payment_method" value="cash" checked> 💵 Cash on site</label>
              ${settings.gcash_number ? `<label><input type="radio" name="payment_method" value="gcash"> 📱 GCash</label>` : ''}
            </div>
            <div id="gcashBox" hidden class="form">
              <div class="gcash-box">Send <b>${U.peso(ev.fee)}</b> to GCash<br><b>${E(settings.gcash_number || '')}</b><br>${E(settings.gcash_name || '')}</div>
              <label class="f">GCash Reference No. <small>(13 digits on your receipt)</small><input class="in" name="payment_ref" inputmode="numeric"></label>
            </div>
          </fieldset>` : ''}

          <label class="f">Notes <small>(optional)</small><textarea class="in" name="notes" rows="2" placeholder="e.g. need to borrow a paddle"></textarea></label>
          <label class="check"><input type="checkbox" name="waiver" required> <span>${E(settings.waiver || 'I join at my own risk.')}</span></label>
          ${me ? '' : `<label class="check"><input type="checkbox" name="remember" ${saved.full_name ? 'checked' : ''}> <span>Remember my details on this phone for next time</span></label>`}
          <button class="btn btn-primary btn-block" id="regBtn">${full ? 'Join Waitlist' : 'Submit Registration'}</button>
        </form>
      </div>`);

    const f = $('#regForm');
    if ($('#gForm')) $('#gForm').onclick = () => googleSignIn(ev.id);
    const setStars = n => {
      f.skill.value = n || '';
      f.querySelectorAll('#stars button').forEach(b => b.classList.toggle('on', +b.dataset.s <= n));
      f.querySelector('#stars .lbl').textContent = n ? U.skills[n] : 'Tap to rate yourself';
    };
    setStars(+saved.skill || 0);
    f.querySelectorAll('#stars button').forEach(b => b.onclick = () => setStars(+b.dataset.s));
    f.querySelectorAll('[name=payment_method]').forEach(r => r.onchange = () => $('#gcashBox').hidden = f.payment_method.value !== 'gcash');

    f.onsubmit = async e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(f));
      const err = !fd.full_name.trim() ? 'Please enter your full name.' :
        U.digits(fd.contact).length < 10 ? 'Please enter a valid mobile number.' :
        !fd.skill ? 'Please choose your skill level (stars).' :
        f.category && !fd.category ? 'Please choose a category.' :
        f.partner_name && !fd.partner_name.trim() ? "Please enter your partner's name." :
        fd.payment_method === 'gcash' && !fd.payment_ref.trim() ? 'Please enter your GCash reference number.' :
        !fd.waiver ? 'Please agree to the waiver.' : '';
      if (err) return U.toast(err, true);
      if (me) { /* saved to the Google account below */ }
      else if (fd.remember) localStorage.setItem('shpc_me', JSON.stringify({ full_name: fd.full_name, nickname: fd.nickname, gender: fd.gender, age: fd.age, contact: fd.contact, email: fd.email, address: fd.address, skill: fd.skill }));
      else localStorage.removeItem('shpc_me');
      const btn = $('#regBtn'); btn.disabled = true; btn.textContent = 'Submitting…';
      try {
        const { waiver, remember, ...p } = fd;
        const r = await API.register({ ...p, event_id: ev.id });
        success(ev, r, fd);
        if (me) {
          const pr = { full_name: fd.full_name, nickname: fd.nickname || null, gender: fd.gender || null, age: fd.age ? +fd.age : null, contact: fd.contact, email: fd.email || me.email, address: fd.address || null, skill: +fd.skill };
          API.saveProfile(pr).then(() => profile = pr).catch(() => { });
        }
        stats = await API.eventStats(); render();
      } catch (ex) {
        U.toast(ex.message, true); btn.disabled = false; btn.textContent = full ? 'Join Waitlist' : 'Submit Registration';
      }
    };
  }

  function success(ev, r, fd) {
    const wait = r.reg_status === 'waitlist';
    const gcash = fd.payment_method === 'gcash';
    $('#modalBody').innerHTML = `
      <div class="modal-head"><small>${wait ? 'Added to waitlist' : 'You are registered!'}</small><h2>${E(ev.title)}</h2></div>
      <div class="modal-body ticket">
        <div class="ok-ic ${wait ? 'wait' : ''}">${wait ? '⏳' : '✓'}</div>
        <div style="font-weight:700">${E(fd.full_name)}${fd.partner_name ? ' &amp; ' + E(fd.partner_name) : ''}</div>
        <div style="color:var(--muted);font-size:13px">Your reference code</div>
        <div class="code">${E(r.code)}</div>
        <div id="qr"></div>
        <div class="note">📸 <b>Screenshot this</b> and show it at the check-in table.<br>
          ${U.fmtDate(ev.event_date)}${ev.start_time ? ' · ' + U.fmtTime(ev.start_time) : ''}${ev.venue ? ' · ' + E(ev.venue) : ''}<br>
          ${Number(ev.fee) > 0 ? (gcash ? 'Your GCash payment will be verified by the club.' : `Please pay <b>${U.peso(ev.fee)}</b> at the venue.`) : ''}
          ${wait ? '<br>You are on the waitlist — check "My Registration" to see if you get a slot.' : ''}</div>
        <button class="btn btn-navy" data-close>Done</button>
      </div>`;
    if (window.QRCode) new QRCode($('#qr'), { text: r.code, width: 150, height: 150, colorDark: '#0b1f4b' });
    else $('#qr').remove();
  }

  /* ---------- my registrations (signed in) ---------- */
  async function renderMine() {
    const box = $('#myRegs');
    $('#lookupTitle').textContent = me ? 'Look up with a code' : 'My Registration';
    if (!me) {
      box.innerHTML = `<div class="g-banner"><p><b>Registered with Google?</b> Sign in to see all your registrations — no code needed.</p>
        <button type="button" class="btn btn-google btn-sm" id="gMine">${GSVG} Sign in with Google</button></div>`;
      $('#gMine').onclick = () => googleSignIn();
      return;
    }
    box.innerHTML = '<div class="spinner"></div>';
    let list = [];
    try { list = await API.myRegistrations(); } catch (ex) { box.innerHTML = `<div class="empty">${E(ex.message)}</div>`; return; }
    const today = U.today();
    box.innerHTML = `<h2 style="color:var(--navy);font-size:28px;margin-bottom:12px">My Registrations</h2>
      <div class="my-list">${list.map(r => {
        const past = r.event_date < today, t = U.types[r.event_type] || U.types.other;
        const canCancel = !past && r.reg_status !== 'cancelled' && !r.checked_in;
        return `<div class="my-item ${past ? 'past' : ''}">
          <div class="top"><b>${E(r.event_title)}</b>
            <span class="pill ${r.reg_status}">${U.statusLabel[r.reg_status]}</span>
            ${Number(r.fee) > 0 && r.reg_status !== 'cancelled' ? `<span class="pill ${r.paid ? 'paid' : 'unpaid'}">${r.paid ? 'Paid' : 'Not yet paid'}</span>` : ''}
            ${r.checked_in ? '<span class="pill in">Checked in</span>' : ''}</div>
          <div class="sub">${t.icon} ${t.label} · ${U.fmtDate(r.event_date)}${r.start_time ? ' · ' + U.fmtTime(r.start_time) : ''}${r.venue ? ' · ' + E(r.venue) : ''}</div>
          <div class="sub">Code <b style="color:var(--navy)">${E(r.code)}</b>${r.category ? ' · ' + E(r.category) : ''}${r.partner_name ? ' · with ' + E(r.partner_name) : ''}</div>
          ${r.reg_status !== 'cancelled' && !past ? `<div class="acts"><button class="btn btn-navy btn-sm" data-ticket="${E(r.code)}">🎟 Show ticket</button>
            ${canCancel ? `<button class="btn btn-bad btn-sm" data-cancel="${E(r.code)}">Cancel</button>` : ''}</div>` : ''}
        </div>`;
      }).join('') || `<div class="empty"><div class="big">🏓</div>No registrations on this account yet.<br><a href="javascript:void 0" id="goEvents">See events →</a></div>`}</div>`;
    $('#goEvents') && ($('#goEvents').onclick = () => show('events'));
    box.querySelectorAll('[data-ticket]').forEach(b => b.onclick = () => {
      const r = list.find(x => x.code === b.dataset.ticket);
      openModal(`<div class="modal-head"><small>Show this at check-in</small><h2>${E(r.event_title)}</h2></div>
        <div class="modal-body ticket"><div style="font-weight:700">${E(r.full_name)}${r.partner_name ? ' &amp; ' + E(r.partner_name) : ''}</div>
        <div class="code">${E(r.code)}</div><div id="qr"></div>
        <div class="note">${U.fmtDate(r.event_date)}${r.start_time ? ' · ' + U.fmtTime(r.start_time) : ''}${r.venue ? ' · ' + E(r.venue) : ''}</div>
        <button class="btn btn-navy" data-close>Close</button></div>`);
      if (window.QRCode) new QRCode($('#qr'), { text: r.code, width: 170, height: 170, colorDark: '#0b1f4b' }); else $('#qr').remove();
    });
    box.querySelectorAll('[data-cancel]').forEach(b => b.onclick = async () => {
      const r = list.find(x => x.code === b.dataset.cancel);
      if (!confirm(`Cancel your registration for "${r.event_title}"? Your slot will go to the next person on the waitlist.`)) return;
      try { await API.cancelRegistration(r.code, r.contact); U.toast('Registration cancelled.'); renderMine(); stats = await API.eventStats(); render(); }
      catch (ex) { U.toast(ex.message, true); }
    });
  }

  /* ---------- my registration (lookup by code) ---------- */
  $('#checkForm').onsubmit = async e => {
    e.preventDefault();
    let code = e.target.code.value.trim().toUpperCase().replace(/\s/g, '');
    if (code && !code.startsWith('SH-')) code = 'SH-' + code.replace(/^SH/, '');
    const contact = e.target.contact.value;
    const out = $('#checkResult');
    out.innerHTML = '<div class="spinner"></div>';
    try {
      const r = await API.checkRegistration(code, contact);
      if (!r) { out.innerHTML = `<div class="lookup-result"><b>Not found.</b><span style="color:var(--muted)">Check the code and use the same mobile number you registered with.</span></div>`; return; }
      const canCancel = r.reg_status !== 'cancelled' && !r.checked_in && r.event_date >= U.today();
      out.innerHTML = `<div class="lookup-result">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h3 style="color:var(--navy);font-size:22px;margin-right:auto">${E(r.event_title)}</h3>
          <span class="pill ${r.reg_status}">${U.statusLabel[r.reg_status]}</span>
          ${Number(r.fee) > 0 ? `<span class="pill ${r.paid ? 'paid' : 'unpaid'}">${r.paid ? 'Paid' : 'Not yet paid'}</span>` : ''}
          ${r.checked_in ? '<span class="pill in">Checked in</span>' : ''}</div>
        <div class="kv">
          <span>Code</span><b>${E(r.code)}</b>
          <span>Name</span><div>${E(r.full_name)}${r.partner_name ? ' &amp; ' + E(r.partner_name) : ''}</div>
          ${r.category ? `<span>Category</span><div>${E(r.category)}</div>` : ''}
          <span>Skill</span><div style="color:var(--orange)">${U.stars(r.skill)} <small style="color:var(--muted)">${U.skills[r.skill]}</small></div>
          <span>When</span><div>${U.fmtDate(r.event_date)}${r.start_time ? ' · ' + U.fmtTime(r.start_time) : ''}</div>
          ${r.venue ? `<span>Where</span><div>${E(r.venue)}</div>` : ''}
          ${Number(r.fee) > 0 ? `<span>Fee</span><div>${U.peso(r.fee)} · ${r.payment_method === 'gcash' ? 'GCash' : 'Cash on site'}</div>` : ''}
          <span>Registered</span><div>${U.fmtDT(r.registered_at)}</div>
        </div>
        ${canCancel ? `<button class="btn btn-bad btn-sm" id="cancelBtn" style="justify-self:start">Cancel my registration</button>` : ''}
      </div>`;
      const cb = $('#cancelBtn');
      if (cb) cb.onclick = async () => {
        if (!confirm('Cancel your registration? Your slot will be given to the next person on the waitlist.')) return;
        try { await API.cancelRegistration(code, contact); U.toast('Registration cancelled.'); e.target.requestSubmit(); stats = await API.eventStats(); render(); }
        catch (ex) { U.toast(ex.message, true); }
      };
    } catch (ex) { out.innerHTML = `<div class="lookup-result">${E(ex.message)}</div>`; }
  };

  load();
})();
