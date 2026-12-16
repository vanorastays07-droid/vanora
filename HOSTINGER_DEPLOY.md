# Deploying Vanora Stays on Hostinger

Vanora Stays supports **two Hostinger hosting setups** depending on your plan.

---

## Option A: Hostinger Node.js Web App or VPS (Full-Stack — Recommended)
Use this option on **Hostinger Business / Cloud Node.js Web Apps** or **Hostinger VPS** to run both the React frontend and the Express API (`/api/bookings/quote`, Razorpay test payments, WhatsApp/Email notifications, and webhooks).

1. **Upload the project** (excluding `node_modules` and `dist`, or connect via Git in hPanel).
2. **Select Node.js 20 or Node.js 22** in Hostinger hPanel.
3. **Build Command**:
   ```bash
   npm install && npm run build
   ```
   This builds:
   - Frontend static files into `dist/`
   - Production Express server into `dist/server.js`
4. **Start Command / Entry File**:
   - Entry file: `dist/server.js` (or Start Command: `npm run start:hostinger`)
   - If Hostinger runs `npm start`, set `NODE_ENV=production` in Environment Variables.
5. **Environment Variables** (in Hostinger hPanel → Environment Variables, or `.env` on VPS — see `.env.example`):
   - `NODE_ENV=production`
   - `APP_URL=https://stayvanora.com`
   - `OWNER_EMAIL=smathur072002@gmail.com`
   - `BOOKING_SIGNING_SECRET=<long-random-string>`
   - `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` (optional test keys `rzp_test_*`)
   - `ALLOW_LIVE_PAYMENTS=false`
6. **Verify health**: Visit `https://stayvanora.com/api/health` → should return `{"status":"ok","service":"vanora-stays-api",...}`.

---

## Option B: Hostinger Shared Web Hosting (`public_html` Static Upload)
If your Hostinger plan only supports static files (`public_html/`) without Node.js:
1. Run locally:
   ```bash
   npm install
   npm run build
   ```
2. Upload **everything inside the `dist/` folder** (including the hidden `.htaccess` file, `index.html`, `assets/`, and `src/assets/`) directly into `public_html/` via Hostinger File Manager or FTP.
3. Note: Manual payment + screenshot upload, stay requests, Firestore reviews, calendar, chat, and Admin Dashboard work via Firebase. Server-only Razorpay online card/UPI order creation and webhooks require Option A (Node.js).

---

## Required Final Step: Authorize Your Hostinger Domain in Firebase
For Google Sign-In (`/book`, `/my-bookings`, `/admin`, `/properties/...` reviews) to work on your Hostinger domain:
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Click **Add domain** and add:
   - `stayvanora.com`
   - `www.stayvanora.com`
   - (Plus any temporary `*.hostingersite.com` preview domain you test with.)
