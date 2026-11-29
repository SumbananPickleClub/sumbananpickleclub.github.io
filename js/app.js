/* Sumbanan Hampakers PC — public registration page */
(function () {
  const $ = s => document.querySelector(s);
  const E = U.esc;
  let events = [], stats = {}, settings = {}, filter = 'all';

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
    if (settings.announcement) { $('#announce').hidden = false; $('#announce').textContent = '📣 ' + settings.announcement; }
    if (settings.club_name) $('#clubName').textContent = settings.club_name;
    $('#clubContact').textContent = [settings.contact && 'Contact: ' + settings.contact, settings.facebook && 'FB: ' + settings.facebook].filter(Boolean).join(' · ');
    render();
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
    const saved = JSON.parse(localStorage.getItem('shpc_me') || '{}');
    const v = k => E(saved[k] || '');
    openModal(`
      <div class="modal-head"><small>${U.types[ev.type].icon} ${U.types[ev.type].label} · ${U.fmtDate(ev.event_date)}</small><h2>${E(ev.title)}</h2></div>
      <div class="modal-body">
        ${full ? `<div class="announce" style="background:#fff2d6;border-color:#f3c96b;color:#7a4c00;margin:0 0 14px">This event is full. You'll be placed on the <b>waitlist</b> and moved up if a slot opens.</div>` : ''}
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
          <label class="check"><input type="checkbox" name="remember" ${saved.full_name ? 'checked' : ''}> <span>Remember my details on this phone for next time</span></label>
          <button class="btn btn-primary btn-block" id="regBtn">${full ? 'Join Waitlist' : 'Submit Registration'}</button>
        </form>
      </div>`);

    const f = $('#regForm');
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
      if (fd.remember) localStorage.setItem('shpc_me', JSON.stringify({ full_name: fd.full_name, nickname: fd.nickname, gender: fd.gender, age: fd.age, contact: fd.contact, email: fd.email, address: fd.address, skill: fd.skill }));
      else localStorage.removeItem('shpc_me');
      const btn = $('#regBtn'); btn.disabled = true; btn.textContent = 'Submitting…';
      try {
        const { waiver, remember, ...p } = fd;
        const r = await API.register({ ...p, event_id: ev.id });
        success(ev, r, fd);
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

  /* ---------- my registration ---------- */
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
