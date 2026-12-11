/* Sumbanan Hampakers PC — admin panel */
(function () {
  const $ = s => document.querySelector(s);
  const E = U.esc;
  let events = [], stats = {}, regs = [], settings = {};
  let tab = 'dash', selEvent = '', ciEvent = '', regFilter = { q: '', status: 'active', pay: '' }, playerQ = '', evFilter = 'upcoming';
  let scanner = null;

  if (API.mode === 'demo') $('#demoStrip').hidden = false;

  /* ---------- modal ---------- */
  const modal = $('#modal');
  function openModal(html, wide) { $('#modalBody').innerHTML = html; $('#modalCard').classList.toggle('wide', !!wide); modal.hidden = false; }
  function closeModal() { modal.hidden = true; }
  modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) closeModal(); });

  /* ---------- auth ---------- */
  async function boot() {
    // Error coming back from Google / Supabase (e.g. redirect URL not allowed)
    const q = new URLSearchParams(location.search + '&' + location.hash.slice(1));
    if (q.get('error_description')) { U.toast(q.get('error_description').replace(/\+/g, ' '), true); history.replaceState(null, '', location.pathname); }
    let me = null;
    try { me = await API.me(); } catch (e) { }
    if (!me) return showLogin();
    if (!me.admin) {
      await API.signOut(); showLogin();
      showNotAdmin(me.email);
      return;
    }
    $('#who').textContent = me.email;
    $('#login').hidden = true; $('#app').hidden = false;
    await reload();
    API.onChange(debounce(async () => { regs = await API.listRegistrations(); stats = await API.eventStats(); render(); }, 600));
  }
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
  function showNotAdmin(email) {
    let box = $('#notAdmin');
    if (!box) { box = document.createElement('div'); box.id = 'notAdmin'; box.className = 'not-admin'; $('#googleBtn').before(box); }
    box.innerHTML = `⚠️ <b>${E(email)}</b> is not an admin yet.<br>Ask the club admin to add this email in Supabase, then sign in again.`;
  }
  $('#googleBtn').onclick = async () => {
    const b = $('#googleBtn'); b.disabled = true;
    try { await API.signInWithGoogle(); }
    catch (ex) { b.disabled = false; U.toast(/provider is not enabled|Unsupported provider/i.test(ex.message) ? 'Google sign-in is not turned on yet in Supabase (Authentication → Providers → Google).' : ex.message, true); }
  };
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Logging in…';
    try { await API.signIn(e.target.email.value.trim(), e.target.password.value); await boot(); }
    catch (ex) { U.toast(ex.message, true); }
    b.disabled = false; b.textContent = 'Log in';
  };
  $('#logout').onclick = async () => { await API.signOut(); location.reload(); };

  /* ---------- data ---------- */
  async function reload() {
    try {
      [settings, events, stats, regs] = await Promise.all([API.getSettings(), API.listEvents(), API.eventStats(), API.listRegistrations()]);
    } catch (e) { return U.toast(e.message, true); }
    const today = U.today();
    const next = events.find(e => e.event_date >= today && e.status !== 'done') || events[events.length - 1];
    if (!selEvent && next) selEvent = next.id;
    if (!ciEvent && next) ciEvent = next.id;
    render();
  }
  const evById = id => events.find(e => e.id === id) || {};
  const active = r => r.status !== 'cancelled';
  function debounce(f, ms) { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; }

  /* ---------- tabs ---------- */
  document.querySelectorAll('#atabs button').forEach(b => b.onclick = () => {
    tab = b.dataset.t;
    document.querySelectorAll('#atabs button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.awrap > section').forEach(s => s.hidden = s.id !== 't-' + tab);
    if (tab !== 'checkin') { stopScan(); ciShellFor = null; }
    render();
  });
  function render() {
    ({ dash: renderDash, events: renderEvents, regs: renderRegs, checkin: renderCheckin, players: renderPlayers, settings: renderSettings })[tab]();
  }
  function gotoTab(t) { document.querySelector(`#atabs [data-t=${t}]`).click(); }

  const eventOptions = (sel, withAll) => (withAll ? `<option value="">All events</option>` : '') +
    [...events].reverse().map(e => `<option value="${e.id}" ${e.id === sel ? 'selected' : ''}>${U.fmtDate(e.event_date)} — ${E(e.title)}</option>`).join('');

  function evRow(e, acts) {
    const s = stats[e.id] || { taken: 0, waitlist: 0, checked_in: 0 };
    const d = new Date(e.event_date + 'T00:00:00');
    const pct = e.slots ? Math.min(100, s.taken / e.slots * 100) : 0;
    return `<div class="ev-row">
      <div class="dt"><small>${d.toLocaleDateString('en-PH', { month: 'short' })}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('en-PH', { weekday: 'short' })}</small></div>
      <div class="info"><b>${E(e.title)}</b> <span class="pill st-${e.status}">${e.status.toUpperCase()}</span>
        <div class="sm" style="color:var(--muted);font-size:12.5px">${U.types[e.type].icon} ${U.types[e.type].label} · ${e.start_time ? U.fmtTime(e.start_time) : ''} ${e.venue ? '· ' + E(e.venue) : ''} · ${U.peso(e.fee)}</div>
        <div style="font-size:12.5px;margin-top:3px"><b>${s.taken}</b>${e.slots ? '/' + e.slots : ''} ${e.doubles ? 'teams' : 'players'}${s.waitlist ? ` · ${s.waitlist} waitlist` : ''} · ${s.checked_in} checked in</div>
        ${e.slots ? `<div class="mini-bar"><div style="width:${pct}%"></div></div>` : ''}
      </div>
      <div class="acts">${acts}</div></div>`;
  }

  /* ---------- DASHBOARD ---------- */
  function renderDash() {
    const today = U.today();
    const upcoming = events.filter(e => e.event_date >= today && e.status !== 'done');
    const upIds = new Set(upcoming.map(e => e.id));
    const upRegs = regs.filter(r => upIds.has(r.event_id) && active(r));
    const unpaid = upRegs.filter(r => !r.paid && Number(evById(r.event_id).fee) > 0 && r.status !== 'waitlist');
    const todayEv = events.filter(e => e.event_date === today).map(e => e.id);
    const todayIn = regs.filter(r => todayEv.includes(r.event_id) && r.checked_in).length;
    const todayTot = regs.filter(r => todayEv.includes(r.event_id) && active(r) && r.status !== 'waitlist').length;
    const players = new Set(regs.filter(active).map(r => U.digits(r.contact))).size;
    const recent = [...regs].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);
    $('#t-dash').innerHTML = `
      <div class="toolbar"><h2>Dashboard</h2><button class="btn btn-primary no-print" id="dNew">+ New Event</button></div>
      <div class="stats">
        <div class="stat"><small>Upcoming events</small><b>${upcoming.length}</b></div>
        <div class="stat"><small>Upcoming registrations</small><b>${upRegs.length}</b></div>
        <div class="stat hot"><small>Unpaid</small><b>${unpaid.length}</b></div>
        <div class="stat"><small>Checked in today</small><b>${todayIn}${todayTot ? '/' + todayTot : ''}</b></div>
        <div class="stat"><small>Total players</small><b>${players}</b></div>
      </div>
      <h2 class="section-title">Upcoming Events</h2>
      <div class="tbl-wrap">${upcoming.length ? upcoming.map(e => evRow(e, `
        <button class="btn btn-ghost btn-sm" data-goregs="${e.id}">Registrations</button>
        <button class="btn btn-navy btn-sm" data-goci="${e.id}">Check-in</button>`)).join('') : '<div class="empty">No upcoming events. Create one!</div>'}</div>
      <h2 class="section-title">Latest Registrations</h2>
      <div class="tbl-wrap"><table class="tbl"><tr><th>When</th><th>Code</th><th>Name</th><th>Event</th><th>Status</th></tr>
        ${recent.map(r => `<tr><td class="sm">${U.fmtDT(r.created_at)}</td><td class="code">${E(r.ref_code)}</td><td>${E(r.full_name)}${r.partner_name ? ' &amp; ' + E(r.partner_name) : ''}</td><td>${E(evById(r.event_id).title || '')}</td><td><span class="pill ${r.status}">${U.statusLabel[r.status]}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No registrations yet.</td></tr>'}
      </table></div>`;
    $('#dNew').onclick = () => eventForm();
    bindGo();
  }
  function bindGo() {
    document.querySelectorAll('[data-goregs]').forEach(b => b.onclick = () => { selEvent = b.dataset.goregs; gotoTab('regs'); });
    document.querySelectorAll('[data-goci]').forEach(b => b.onclick = () => { ciEvent = b.dataset.goci; gotoTab('checkin'); });
  }

  /* ---------- EVENTS ---------- */
  function renderEvents() {
    const today = U.today();
    let list = events;
    if (evFilter === 'upcoming') list = events.filter(e => e.event_date >= today && e.status !== 'done');
    if (evFilter === 'past') list = events.filter(e => e.event_date < today || e.status === 'done').reverse();
    $('#t-events').innerHTML = `
      <div class="toolbar"><h2>Events</h2>
        <select class="in" id="evF"><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="all">All</option></select>
        <button class="btn btn-primary" id="eNew">+ New Event</button></div>
      <div class="tbl-wrap">${list.length ? list.map(e => evRow(e, `
        <button class="btn btn-ghost btn-sm" data-edit="${e.id}">Edit</button>
        <button class="btn btn-ghost btn-sm" data-copy="${e.id}" title="Copy to next week">Copy +7 days</button>
        <button class="btn btn-ghost btn-sm" data-goregs="${e.id}">Registrations</button>
        <button class="btn btn-bad btn-sm" data-del="${e.id}">Delete</button>`)).join('') : '<div class="empty">No events here.</div>'}</div>`;
    $('#evF').value = evFilter; $('#evF').onchange = e => { evFilter = e.target.value; renderEvents(); };
    $('#eNew').onclick = () => eventForm();
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => eventForm(evById(b.dataset.edit)));
    document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => {
      const src = evById(b.dataset.copy);
      const d = new Date(src.event_date + 'T00:00:00'); d.setDate(d.getDate() + 7);
      const dl = src.reg_deadline ? new Date(new Date(src.reg_deadline).getTime() + 7 * 864e5).toISOString() : null;
      eventForm({ ...src, id: null, event_date: d.toLocaleDateString('en-CA'), reg_deadline: dl, status: 'open' });
    });
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const ev = evById(b.dataset.del), n = regs.filter(r => r.event_id === ev.id).length;
      if (!confirm(`Delete "${ev.title}"?${n ? `\n\nThis also deletes its ${n} registration(s)!` : ''}`)) return;
      try { await API.deleteEvent(ev.id); U.toast('Event deleted.'); await reload(); } catch (ex) { U.toast(ex.message, true); }
    });
    bindGo();
  }

  const CAT_PRESETS = ["Men's Doubles", "Women's Doubles", 'Mixed Doubles', 'Open Doubles', "Men's Singles", "Women's Singles", 'Beginner Doubles', 'Senior Doubles'];
  const toLocalDT = iso => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

  function eventForm(ev) {
    ev = ev || { type: 'open_play', status: 'open', fee: 0, slots: 0, categories: [], doubles: false, event_date: U.today(), venue: (events[events.length - 1] || {}).venue || '' };
    const isNew = !ev.id;
    openModal(`<div class="modal-head"><small>${isNew ? 'Create' : 'Edit'} event</small><h2>${isNew ? 'New Event' : E(ev.title)}</h2></div>
      <div class="modal-body"><form id="evForm" class="form">
        <div class="row">
          <label class="f">Type<select class="in" name="type">${Object.entries(U.types).map(([k, v]) => `<option value="${k}" ${ev.type === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}</select></label>
          <label class="f">Status<select class="in" name="status">${[['open', 'Open – accepting registrations'], ['closed', 'Closed – no more registrations'], ['draft', 'Draft – hidden from public'], ['done', 'Done – finished']].map(([k, l]) => `<option value="${k}" ${ev.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <label class="f">Title <em>*</em><input class="in" name="title" required value="${E(ev.title || '')}" placeholder="e.g. Sunday Open Play"></label>
        <div class="row3">
          <label class="f">Date <em>*</em><input class="in" type="date" name="event_date" required value="${ev.event_date || ''}"></label>
          <label class="f">Start<input class="in" type="time" name="start_time" value="${(ev.start_time || '').slice(0, 5)}"></label>
          <label class="f">End<input class="in" type="time" name="end_time" value="${(ev.end_time || '').slice(0, 5)}"></label>
        </div>
        <label class="f">Venue<input class="in" name="venue" value="${E(ev.venue || '')}"></label>
        <div class="row3">
          <label class="f">Fee (₱) <small>0 = free</small><input class="in" type="number" min="0" step="1" name="fee" value="${Number(ev.fee || 0)}"></label>
          <label class="f">Slots <small>0 = unlimited</small><input class="in" type="number" min="0" name="slots" value="${ev.slots || 0}"></label>
          <label class="f">Registration deadline<input class="in" type="datetime-local" name="reg_deadline" value="${toLocalDT(ev.reg_deadline)}"></label>
        </div>
        <label class="check"><input type="checkbox" name="doubles" ${ev.doubles ? 'checked' : ''}> <span><b>Doubles / team entry</b> — player must enter a partner; slots count teams</span></label>
        <label class="f">Categories <small>(one per line — leave empty if none)</small>
          <textarea class="in" name="categories" rows="3">${(ev.categories || []).join('\n')}</textarea></label>
        <div class="cats" id="catPresets">${CAT_PRESETS.map(c => `<span style="cursor:pointer" data-c="${E(c)}">+ ${E(c)}</span>`).join('')}</div>
        <label class="f">Description / Rules<textarea class="in" name="description" rows="3">${E(ev.description || '')}</textarea></label>
        <button class="btn btn-primary btn-block">${isNew ? 'Create Event' : 'Save Changes'}</button>
      </form></div>`);
    const f = $('#evForm');
    f.querySelectorAll('#catPresets [data-c]').forEach(s => s.onclick = () => {
      const cur = f.categories.value.split('\n').map(x => x.trim()).filter(Boolean);
      if (!cur.includes(s.dataset.c)) cur.push(s.dataset.c);
      f.categories.value = cur.join('\n');
      if (/Doubles/.test(s.dataset.c)) f.doubles.checked = true;
    });
    f.type.onchange = () => { if (f.type.value === 'tournament' && !f.categories.value) { f.doubles.checked = true; } };
    f.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(f);
      const row = {
        type: fd.get('type'), status: fd.get('status'), title: fd.get('title').trim(), event_date: fd.get('event_date'),
        start_time: fd.get('start_time') || null, end_time: fd.get('end_time') || null, venue: fd.get('venue').trim() || null,
        fee: Number(fd.get('fee') || 0), slots: parseInt(fd.get('slots') || 0), doubles: f.doubles.checked,
        reg_deadline: fd.get('reg_deadline') ? new Date(fd.get('reg_deadline')).toISOString() : null,
        categories: fd.get('categories').split('\n').map(x => x.trim()).filter(Boolean), description: fd.get('description').trim() || null
      };
      if (ev.id) row.id = ev.id;
      try { await API.saveEvent(row); closeModal(); U.toast(isNew ? 'Event created!' : 'Event saved.'); await reload(); }
      catch (ex) { U.toast(ex.message, true); }
    };
  }

  /* ---------- REGISTRATIONS ---------- */
  function filteredRegs() {
    const q = regFilter.q.toLowerCase();
    return regs.filter(r => (!selEvent || r.event_id === selEvent) &&
      (regFilter.status === 'all' || (regFilter.status === 'active' ? active(r) : r.status === regFilter.status)) &&
      (!regFilter.pay || (regFilter.pay === 'paid' ? r.paid : !r.paid)) &&
      (!q || [r.full_name, r.nickname, r.ref_code, r.contact, r.partner_name, r.payment_ref].join(' ').toLowerCase().includes(q)));
  }
  function renderRegs() {
    const list = filteredRegs();
    const ev = evById(selEvent);
    const paidAmt = list.filter(r => r.paid).reduce((s, r) => s + Number(evById(r.event_id).fee || 0), 0);
    $('#t-regs').innerHTML = `
      <div class="toolbar"><h2>Registrations</h2>
        <button class="btn btn-primary no-print" id="rWalk" ${selEvent ? '' : 'disabled title="Choose an event first"'}>+ Walk-in</button>
        <button class="btn btn-ghost no-print" id="rCsv">⬇ CSV</button>
        <button class="btn btn-ghost no-print" onclick="print()">🖨 Print</button></div>
      <div class="toolbar no-print">
        <select class="in" id="rEv">${eventOptions(selEvent, true)}</select>
        <select class="in" id="rSt">${[['active', 'Active (not cancelled)'], ['registered', 'Registered'], ['confirmed', 'Confirmed'], ['waitlist', 'Waitlist'], ['cancelled', 'Cancelled'], ['all', 'All statuses']].map(([k, l]) => `<option value="${k}" ${regFilter.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select class="in" id="rPay"><option value="">Paid + unpaid</option><option value="paid" ${regFilter.pay === 'paid' ? 'selected' : ''}>Paid</option><option value="unpaid" ${regFilter.pay === 'unpaid' ? 'selected' : ''}>Unpaid</option></select>
        <input class="in search" id="rQ" placeholder="Search name, code, mobile, GCash ref…" value="${E(regFilter.q)}">
      </div>
      <div style="font-size:13px;color:var(--muted);margin:-4px 0 10px">${list.length} shown${ev.title ? ' · ' + E(ev.title) + ' · ' + U.fmtDate(ev.event_date) : ''} · Collected: <b style="color:var(--ok)">${U.peso(paidAmt).replace('FREE', '₱0')}</b></div>
      <div class="tbl-wrap"><table class="tbl">
        <tr><th>#</th><th>Code</th><th>Player</th><th>Mobile</th><th>Skill</th>${selEvent && !(ev.categories || []).length && !ev.doubles ? '' : '<th>Category / Partner</th>'}${selEvent ? '' : '<th>Event</th>'}<th>Payment</th><th>Paid</th><th>Status</th><th>In</th><th class="no-print"></th></tr>
        ${list.map((r, i) => `<tr class="${r.status === 'cancelled' ? 'cx' : ''}" data-id="${r.id}">
          <td class="sm">${i + 1}</td><td class="code">${E(r.ref_code)}</td>
          <td><b>${E(r.full_name)}</b>${r.nickname ? ` <span class="sm">"${E(r.nickname)}"</span>` : ''}${r.user_id ? ' <span class="pill registered" title="Registered with a Google account">G</span>' : ''}<div class="sm">${[r.gender, r.age && r.age + ' yrs', r.address].filter(Boolean).map(E).join(' · ')}</div>${r.notes ? `<div class="sm">📝 ${E(r.notes)}</div>` : ''}${r.admin_notes ? `<div class="sm" style="color:var(--orange-2)">🔒 ${E(r.admin_notes)}</div>` : ''}</td>
          <td class="sm">${E(r.contact)}</td>
          <td class="stars-sm" title="${U.skills[r.skill]}">${'★'.repeat(r.skill)}</td>
          ${selEvent && !(ev.categories || []).length && !ev.doubles ? '' : `<td>${E(r.category || '')}${r.partner_name ? `<div class="sm">w/ ${E(r.partner_name)} ${E(r.partner_contact || '')}</div>` : ''}</td>`}
          ${selEvent ? '' : `<td class="sm">${E(evById(r.event_id).title || '')}</td>`}
          <td class="sm">${r.payment_method === 'gcash' ? '📱 GCash' : r.payment_method === 'cash' ? '💵 Cash' : '—'}${r.payment_ref ? `<div class="code" style="font-size:12px">${E(r.payment_ref)}</div>` : ''}</td>
          <td><button class="tog ${r.paid ? 'on' : ''}" data-paid></button></td>
          <td><select class="mini" data-status>${Object.entries(U.statusLabel).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><button class="tog ${r.checked_in ? 'on' : ''}" data-in></button></td>
          <td class="no-print"><button class="btn btn-ghost btn-sm" data-ed>Edit</button></td></tr>`).join('') || `<tr><td colspan="12" class="empty">No registrations found.</td></tr>`}
      </table></div>`;
    $('#rEv').onchange = e => { selEvent = e.target.value; renderRegs(); };
    $('#rSt').onchange = e => { regFilter.status = e.target.value; renderRegs(); };
    $('#rPay').onchange = e => { regFilter.pay = e.target.value; renderRegs(); };
    $('#rQ').oninput = debounce(() => { regFilter.q = $('#rQ').value; renderRegs(); const i = $('#rQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250);
    $('#rWalk').onclick = () => walkIn(selEvent);
    $('#rCsv').onclick = () => exportRegs(list);
    bindRegRows('#t-regs', renderRegs);
  }

  function bindRegRows(root, rerender) {
    document.querySelectorAll(root + ' tr[data-id], ' + root + ' .ci-item[data-id]').forEach(tr => {
      const id = tr.dataset.id, r = regs.find(x => x.id === id);
      const upd = async patch => {
        try { Object.assign(r, await API.updateRegistration(id, patch)); stats = await API.eventStats(); rerender(); }
        catch (ex) { U.toast(ex.message, true); }
      };
      tr.querySelector('[data-paid]')?.addEventListener('click', () => upd({ paid: !r.paid }));
      tr.querySelector('[data-in]')?.addEventListener('click', () => upd({ checked_in: !r.checked_in, checked_in_at: !r.checked_in ? new Date().toISOString() : null }));
      tr.querySelector('[data-status]')?.addEventListener('change', e => upd({ status: e.target.value }));
      tr.querySelector('[data-ed]')?.addEventListener('click', () => editReg(r));
    });
  }

  function editReg(r) {
    const ev = evById(r.event_id);
    openModal(`<div class="modal-head"><small>${E(r.ref_code)} · ${E(ev.title || '')}</small><h2>${E(r.full_name)}</h2></div>
      <div class="modal-body"><form id="rForm" class="form">
        <div class="row"><label class="f">Full Name<input class="in" name="full_name" value="${E(r.full_name)}"></label>
          <label class="f">Nickname<input class="in" name="nickname" value="${E(r.nickname || '')}"></label></div>
        <div class="row3"><label class="f">Mobile<input class="in" name="contact" value="${E(r.contact)}"></label>
          <label class="f">Gender<select class="in" name="gender"><option value="">—</option>${['Male', 'Female'].map(g => `<option ${r.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
          <label class="f">Skill (1–6)<select class="in" name="skill">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${r.skill === n ? 'selected' : ''}>${'★'.repeat(n)} ${U.skills[n]}</option>`).join('')}</select></label></div>
        ${(ev.categories || []).length ? `<label class="f">Category<select class="in" name="category">${ev.categories.map(c => `<option ${r.category === c ? 'selected' : ''}>${E(c)}</option>`).join('')}</select></label>` : ''}
        ${ev.doubles ? `<div class="row"><label class="f">Partner<input class="in" name="partner_name" value="${E(r.partner_name || '')}"></label>
          <label class="f">Partner mobile<input class="in" name="partner_contact" value="${E(r.partner_contact || '')}"></label></div>` : ''}
        <div class="row"><label class="f">Payment method<select class="in" name="payment_method"><option value="">—</option><option value="cash" ${r.payment_method === 'cash' ? 'selected' : ''}>Cash</option><option value="gcash" ${r.payment_method === 'gcash' ? 'selected' : ''}>GCash</option></select></label>
          <label class="f">GCash ref<input class="in" name="payment_ref" value="${E(r.payment_ref || '')}"></label></div>
        <label class="f">Admin notes <small>(only admins see this)</small><textarea class="in" name="admin_notes" rows="2">${E(r.admin_notes || '')}</textarea></label>
        <div class="row"><button class="btn btn-primary">Save</button><button type="button" class="btn btn-bad" id="rDel">Delete registration</button></div>
      </form></div>`);
    const f = $('#rForm');
    f.onsubmit = async e => {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(f)); p.skill = +p.skill;
      try { Object.assign(r, await API.updateRegistration(r.id, p)); closeModal(); U.toast('Saved.'); render(); } catch (ex) { U.toast(ex.message, true); }
    };
    $('#rDel').onclick = async () => {
      if (!confirm(`Permanently delete ${r.full_name}'s registration (${r.ref_code})? Tip: setting status to "Cancelled" keeps a record instead.`)) return;
      try { await API.deleteRegistration(r.id); regs = regs.filter(x => x.id !== r.id); stats = await API.eventStats(); closeModal(); U.toast('Deleted.'); render(); } catch (ex) { U.toast(ex.message, true); }
    };
  }

  function walkIn(eventId, afterCheckin) {
    const ev = evById(eventId);
    openModal(`<div class="modal-head"><small>Walk-in · ${E(ev.title)}</small><h2>Add Player</h2></div>
      <div class="modal-body"><form id="wForm" class="form">
        <div class="row"><label class="f">Full Name <em>*</em><input class="in" name="full_name" required></label>
          <label class="f">Nickname<input class="in" name="nickname"></label></div>
        <div class="row3"><label class="f">Mobile <em>*</em><input class="in" name="contact" required inputmode="tel"></label>
          <label class="f">Gender<select class="in" name="gender"><option value="">—</option><option>Male</option><option>Female</option></select></label>
          <label class="f">Skill<select class="in" name="skill">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${'★'.repeat(n)} ${U.skills[n]}</option>`).join('')}</select></label></div>
        ${(ev.categories || []).length ? `<label class="f">Category<select class="in" name="category">${ev.categories.map(c => `<option>${E(c)}</option>`).join('')}</select></label>` : ''}
        ${ev.doubles ? `<label class="f">Partner<input class="in" name="partner_name"></label>` : ''}
        <div class="row"><label class="f">Payment<select class="in" name="payment_method"><option value="cash">Cash</option><option value="gcash">GCash</option></select></label>
          <label class="f">GCash ref<input class="in" name="payment_ref"></label></div>
        <label class="check"><input type="checkbox" name="paid" ${Number(ev.fee) > 0 ? 'checked' : ''}> <span>Paid already</span></label>
        <label class="check"><input type="checkbox" name="checked_in" checked> <span>Check in now</span></label>
        <button class="btn btn-primary btn-block">Add Player</button>
      </form></div>`);
    const f = $('#wForm');
    f.onsubmit = async e => {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(f));
      p.paid = !!p.paid; p.checked_in = !!p.checked_in;
      try {
        const r = await API.register({ ...p, event_id: eventId, _admin: true });
        closeModal(); U.toast(`Added ${p.full_name} — ${r.code}${r.reg_status === 'waitlist' ? ' (waitlist)' : ''}`);
        regs = await API.listRegistrations(); stats = await API.eventStats(); render();
      } catch (ex) { U.toast(ex.message, true); }
    };
  }

  function exportRegs(list) {
    const rows = [['Code', 'Event', 'Event Date', 'Full Name', 'Nickname', 'Gender', 'Age', 'Mobile', 'Email', 'Address', 'Skill (1-6)', 'Skill Level', 'Category', 'Partner', 'Partner Mobile', 'Payment', 'GCash Ref', 'Paid', 'Status', 'Checked In', 'Notes', 'Admin Notes', 'Registered At']];
    list.forEach(r => { const e = evById(r.event_id); rows.push([r.ref_code, e.title, e.event_date, r.full_name, r.nickname, r.gender, r.age, r.contact, r.email, r.address, r.skill, U.skills[r.skill], r.category, r.partner_name, r.partner_contact, r.payment_method, r.payment_ref, r.paid ? 'YES' : 'NO', r.status, r.checked_in ? 'YES' : 'NO', r.notes, r.admin_notes, U.fmtDT(r.created_at)]); });
    const e = evById(selEvent);
    U.csv(rows, `Hampakers_${e.title ? e.title.replace(/\W+/g, '_') + '_' + e.event_date : 'All'}.csv`);
  }

  /* ---------- CHECK-IN ---------- */
  let ciShellFor = null;
  function renderCheckin() {
    const ev = evById(ciEvent);
    const list = regs.filter(r => r.event_id === ciEvent && active(r)).sort((a, b) => a.full_name.localeCompare(b.full_name));
    const playing = list.filter(r => r.status !== 'waitlist');
    if (!$('#ciList') || ciShellFor !== ciEvent) {
      stopScan();
      ciShellFor = ciEvent;
      $('#t-checkin').innerHTML = `
        <div class="toolbar"><h2>Check-in</h2>
          <select class="in" id="ciEv">${eventOptions(ciEvent)}</select>
          <button class="btn btn-ghost" id="ciWalk" ${ciEvent ? '' : 'disabled'}>+ Walk-in</button>
          <button class="btn btn-ghost" id="ciCsv" title="For TundraQ / queuing">⬇ Checked-in list</button></div>
        <div class="ci-top">
          <input class="in ci-search" id="ciQ" placeholder="Type name or code (SH-…), Enter to check in" autocomplete="off">
          <div class="ci-count"><b id="ciCount"></b><small>checked in</small></div>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px;align-items:center;flex-wrap:wrap"><button class="btn btn-navy" id="scanBtn">📷 Scan QR code</button>
          <span id="ciUnpaid" style="font-size:13px;color:var(--muted)"></span></div>
        <div id="reader"></div>
        <div class="ci-list" id="ciList"></div>`;
      $('#ciQ').oninput = () => renderCheckin();
      $('#ciQ').onkeydown = e => { if (e.key === 'Enter') checkInByCode($('#ciQ').value); };
      if (!('ontouchstart' in window)) $('#ciQ').focus();
      $('#ciEv').onchange = e => { ciEvent = e.target.value; renderCheckin(); };
      $('#ciWalk').onclick = () => walkIn(ciEvent);
      $('#ciCsv').onclick = () => {
        const rows = [['Name', 'Nickname', 'Gender', 'Skill (1-6)', 'Category', 'Partner', 'Code']];
        regs.filter(r => r.event_id === ciEvent && active(r) && r.checked_in)
          .forEach(r => rows.push([r.full_name, r.nickname, r.gender, r.skill, r.category, r.partner_name, r.ref_code]));
        U.csv(rows, `Hampakers_CheckedIn_${evById(ciEvent).event_date}.csv`);
      };
      $('#scanBtn').onclick = () => scanner ? stopScan() : startScan();
    }
    $('#ciCount').textContent = list.filter(r => r.checked_in).length + '/' + playing.length;
    $('#ciUnpaid').innerHTML = Number(ev.fee) > 0 ? `Fee ${U.peso(ev.fee)} · Unpaid: <b style="color:var(--bad)">${playing.filter(r => !r.paid).length}</b>` : '';
    const qq = $('#ciQ').value.trim().toLowerCase();
    const items = list.filter(r => !qq || [r.full_name, r.nickname, r.ref_code, r.partner_name].join(' ').toLowerCase().includes(qq));
    $('#ciList').innerHTML = items.map(r => `<div class="ci-item ${r.checked_in ? 'in' : ''}" data-id="${r.id}" id="ci-${r.id}">
      <div class="nm"><b>${E(r.full_name)}${r.partner_name ? ' &amp; ' + E(r.partner_name) : ''}</b>
        <span style="color:var(--muted);font-size:12px">${E(r.ref_code)} · <span class="stars-sm">${'★'.repeat(r.skill)}</span>${r.category ? ' · ' + E(r.category) : ''}
        ${r.status === 'waitlist' ? ' · <span class="pill waitlist">Waitlist</span>' : ''}${r.checked_in_at ? ' · in ' + U.fmtDT(r.checked_in_at) : ''}</span></div>
      ${Number(ev.fee) > 0 ? `<span class="pill ${r.paid ? 'paid' : 'unpaid'}" data-paid style="cursor:pointer" title="Tap to change">${r.paid ? 'Paid' : 'Unpaid'}</span>` : ''}
      <button class="btn ${r.checked_in ? 'btn-ok' : 'btn-primary'} btn-sm" data-in>${r.checked_in ? '✓ In' : 'Check in'}</button></div>`).join('')
      || `<div class="empty">${list.length ? 'No match.' : 'No registrations for this event yet.'}</div>`;
    bindRegRows('#t-checkin', renderCheckin);
  }

  async function checkInByCode(raw) {
    let code = String(raw || '').trim().toUpperCase().replace(/\s/g, '');
    if (!code) return;
    if (!code.startsWith('SH-')) code = 'SH-' + code.replace(/^SH/, '');
    const r = regs.find(x => x.ref_code === code);
    if (!r) return U.toast('Code not found: ' + code, true);
    if (r.event_id !== ciEvent) return U.toast(`${r.full_name} is registered for "${evById(r.event_id).title}", not this event.`, true);
    if (r.status === 'cancelled') return U.toast(`${r.full_name}'s registration is cancelled.`, true);
    if (!r.checked_in) {
      try { Object.assign(r, await API.updateRegistration(r.id, { checked_in: true, checked_in_at: new Date().toISOString() })); stats = await API.eventStats(); }
      catch (ex) { return U.toast(ex.message, true); }
    }
    U.toast(`✓ ${r.full_name} checked in${!r.paid && Number(evById(r.event_id).fee) > 0 ? ' — NOT YET PAID' : ''}`, !r.paid && Number(evById(r.event_id).fee) > 0);
    if ($('#ciQ')) $('#ciQ').value = '';
    renderCheckin();
    const el = document.getElementById('ci-' + r.id);
    if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }

  let lastScan = '', lastScanT = 0;
  function startScan() {
    if (!window.Html5Qrcode) return U.toast('QR scanner could not load. Type the code instead.', true);
    scanner = new Html5Qrcode('reader');
    scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 220 }, txt => {
      if (txt === lastScan && Date.now() - lastScanT < 4000) return;
      lastScan = txt; lastScanT = Date.now();
      if (navigator.vibrate) navigator.vibrate(80);
      checkInByCode(txt);
    }).then(() => { const b = $('#scanBtn'); if (b) b.textContent = '⏹ Stop scanner'; })
      .catch(err => { scanner = null; U.toast('Camera not available: ' + err, true); });
  }
  function stopScan() {
    const b = $('#scanBtn'); if (b) b.textContent = '📷 Scan QR code';
    if (scanner) { const s = scanner; scanner = null; s.stop().then(() => s.clear()).catch(() => { }); }
  }

  /* ---------- PLAYERS ---------- */
  function renderPlayers() {
    const map = new Map();
    [...regs].filter(active).sort((a, b) => a.created_at.localeCompare(b.created_at)).forEach(r => {
      const k = U.digits(r.contact);
      const p = map.get(k) || { events: new Set(), attended: 0 };
      Object.assign(p, { full_name: r.full_name, nickname: r.nickname || p.nickname, gender: r.gender || p.gender, skill: r.skill, contact: r.contact, email: r.email || p.email, address: r.address || p.address, last: evById(r.event_id).event_date || p.last });
      p.events.add(r.event_id); if (r.checked_in) p.attended++;
      map.set(k, p);
    });
    const q = playerQ.toLowerCase();
    const list = [...map.values()].filter(p => !q || [p.full_name, p.nickname, p.contact, p.address].join(' ').toLowerCase().includes(q))
      .sort((a, b) => b.events.size - a.events.size || a.full_name.localeCompare(b.full_name));
    $('#t-players').innerHTML = `
      <div class="toolbar"><h2>Players <small style="font-size:16px;color:var(--muted)">(${map.size})</small></h2><button class="btn btn-ghost" id="pCsv">⬇ CSV</button></div>
      <div class="toolbar"><input class="in search" id="pQ" placeholder="Search player…" value="${E(playerQ)}"></div>
      <div class="tbl-wrap"><table class="tbl"><tr><th>#</th><th>Name</th><th>Mobile</th><th>Gender</th><th>Skill</th><th>Barangay / Town</th><th>Events joined</th><th>Attended</th><th>Last event</th></tr>
        ${list.map((p, i) => `<tr><td class="sm">${i + 1}</td><td><b>${E(p.full_name)}</b>${p.nickname ? ` <span class="sm">"${E(p.nickname)}"</span>` : ''}</td><td class="sm">${E(p.contact)}</td><td class="sm">${E(p.gender || '')}</td>
          <td class="stars-sm">${'★'.repeat(p.skill)}</td><td class="sm">${E(p.address || '')}</td><td><b>${p.events.size}</b></td><td>${p.attended}</td><td class="sm">${U.fmtDate(p.last)}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No players yet.</td></tr>'}
      </table></div>
      <p style="font-size:12px;color:var(--muted)">Players are matched by mobile number. Skill shows their latest registration.</p>`;
    $('#pQ').oninput = debounce(() => { playerQ = $('#pQ').value; renderPlayers(); const i = $('#pQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250);
    $('#pCsv').onclick = () => {
      const rows = [['Name', 'Nickname', 'Mobile', 'Email', 'Gender', 'Skill (1-6)', 'Barangay/Town', 'Events Joined', 'Attended', 'Last Event']];
      list.forEach(p => rows.push([p.full_name, p.nickname, p.contact, p.email, p.gender, p.skill, p.address, p.events.size, p.attended, p.last]));
      U.csv(rows, 'Hampakers_Players.csv');
    };
  }

  /* ---------- SETTINGS ---------- */
  function renderSettings() {
    const s = settings;
    $('#t-settings').innerHTML = `
      <div class="toolbar"><h2>Settings</h2></div>
      <div class="panel" style="max-width:720px"><form id="sForm" class="form">
        <label class="f">Club name<input class="in" name="club_name" value="${E(s.club_name || '')}"></label>
        <div class="row"><label class="f">GCash number <small>(leave empty to hide GCash option)</small><input class="in" name="gcash_number" value="${E(s.gcash_number || '')}"></label>
          <label class="f">GCash account name<input class="in" name="gcash_name" value="${E(s.gcash_name || '')}"></label></div>
        <div class="row"><label class="f">Club contact no.<input class="in" name="contact" value="${E(s.contact || '')}"></label>
          <label class="f">Facebook page<input class="in" name="facebook" value="${E(s.facebook || '')}"></label></div>
        <label class="f">Announcement <small>(shown at the top of the public page)</small><textarea class="in" name="announcement" rows="2">${E(s.announcement || '')}</textarea></label>
        <label class="f">Waiver text <small>(players must agree before registering)</small><textarea class="in" name="waiver" rows="3">${E(s.waiver || '')}</textarea></label>
        <button class="btn btn-primary">Save Settings</button>
      </form>
      ${API.mode === 'demo' ? `<hr style="margin:20px 0;border:0;border-top:1px solid var(--line)"><button class="btn btn-bad" id="resetDemo">Reset demo data</button>` : ''}
      </div>`;
    $('#sForm').onsubmit = async e => {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(e.target));
      try { await API.saveSettings(p); Object.assign(settings, p); U.toast('Settings saved.'); } catch (ex) { U.toast(ex.message, true); }
    };
    const rd = $('#resetDemo');
    if (rd) rd.onclick = () => { if (confirm('Reset all demo data?')) { API.resetDemo(); location.reload(); } };
  }

  boot();
})();
