# Sumbanan Hampakers Pickleball Club — Online Registration

Online registration for **Open Play, Tournaments, Clinics and other plays** of the club.
Same setup as the MG website and TundraVolt: **GitHub Pages (free hosting) + Supabase (free database)**.

- `index.html` — public page: event list, registration form, "My Registration" lookup
- `admin.html` — admin panel: dashboard, events, registrations, check-in (with QR scan), players, settings
- `supabase/schema.sql` — database tables, security rules and functions
- `js/config.js` — paste your Supabase URL and key here

While `js/config.js` still says `YOUR_...`, the site runs in **DEMO MODE** (data is saved only on that device, and any email/password works for admin). Use it to try everything first.

---

## Setup (about 15 minutes)

### 1. Supabase
1. Go to supabase.com → **New project** (free plan) → name it `hampakers`.
2. Open **SQL Editor** → paste the whole `supabase/schema.sql` → **Run**.
3. **Authentication → Users → Add user** → your email + password → tick **Auto Confirm User**.
4. Back in the SQL Editor, run this (change the email):
   ```sql
   insert into public.admins (user_id, name)
   select id, 'Ernie' from auth.users where email = 'YOUR_EMAIL@gmail.com';
   ```
   Do the same for other club officers who will help at check-in.
5. **Project Settings → API** → copy the **Project URL** and the **anon public** key.

### 2. Connect the site
Open `js/config.js` and paste the two values:
```js
SUPABASE_URL: 'https://xxxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJhbGciOi...'
```
(The anon key is safe to put on a public site — the security rules in `schema.sql` protect the data.)

### 3. GitHub Pages
1. Create a GitHub org, e.g. **SumbananHampakers**, then a repo named **sumbananhampakers.github.io**
   → the site will be at `https://sumbananhampakers.github.io`.
2. Upload all the files (keep the folders `assets`, `css`, `js`, `supabase`).
3. Repo **Settings → Pages** → Source: *Deploy from a branch* → `main` / root → Save.
4. Wait 1–2 minutes, then open the link. Admin is at `/admin.html`.

On phones, players can tap **Add to Home Screen** to install it like an app.

---

## How it works

**Players**
- Choose an event → fill in name, mobile, skill stars (1 Beginner … 6 Pro), category/partner for doubles, Cash or GCash (+ reference no.), agree to the waiver.
- They get a reference code like **SH-K7MQ2P** and a QR code → screenshot it for check-in.
- When an event is full, new players go to the **waitlist**. If someone cancels, the first person on the waitlist moves up automatically.
- **My Registration**: code + mobile number shows status, paid/unpaid, and lets them cancel.
- The public "See list" shows only nickname/first name and stars — no mobile numbers.
- The same mobile number can't register twice for the same event (per category).

**Admin**
- **Events**: create Open Play / Tournament / Clinic / Other; fee, slots (0 = unlimited), deadline, categories, doubles. **Copy +7 days** makes next week's Open Play in one click. Status *Draft* hides it from the public.
- **Registrations**: filter by event/status/paid, search, mark paid, confirm, cancel, edit, **+ Walk-in**, export CSV, print.
- **Check-in**: type a name or code and press Enter, or **Scan QR** with the phone camera. Shows paid/unpaid. Updates live on all admin phones. **⬇ Checked-in list** exports names + stars for TundraQ.
- **Players**: everyone who has joined, matched by mobile number, with events joined/attended.
- **Settings**: GCash number/name (leave empty to hide GCash), contact, Facebook, announcement, waiver text.

---

## Google Sign-In (admins and players)

The admin login and the public registration page both have **Sign in with Google**.
Players who sign in get their form filled automatically and see all their registrations under **My Registration** (no code needed). Guests can still register without signing in.

First run `supabase/02_player_google.sql` once in the SQL Editor. Then turn Google on:

1. **Google Cloud Console** (console.cloud.google.com) → create/select a project →
   **APIs & Services → OAuth consent screen**: app name *Sumbanan Hampakers*, your email → External → Publish app.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** → type **Web application**.
   - Authorized JavaScript origins: `https://sumbananpickleclub.github.io`
   - Authorized redirect URIs: `https://tfyqsltwcxhqnqytqgyp.supabase.co/auth/v1/callback`
   - Copy the **Client ID** and **Client secret**.
3. **Supabase → Authentication → Sign In / Providers → Google** → enable, paste Client ID + Client secret → Save.
4. **Supabase → Authentication → URL Configuration**:
   - Site URL: `https://sumbananpickleclub.github.io`
   - Redirect URLs: add `https://sumbananpickleclub.github.io/**`
     (and `https://sumbananpickleclub.github.io/sumbananhampakers.github.io/**` if you still use the long link)
5. Make the Google account an admin (it must sign in once first, or you can run it before if the email already exists):
   ```sql
   insert into public.admins (user_id, name)
   select id, 'Name' from auth.users where lower(email) = lower('someone@gmail.com')
   on conflict (user_id) do nothing;
   ```
   If someone signs in with Google but isn't an admin yet, the login page shows their email so you know what to add.
