# Deploying Vanora Stays on Hostinger

Vanora Stays includes **two independent admin systems** and supports **two Hostinger hosting setups**:
- **Existing Owner Admin** (`/admin`) — Firebase Google Sign-In for properties, bookings, calendar locks, payments, chat, reviews, and owner settings.
- **Separate Team Admin Portal** (`/team-admin/login` & `/team-admin`) — Independent username/email + password login, Super Admin team controls, AI Blog Studio (OpenAI API), approval & scheduled publishing, and public **Journal** (`/blog` & `/blog/:slug`).

---

## Option A: Hostinger Node.js Web App or VPS (Full-Stack — Recommended)
Choose **Hostinger Business / Cloud Node.js Web Apps** or **Hostinger VPS** to enable every feature, including the separate Team Admin Portal, AI Blog Studio, scheduled blog publishing, dynamic sitemap, Razorpay test mode, and server-side notifications.

1. **Upload the project** (excluding `node_modules`, `dist`, and `data`, or connect via Git in hPanel).
2. **Select Node.js 20 or Node.js 22** in Hostinger hPanel.
3. **Build Command**:
   ```bash
   npm install && npm run build
   ```
   This builds:
   - Frontend static files into `dist/` (including `.htaccess`, `robots.txt`, `sitemap.xml`, and property photos)
   - Production Express server into `dist/server.js`
4. **Start Command / Entry File**:
   - Entry file: `dist/server.js` (or Start Command: `npm run start:hostinger`)
   - Set `NODE_ENV=production` in Environment Variables.
5. **Environment Variables** (in Hostinger hPanel → Environment Variables, or `.env` on VPS — see `.env.example`):

   **Core & Owner Admin:**
   - `NODE_ENV=production`
   - `HOSTINGER=true`
   - `PORT=3000` (use the port assigned by Hostinger if provided)
   - `APP_URL=https://stayvanora.com`
   - `OWNER_EMAIL=smathur072002@gmail.com`
   - `BOOKING_SIGNING_SECRET=<long-random-secret>`

   **Separate Team Admin Portal & AI Blog Studio:**
   - `OPENAI_API_KEY=<your-openai-api-key>` (server-side only; enables AI Blog Studio generation)
   - `OPENAI_MODEL=gpt-4o-mini` (optional)
   - `TEAM_SUPER_ADMIN_EMAIL=<email>` (optional; overrides first-run web setup if password is also set)
   - `TEAM_SUPER_ADMIN_USERNAME=team-super-admin` (optional)
   - `TEAM_SUPER_ADMIN_PASSWORD=<strong-10+-char-password>` (optional; leave blank to use one-time setup at `/team-admin/login`)
   - `TEAM_PORTAL_DATA_PATH=<absolute-path-outside-app-folder>` (optional; defaults to `../data/vanora-team-portal.json` if started from `dist/`, or `./data/vanora-team-portal.json` from project root)

   **Payments & Notifications (Optional / Server-side only):**
   - `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` (test keys `rzp_test_*`)
   - `RAZORPAY_WEBHOOK_SECRET`
   - `ALLOW_LIVE_PAYMENTS=false`
   - `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION=v21.0`
   - `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM` (enables automatic Team Portal invite & password-reset emails; otherwise copyable links are shown in the portal)
   - `SMS_PROVIDER_URL`, `SMS_API_KEY`

6. **Back up the `data/` directory**: Team accounts, permissions, activity logs, and blog articles are stored inside `data/vanora-team-portal.json` (outside `dist/` so rebuilds will not overwrite it). Keep `data/` excluded from Git and include it in your Hostinger backups.
7. **Verify after deploy**:
   - `https://stayvanora.com/api/health` → `{"status":"ok","service":"vanora-stays-api",...}`
   - `https://stayvanora.com/server.js` → `404 Not found` (protected)
   - `https://stayvanora.com/admin` → Existing Owner Admin login
   - `https://stayvanora.com/team-admin/login` → Separate Team Admin setup/login
   - `https://stayvanora.com/blog` → Public Journal

---

## Option B: Hostinger Shared Web Hosting (`public_html` Static Upload)
If your Hostinger plan only hosts static files (`public_html/`) without Node.js:
1. Run locally:
   ```bash
   npm install
   npm run build
   ```
2. Upload **the contents of `dist/`** (including hidden `.htaccess`, `index.html`, `robots.txt`, `sitemap.xml`, `assets/`, and `src/assets/`) into `public_html/`.
   - **Tip**: You do **not** need to upload `dist/server.js` on static Shared Hosting (and `.htaccess` blocks direct access to it automatically if uploaded).

### Feature Comparison by Hostinger Plan
| Feature | Node.js Web App / VPS (Option A) | Shared Static Hosting (Option B) |
| --- | --- | --- |
| Public Website, Properties & Photos | Yes | Yes |
| Bookings, Manual Payments & Screenshot Upload | Yes | Yes (via Firebase) |
| Fast Chat, Reviews & Owner Admin (`/admin`) | Yes | Yes (via Firebase) |
| Razorpay Online Test Orders & Webhooks | Yes | No (falls back to manual payment) |
| Separate Team Admin Portal (`/team-admin`) | Yes | No (requires Node.js backend) |
| AI Blog Studio (OpenAI) & Scheduled Publishing | Yes | No (requires Node.js backend) |
| Public Blog / Journal (`/blog`) | Yes | Empty shell without Node.js API |

---

## Required Final Step: Authorize Your Hostinger Domain in Firebase
For Google Sign-In (`/book`, `/my-bookings`, `/admin`, `/properties/...` reviews) to work on your Hostinger domain:
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Click **Add domain** and add:
   - `stayvanora.com`
   - `www.stayvanora.com`
   - Any temporary `*.hostingersite.com` preview domain you test with.
