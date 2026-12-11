/* Sumbanan Hampakers PC — data layer (Supabase online, or local DEMO mode) */
(function () {
  const cfg = window.SHPC_CONFIG || {};
  const digits = s => String(s || '').replace(/\D/g, '').slice(-10);
  const online = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    !/YOUR_/.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY) && window.supabase);

  /* ---------------- helpers shared by both pages ---------------- */
  const U = {
    digits,
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    peso: n => Number(n || 0) > 0 ? '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 }) : 'FREE',
    fmtDate: d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '',
    fmtTime: t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h >= 12 ? ' PM' : ' AM'); },
    fmtDT: iso => iso ? new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '',
    today: () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }),
    types: {
      open_play: { label: 'Open Play', icon: '🏓' },
      tournament: { label: 'Tournament', icon: '🏆' },
      clinic: { label: 'Clinic / Training', icon: '🎯' },
      other: { label: 'Other Play', icon: '⭐' }
    },
    skills: ['', 'Beginner', 'Novice', 'Intermediate', 'Upper Intermediate', 'Advanced', 'Pro / Open'],
    stars: n => '★'.repeat(n || 0) + '☆'.repeat(6 - (n || 0)),
    statusLabel: { registered: 'Registered', confirmed: 'Confirmed', waitlist: 'Waitlist', cancelled: 'Cancelled' },
    isOpen(ev) {
      if (ev.status !== 'open') return false;
      if (ev.event_date < U.today()) return false;
      if (ev.reg_deadline && new Date() > new Date(ev.reg_deadline)) return false;
      return true;
    },
    toast(msg, bad) {
      let t = document.getElementById('toast');
      if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
      t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
      clearTimeout(t._h); t._h = setTimeout(() => t.className = '', 3200);
    },
    csv(rows, name) {
      const out = rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + out], { type: 'text/csv' }));
      a.download = name; a.click();
    }
  };

  /* ---------------- ONLINE (Supabase) ---------------- */
  function remoteApi() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    const un = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
    return {
      mode: 'online',
      async getSettings() { return un(await sb.from('settings').select('*').eq('id', 1).single()); },
      async saveSettings(s) { return un(await sb.from('settings').update({ ...s, updated_at: new Date().toISOString() }).eq('id', 1)); },
      async listEvents() { return un(await sb.from('events').select('*').order('event_date').order('start_time')); },
      async eventStats() { const r = un(await sb.rpc('event_stats')) || []; return Object.fromEntries(r.map(x => [x.event_id, x])); },
      async saveEvent(e) {
        const { id, ...rest } = e;
        return id ? un(await sb.from('events').update(rest).eq('id', id).select().single())
                  : un(await sb.from('events').insert(rest).select().single());
      },
      async deleteEvent(id) { return un(await sb.from('events').delete().eq('id', id)); },
      async register(p) { const r = un(await sb.rpc('register_player', { p })); return Array.isArray(r) ? r[0] : r; },
      async roster(id) { return un(await sb.rpc('public_roster', { e_id: id })) || []; },
      async checkRegistration(code, contact) { const r = un(await sb.rpc('check_registration', { p_code: code, p_contact: contact })); return (r && r[0]) || null; },
      async cancelRegistration(code, contact) { return un(await sb.rpc('cancel_registration', { p_code: code, p_contact: contact })); },
      async signIn(email, password) { un(await sb.auth.signInWithPassword({ email, password })); return this.me(); },
      async signInWithGoogle() {
        // Goes to Google, then comes back to this same page already logged in
        un(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } }));
      },
      async signOut() { await sb.auth.signOut(); },
      /* ---- players (Google) ---- */
      async player() {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) return null;
        const u = session.user, m = u.user_metadata || {};
        return { id: u.id, email: u.email, name: m.full_name || m.name || '', avatar: m.avatar_url || m.picture || '' };
      },
      async playerSignIn() { await this.signInWithGoogle(); },
      async playerSignOut() { await sb.auth.signOut(); },
      async getProfile() { const p = await this.player(); if (!p) return null; return un(await sb.from('player_profiles').select('*').eq('user_id', p.id).maybeSingle()); },
      async saveProfile(d) { const p = await this.player(); if (!p) return; un(await sb.from('player_profiles').upsert({ ...d, user_id: p.id, updated_at: new Date().toISOString() })); },
      async myRegistrations() { return un(await sb.rpc('my_registrations')) || []; },
      async me() {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) return null;
        const ok = un(await sb.rpc('is_admin'));
        return { email: session.user.email, admin: !!ok };
      },
      async listRegistrations() {
        let all = [], from = 0;
        for (;;) {
          const page = un(await sb.from('registrations').select('*').order('created_at').range(from, from + 999));
          all = all.concat(page); if (page.length < 1000) break; from += 1000;
        }
        return all;
      },
      async updateRegistration(id, patch) { return un(await sb.from('registrations').update(patch).eq('id', id).select().single()); },
      async deleteRegistration(id) { return un(await sb.from('registrations').delete().eq('id', id)); },
      onChange(cb) { sb.channel('regs').on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, cb).subscribe(); }
    };
  }

  /* ---------------- DEMO (saved on this device only) ---------------- */
  function demoApi() {
    const KEY = 'shpc_demo_v1';
    let mem = null;
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Math.random().toString(36).slice(2) + Date.now());
    const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
    const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return d.toLocaleDateString('en-CA'); };
    const code = () => 'SH-' + Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

    function seed() {
      const op = uid(), tn = uid(), cl = uid();
      const now = Date.now();
      const names = [['Juan Dela Cruz', 'Juan', 3], ['Maria Santos', 'Mars', 2], ['Pedro Reyes', 'Pido', 4], ['Ana Lim', '', 1], ['Mark Villanueva', 'Mak', 5], ['Joy Tan', 'Joy', 2]];
      const regs = names.map((n, i) => ({
        id: uid(), ref_code: code(), event_id: op, full_name: n[0], nickname: n[1], gender: i % 2 ? 'Female' : 'Male', age: 25 + i * 3,
        contact: '0917' + String(1000000 + i * 1111).slice(0, 7), email: '', address: 'Samal', skill: n[2], category: null,
        partner_name: null, partner_contact: null, payment_method: i % 3 ? 'gcash' : 'cash', payment_ref: i % 3 ? '10' + (12345678 + i) : '',
        paid: i < 4, status: 'registered', checked_in: false, checked_in_at: null, notes: '', admin_notes: '',
        created_at: new Date(now - (10 - i) * 3600e3).toISOString()
      }));
      regs.push({ ...regs[0], id: uid(), ref_code: code(), event_id: tn, category: "Men's Doubles", partner_name: 'Pedro Reyes', paid: true, created_at: new Date(now - 3600e3).toISOString() });
      return {
        settings: {
          id: 1, club_name: 'Sumbanan Hampakers Pickleball Club', gcash_name: 'E. T.', gcash_number: '0917 000 0000',
          contact: '0917 000 0000', facebook: 'Sumbanan TV',
          announcement: 'Welcome Hampakers! Register online before every Open Play and Tournament. See you on the court! 🏓',
          waiver: 'I am physically fit to play. I join at my own risk and will not hold the club, organizers or venue liable for any injury or loss. I allow the club to take photos/videos for Sumbanan TV and club pages.'
        },
        events: [
          { id: op, type: 'open_play', title: 'Sunday Open Play', description: 'Friendly games for all levels. Bring your own paddle — balls provided. Smart queuing on court.', venue: 'Samal Pickleball Court', event_date: nextSunday(), start_time: '06:00', end_time: '10:00', fee: 100, slots: 24, reg_deadline: null, categories: [], doubles: false, status: 'open', created_at: new Date().toISOString() },
          { id: tn, type: 'tournament', title: 'Hampakers Cup 2026', description: 'Doubles tournament. Round robin then knockout. Medals + cash prizes for 1st–3rd.', venue: 'Samal Pickleball Court', event_date: addDays(20), start_time: '07:00', end_time: '17:00', fee: 500, slots: 16, reg_deadline: new Date(addDays(15) + 'T23:59:00+08:00').toISOString(), categories: ["Men's Doubles", "Women's Doubles", 'Mixed Doubles'], doubles: true, status: 'open', created_at: new Date().toISOString() },
          { id: cl, type: 'clinic', title: 'Beginners Clinic', description: 'Learn the basics: serve, return, dink and scoring. Paddles available to borrow.', venue: 'Samal Pickleball Court', event_date: addDays(9), start_time: '16:00', end_time: '18:00', fee: 0, slots: 12, reg_deadline: null, categories: [], doubles: false, status: 'open', created_at: new Date().toISOString() }
        ],
        registrations: regs
      };
    }
    const load = () => {
      if (mem) return mem;
      try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
      if (!mem) { mem = seed(); save(); }
      return mem;
    };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { } };
    const wait = v => new Promise(r => setTimeout(() => r(v), 120));
    const clone = v => JSON.parse(JSON.stringify(v));
    let listeners = [];
    const fire = () => listeners.forEach(f => { try { f(); } catch (e) { } });

    return {
      mode: 'demo',
      async getSettings() { return wait(clone(load().settings)); },
      async saveSettings(s) { Object.assign(load().settings, s); save(); return wait(true); },
      async listEvents() { return wait(clone(load().events).sort((a, b) => (a.event_date + (a.start_time || '')).localeCompare(b.event_date + (b.start_time || '')))); },
      async eventStats() {
        const d = load(), o = {};
        d.events.forEach(e => {
          const r = d.registrations.filter(x => x.event_id === e.id);
          o[e.id] = { event_id: e.id, taken: r.filter(x => ['registered', 'confirmed'].includes(x.status)).length, waitlist: r.filter(x => x.status === 'waitlist').length, checked_in: r.filter(x => x.checked_in).length };
        });
        return wait(o);
      },
      async saveEvent(e) {
        const d = load();
        if (e.id) { Object.assign(d.events.find(x => x.id === e.id), e); }
        else { e = { ...e, id: uid(), created_at: new Date().toISOString() }; d.events.push(e); }
        save(); return wait(clone(e));
      },
      async deleteEvent(id) { const d = load(); d.events = d.events.filter(x => x.id !== id); d.registrations = d.registrations.filter(x => x.event_id !== id); save(); return wait(true); },
      async register(p) {
        const d = load(), ev = d.events.find(x => x.id === p.event_id), admin = !!p._admin;
        if (!ev) throw new Error('Event not found.');
        if (!admin && !U.isOpen(ev)) throw new Error('Registration for this event is closed.');
        if ((p.full_name || '').trim().length < 2) throw new Error('Please enter your full name.');
        if (digits(p.contact).length < 10) throw new Error('Please enter a valid mobile number.');
        if ((ev.categories || []).length && !p.category) throw new Error('Please choose a category.');
        if (ev.doubles && !admin && !(p.partner_name || '').trim()) throw new Error('Partner name is required for this event.');
        if (d.registrations.some(r => r.event_id === ev.id && r.status !== 'cancelled' && digits(r.contact) === digits(p.contact) && (r.category || '') === (p.category || '')))
          throw new Error('This mobile number is already registered for this event' + (p.category ? ' (' + p.category + ')' : '') + '.');
        const taken = d.registrations.filter(r => r.event_id === ev.id && ['registered', 'confirmed'].includes(r.status)).length;
        const status = ev.slots > 0 && taken >= ev.slots ? 'waitlist' : 'registered';
        let c; do { c = code(); } while (d.registrations.some(r => r.ref_code === c));
        let pl = null; try { pl = admin ? null : JSON.parse(localStorage.getItem('shpc_demo_player')); } catch (e) { }
        d.registrations.push({
          id: uid(), ref_code: c, event_id: ev.id, full_name: p.full_name.trim(), nickname: p.nickname || '', gender: p.gender || '', age: p.age ? +p.age : null,
          contact: p.contact.trim(), email: p.email || '', address: p.address || '', skill: +p.skill || 1, category: p.category || null,
          partner_name: p.partner_name || null, partner_contact: p.partner_contact || null, payment_method: p.payment_method || null,
          payment_ref: p.payment_ref || '', notes: p.notes || '', admin_notes: '', status,
          paid: admin && !!p.paid, checked_in: admin && !!p.checked_in, checked_in_at: admin && p.checked_in ? new Date().toISOString() : null,
          created_at: new Date().toISOString(), user_id: pl ? pl.id : null
        });
        save(); fire(); return wait({ code: c, reg_status: status });
      },
      async roster(id) {
        const d = load();
        return wait(d.registrations.filter(r => r.event_id === id && r.status !== 'cancelled')
          .sort((a, b) => (a.status === 'waitlist') - (b.status === 'waitlist') || a.created_at.localeCompare(b.created_at))
          .map(r => ({ display_name: r.nickname || r.full_name.split(' ')[0], skill: r.skill, category: r.category, partner: r.partner_name ? r.partner_name.split(' ')[0] : null, reg_status: r.status })));
      },
      async checkRegistration(c, contact) {
        const d = load();
        const r = d.registrations.find(x => x.ref_code.toUpperCase() === c.trim().toUpperCase() && digits(contact).length >= 10 && digits(x.contact) === digits(contact));
        if (!r) return wait(null);
        const e = d.events.find(x => x.id === r.event_id) || {};
        return wait({ code: r.ref_code, full_name: r.full_name, reg_status: r.status, paid: r.paid, checked_in: r.checked_in, category: r.category, partner_name: r.partner_name, skill: r.skill, payment_method: r.payment_method, event_title: e.title, event_type: e.type, event_date: e.event_date, start_time: e.start_time, venue: e.venue, fee: e.fee, registered_at: r.created_at });
      },
      async cancelRegistration(c, contact) {
        const d = load();
        const r = d.registrations.find(x => x.ref_code.toUpperCase() === c.trim().toUpperCase() && digits(x.contact) === digits(contact) && x.status !== 'cancelled' && !x.checked_in);
        if (!r) throw new Error('Registration not found or can no longer be cancelled.');
        r.status = 'cancelled';
        const ev = d.events.find(x => x.id === r.event_id);
        const taken = d.registrations.filter(x => x.event_id === r.event_id && ['registered', 'confirmed'].includes(x.status)).length;
        if (!ev.slots || taken < ev.slots) {
          const w = d.registrations.filter(x => x.event_id === r.event_id && x.status === 'waitlist').sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
          if (w) w.status = 'registered';
        }
        save(); fire(); return wait(true);
      },
      async signIn(email) { sessionStorage.setItem('shpc_demo_admin', email || 'admin'); return this.me(); },
      async signInWithGoogle() { sessionStorage.setItem('shpc_demo_admin', 'demo.google@gmail.com'); location.reload(); },
      async signOut() { sessionStorage.removeItem('shpc_demo_admin'); },
      async player() { try { return JSON.parse(localStorage.getItem('shpc_demo_player')); } catch (e) { return null; } },
      async playerSignIn() { localStorage.setItem('shpc_demo_player', JSON.stringify({ id: 'demo-player', email: 'player.demo@gmail.com', name: 'Demo Player', avatar: '' })); location.reload(); },
      async playerSignOut() { localStorage.removeItem('shpc_demo_player'); },
      async getProfile() { try { return JSON.parse(localStorage.getItem('shpc_demo_profile')); } catch (e) { return null; } },
      async saveProfile(d) { localStorage.setItem('shpc_demo_profile', JSON.stringify(d)); },
      async myRegistrations() {
        const me = await this.player(); if (!me) return [];
        const d = load();
        return wait(d.registrations.filter(r => r.user_id === me.id).map(r => {
          const e = d.events.find(x => x.id === r.event_id) || {};
          return { code: r.ref_code, contact: r.contact, full_name: r.full_name, reg_status: r.status, paid: r.paid, checked_in: r.checked_in, category: r.category, partner_name: r.partner_name, skill: r.skill, payment_method: r.payment_method, event_id: e.id, event_title: e.title, event_type: e.type, event_date: e.event_date, start_time: e.start_time, venue: e.venue, fee: e.fee, registered_at: r.created_at };
        }).sort((a, b) => b.event_date.localeCompare(a.event_date)));
      },
      async me() { const e = sessionStorage.getItem('shpc_demo_admin'); return e ? { email: e, admin: true } : null; },
      async listRegistrations() { return wait(clone(load().registrations)); },
      async updateRegistration(id, patch) { const r = load().registrations.find(x => x.id === id); Object.assign(r, patch); save(); return wait(clone(r)); },
      async deleteRegistration(id) { const d = load(); d.registrations = d.registrations.filter(x => x.id !== id); save(); return wait(true); },
      onChange(cb) { listeners.push(cb); window.addEventListener('storage', e => { if (e.key === KEY) { mem = null; cb(); } }); },
      resetDemo() { localStorage.removeItem(KEY); mem = null; }
    };
  }

  window.U = U;
  window.API = online ? remoteApi() : demoApi();

  // Installable app (PWA)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
})();
