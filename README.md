# Trek Around

A small full-stack trekking booking demo that keeps the existing Trek Around HTML pages, CSS, branding, and image assets while adding a persistent Node.js/SQLite backend.

## Requirements

- Node.js 20 or newer and npm
- Visual Studio Code (optional)

## Install and run

1. Open this project folder in VS Code.
2. In the integrated PowerShell terminal, run `npm install`.
3. Copy the environment template with `Copy-Item .env.example .env`. Then set a long, unique `SESSION_SECRET` and a private `ADMIN_PASSWORD`. Never commit `.env`.
4. Start with `npm run dev` (auto-restarts on server changes) or `npm start`.
5. Open `http://localhost:3000` in a browser. Do not open the HTML pages directly as `file://`; the API and session require the Node server.

If PowerShell prevents the `Copy-Item` command, copy `.env.example` to `.env` through File Explorer or VS Code, then edit `.env`.

### Default local administrator

When no environment variables are set, the development seed administrator is `admin@trekaround.demo` with password `TrekAdmin!2026`. Change these before using the app beyond local development. If the administrator account was initialized in the database, changing the environment password does not change the existing database password; delete `instance/trekaround.sqlite` to re-seed the local database (this also erases all app data).

## Customer flow

1. Register at `Register.html` with name, email, phone, and a password of at least 10 characters.
2. Browse adventures; select a package and participant count.
3. Sign in if prompted, then continue to the payment page.
4. Choose a demo UPI app and submit. The app creates a clearly labelled **demo** payment record. No UPI ID, card, bank details, or money are collected.
5. Review the booking reference, amount, payment method, and status on `PaymentReview.html`.

## Admin flow

1. Sign in at `index.html` using the administrator credentials.
2. Use the sidebar to see dashboard statistics, registered users, packages, bookings, payments, and reports.
3. Add, edit, enable/disable, or delete packages under Manage Packages. Customer package cards and detail pages read the same API data.
4. Change booking status in Manage Bookings. A completed demo payment marks its booking Confirmed.
5. Demo payment amounts in reports are **not real revenue**.

## Storage and security notes

- SQLite data is stored in `instance/trekaround.sqlite`; it is excluded from static serving and git.
- Passwords are bcrypt-hashed. Browser storage is not used for credentials, booking records, payment data, or session tokens; authentication uses an HttpOnly session cookie.
- Payment transactions are demonstration records only. Do not treat them as payment verification or production payment processing.
- The built-in Express MemoryStore and default dev credentials are for local learning/testing only. For production, use a managed session store, HTTPS, a strong secret, and a legitimate payment provider with server-side verification.
- Package images should be paths to existing image assets under `img.png/`.

## Validation checklist

- Register a new customer; sign out and sign in again.
- Sign in as admin and confirm the new customer appears in Manage Users.
- Add or edit a package and open Adventures in a customer session to verify its listing and detail data; then delete it and verify it disappears.
- Book a package with multiple participants; verify the total amount and booking appear in Manage Bookings.
- Record a demo UPI payment; confirm the review page, payment table, booking status, and report totals update.
- Search the users, bookings, and payments tables; update a booking status; refresh to verify persistence.
- Restart the server and verify records remain in SQLite.
