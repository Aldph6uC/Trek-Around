const path = require('path');
const fs = require('fs');
require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const initSqlJs = require('sql.js');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'instance');
const DB_FILE = path.join(DATA_DIR, 'trekaround.sqlite');
const SESSION_SECRET = process.env.SESSION_SECRET || 'development-only-change-this-session-secret';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@trekaround.demo').toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'TrekAdmin!2026';
let db;

function saveDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
}
function run(sql, params = []) { db.run(sql, params); saveDb(); }
function one(sql, params = []) { const stmt = db.prepare(sql, params); const row = stmt.step() ? stmt.getAsObject() : null; stmt.free(); return row; }
function many(sql, params = []) { const stmt = db.prepare(sql, params); const rows = []; while (stmt.step()) rows.push(stmt.getAsObject()); stmt.free(); return rows; }
function id(prefix) { return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`; }
function fail(res, status, message) { return res.status(status).json({ error: message }); }
function requireAuth(req, res, next) { if (!req.session.user) return fail(res, 401, 'Please sign in to continue.'); next(); }
function requireAdmin(req, res, next) { if (!req.session.user || req.session.user.role !== 'admin') return fail(res, 403, 'Administrator access is required.'); next(); }
function validText(value, min, max) { return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max; }
function publicUser(user) { if (!user) return null; return { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, createdAt: user.created_at }; }

async function start() {
  const SQL = await initSqlJs();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = fs.existsSync(DB_FILE) ? new SQL.Database(new Uint8Array(fs.readFileSync(DB_FILE))) : new SQL.Database();
  db.run(`PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS packages (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, duration TEXT NOT NULL, difficulty TEXT NOT NULL, location TEXT NOT NULL, price INTEGER NOT NULL, image TEXT NOT NULL, available INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), package_id TEXT NOT NULL, package_name TEXT NOT NULL, participants INTEGER NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Pending payment', created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id), user_id TEXT NOT NULL REFERENCES users(id), method TEXT NOT NULL, provider TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);`);
  if (!one('SELECT id FROM users WHERE email = ?', [ADMIN_EMAIL])) {
    run('INSERT INTO users (id,name,email,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?,?)', ['USR-ADMIN', 'Trek Around Admin', ADMIN_EMAIL, '', await bcrypt.hash(ADMIN_PASSWORD, 12), 'admin', new Date().toISOString()]);
  }
  const packageCount = one('SELECT COUNT(*) AS count FROM packages').count;
  if (!packageCount) {
    const seed = [
      ['PKG-TREK', 'Mountain Trekking', 'Trekking', 'A guided mountain trail through granite cliffs and scenic valley views.', '5 Hours', 'Moderate', 'Western Ghats', 1999, 'img.png/Trekking03.avif'],
      ['PKG-CAMP', 'Forest Camping', 'Camping', 'A night under the stars with guided nature walks and campfire activities.', '2 Days', 'Easy', 'Forest Area', 1499, 'img.png/Camping01.jpg'],
      ['PKG-CLIMB', 'Hill Climbing', 'Climbing', 'Learn climbing and rappelling with trained guides on natural rock faces.', '5 Hours', 'Moderate', 'Granite Cliffs', 2499, 'img.png/Climping03.jpg'],
      ['PKG-RAFT', 'River Rafting', 'Rafting', 'Navigate exciting rapids and enjoy a guided river adventure.', '4 Hours', 'Moderate', 'Mountain River', 1999, 'img.png/Rafting03.jpg']
    ];
    for (const p of seed) run('INSERT INTO packages (id,name,category,description,duration,difficulty,location,price,image,available,created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?)', [...p, new Date().toISOString()]);
  }
  run('UPDATE packages SET image = ? WHERE id = ?', ['img.png/Trekking03.avif', 'PKG-TREK']);
  run('UPDATE packages SET image = ? WHERE id = ?', ['img.png/Climping03.jpg', 'PKG-CLIMB']);
  run('UPDATE packages SET image = ? WHERE id = ?', ['img.png/Rafting03.jpg', 'PKG-RAFT']);
  saveDb();

  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '50kb' }));
  app.use(session({ name: 'trekaround.sid', secret: SESSION_SECRET, resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 } }));

  app.get('/api/session', (req, res) => res.json({ user: req.session.user || null }));
  app.post('/api/register', (req, res) => {
    const { name, email, phone, password } = req.body || {};
    if (!validText(name, 2, 80) || !validText(email, 3, 254) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !validText(phone, 7, 20) || !/^\+?[0-9 ()-]{7,20}$/.test(phone) || !validText(password, 10, 128)) return fail(res, 400, 'Enter a name, valid email and phone number, and a password of at least 10 characters.');
    const normalizedEmail = email.trim().toLowerCase();
    if (one('SELECT id FROM users WHERE email = ?', [normalizedEmail])) return fail(res, 409, 'An account with that email already exists.');
    const user = { id: id('USR'), name: name.trim(), email: normalizedEmail, phone: phone.trim(), role: 'customer', created_at: new Date().toISOString() };
    bcrypt.hash(password, 12).then(hash => {
      run('INSERT INTO users (id,name,email,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?,?)', [user.id, user.name, user.email, user.phone, hash, user.role, user.created_at]);
      req.session.regenerate(err => { if (err) return fail(res, 500, 'Could not start your session.'); req.session.user = publicUser(user); res.status(201).json({ user: req.session.user }); });
    }).catch(() => fail(res, 500, 'Could not create your account.'));
  });
  app.post('/api/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    const { email, password } = req.body || {};
    if (!validText(email, 3, 254) || !validText(password, 1, 128)) return fail(res, 400, 'Enter your email and password.');
    const user = one('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return fail(res, 401, 'Email or password is incorrect.');
    req.session.regenerate(err => { if (err) return fail(res, 500, 'Could not start your session.'); req.session.user = publicUser(user); res.json({ user: req.session.user }); });
  });
  app.post('/api/logout', (req, res) => req.session.destroy(() => { res.clearCookie('trekaround.sid'); res.json({ ok: true }); }));

  app.get('/api/packages', (_req, res) => res.json(many('SELECT * FROM packages ORDER BY created_at DESC').map(p => ({ ...p, available: Boolean(p.available) }))));
  app.get('/api/packages/:id', (req, res) => { const p = one('SELECT * FROM packages WHERE id = ?', [req.params.id]); return p ? res.json({ ...p, available: Boolean(p.available) }) : fail(res, 404, 'Package not found.'); });
  app.post('/api/packages', requireAdmin, (req, res) => {
    const { name, category, description, duration, difficulty, location, price, image, available } = req.body || {};
    if (!validText(name, 2, 100) || !validText(category, 2, 40) || !validText(description, 10, 700) || !validText(duration, 2, 40) || !validText(difficulty, 2, 40) || !validText(location, 2, 100) || !Number.isInteger(Number(price)) || Number(price) < 1 || Number(price) > 10000000 || !validText(image, 1, 300)) return fail(res, 400, 'Complete all package fields with valid values.');
    const packageId = id('PKG');
    run('INSERT INTO packages (id,name,category,description,duration,difficulty,location,price,image,available,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [packageId, name.trim(), category.trim(), description.trim(), duration.trim(), difficulty.trim(), location.trim(), Number(price), image.trim(), available === false ? 0 : 1, new Date().toISOString()]);
    res.status(201).json({ id: packageId });
  });
  app.put('/api/packages/:id', requireAdmin, (req, res) => {
    const { name, category, description, duration, difficulty, location, price, image, available } = req.body || {};
    if (!validText(name, 2, 100) || !validText(category, 2, 40) || !validText(description, 10, 700) || !validText(duration, 2, 40) || !validText(difficulty, 2, 40) || !validText(location, 2, 100) || !Number.isInteger(Number(price)) || Number(price) < 1 || !validText(image, 1, 300)) return fail(res, 400, 'Complete all package fields with valid values.');
    if (!one('SELECT id FROM packages WHERE id = ?', [req.params.id])) return fail(res, 404, 'Package not found.');
    run('UPDATE packages SET name=?,category=?,description=?,duration=?,difficulty=?,location=?,price=?,image=?,available=? WHERE id=?', [name.trim(), category.trim(), description.trim(), duration.trim(), difficulty.trim(), location.trim(), Number(price), image.trim(), available === false ? 0 : 1, req.params.id]); res.json({ ok: true });
  });
  app.delete('/api/packages/:id', requireAdmin, (req, res) => { if (!one('SELECT id FROM packages WHERE id=?', [req.params.id])) return fail(res, 404, 'Package not found.'); run('DELETE FROM packages WHERE id=?', [req.params.id]); res.json({ ok: true }); });

  app.get('/api/users', requireAdmin, (_req, res) => res.json(many("SELECT id,name,email,phone,role,created_at FROM users WHERE role='customer' ORDER BY created_at DESC")));
  app.delete('/api/users/:id', requireAdmin, (req, res) => { const u = one("SELECT id FROM users WHERE id=? AND role='customer'", [req.params.id]); if (!u) return fail(res, 404, 'Customer not found.'); run('DELETE FROM payments WHERE user_id=?', [u.id]); run('DELETE FROM bookings WHERE user_id=?', [u.id]); run('DELETE FROM users WHERE id=?', [u.id]); res.json({ ok: true }); });

  app.post('/api/bookings', requireAuth, (req, res) => {
    const packageId = String(req.body?.packageId || ''); const participants = Number(req.body?.participants);
    if (!Number.isInteger(participants) || participants < 1 || participants > 20) return fail(res, 400, 'Choose between 1 and 20 participants.');
    const p = one('SELECT * FROM packages WHERE id=? AND available=1', [packageId]); if (!p) return fail(res, 404, 'This package is not currently available.');
    const bookingId = id('BK'); const amount = p.price * participants;
    run('INSERT INTO bookings (id,user_id,package_id,package_name,participants,amount,status,created_at) VALUES (?,?,?,?,?,?,?,?)', [bookingId, req.session.user.id, p.id, p.name, participants, amount, 'Pending payment', new Date().toISOString()]);
    res.status(201).json({ id: bookingId, amount });
  });
  app.get('/api/bookings', requireAdmin, (_req, res) => res.json(many('SELECT b.*,u.name AS customer_name,u.email AS customer_email FROM bookings b JOIN users u ON u.id=b.user_id ORDER BY b.created_at DESC')));
  app.get('/api/bookings/:id', requireAuth, (req, res) => {
    const b = one('SELECT b.*,u.name AS customer_name,u.email AS customer_email FROM bookings b JOIN users u ON u.id=b.user_id WHERE b.id=?', [req.params.id]);
    if (!b || (req.session.user.role !== 'admin' && b.user_id !== req.session.user.id)) return fail(res, 404, 'Booking not found.');
    res.json({ ...b, payment: one('SELECT id,method,provider,amount,status,created_at FROM payments WHERE booking_id=?', [b.id]) });
  });
  app.patch('/api/bookings/:id', requireAdmin, (req, res) => { const status = req.body?.status; if (!['Confirmed', 'Pending payment', 'Cancelled'].includes(status)) return fail(res, 400, 'Invalid booking status.'); if (!one('SELECT id FROM bookings WHERE id=?', [req.params.id])) return fail(res, 404, 'Booking not found.'); run('UPDATE bookings SET status=? WHERE id=?', [status, req.params.id]); res.json({ ok: true }); });
  app.post('/api/bookings/:id/demo-payment', requireAuth, (req, res) => {
    const b = one('SELECT * FROM bookings WHERE id=?', [req.params.id]); if (!b || (req.session.user.role !== 'admin' && b.user_id !== req.session.user.id)) return fail(res, 404, 'Booking not found.');
    if (b.status === 'Cancelled') return fail(res, 409, 'This booking has been cancelled.');
    if (one('SELECT id FROM payments WHERE booking_id=?', [b.id])) return fail(res, 409, 'A payment has already been recorded for this booking.');
    const method = req.body?.method === 'UPI' ? 'UPI (demo)' : '';
    const provider = ['Google Pay', 'PhonePe', 'Paytm'].includes(req.body?.provider) ? req.body.provider : '';
    if (!method || !provider) return fail(res, 400, 'Choose a supported demo UPI app.');
    run('INSERT INTO payments (id,booking_id,user_id,method,provider,amount,status,created_at) VALUES (?,?,?,?,?,?,?,?)', [id('PAY'), b.id, b.user_id, method, provider, b.amount, 'Demo paid (not real money)', new Date().toISOString()]);
    run('UPDATE bookings SET status=? WHERE id=?', ['Confirmed', b.id]); res.json({ ok: true, status: 'Demo paid (not real money)' });
  });
  app.get('/api/payments', requireAdmin, (_req, res) => res.json(many('SELECT p.*,u.name AS customer_name,u.email AS customer_email FROM payments p JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC')));
  app.get('/api/reports', requireAdmin, (_req, res) => {
    const stats = { users: one("SELECT COUNT(*) AS n FROM users WHERE role='customer'").n, packages: one('SELECT COUNT(*) AS n FROM packages').n, availablePackages: one('SELECT COUNT(*) AS n FROM packages WHERE available=1').n, bookings: one('SELECT COUNT(*) AS n FROM bookings').n, confirmed: one("SELECT COUNT(*) AS n FROM bookings WHERE status='Confirmed'").n, pending: one("SELECT COUNT(*) AS n FROM bookings WHERE status='Pending payment'").n, payments: one('SELECT COUNT(*) AS n FROM payments').n, demoRevenue: one("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE status LIKE 'Demo paid%'").n };
    const popular = many('SELECT package_name AS name,COUNT(*) AS bookings FROM bookings GROUP BY package_id,package_name ORDER BY bookings DESC LIMIT 5');
    res.json({ stats, popular });
  });

  app.use((req, res, next) => {
    if (/^\/(?:server\.js|package(?:-lock)?\.json|README\.md|instance|node_modules|\.git)(?:\/|$)/i.test(req.path)) return res.sendStatus(404);
    next();
  });
  app.use(express.static(ROOT, { dotfiles: 'deny', extensions: ['html'] }));
  app.use((err, _req, res, _next) => {
    console.error(err);
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
    res.status(status).json({ error: status < 500 ? 'The request could not be processed.' : 'Unexpected server error.' });
  });
  app.listen(PORT, () => console.log(`Trek Around is running at http://localhost:${PORT}`));
}
start().catch(error => { console.error('Unable to start Trek Around:', error); process.exit(1); });
