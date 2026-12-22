const money = value => `₹${Number(value || 0).toLocaleString('en-IN')}`;
const api = async (url, options = {}) => {
  const response = await fetch(url, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
  return data;
};
const showMessage = (target, text, isError = true) => { if (!target) return; target.textContent = text; target.hidden = false; target.className = `form-message ${isError ? 'error' : 'success'}`; };
const safeImage = value => /^img\.png\/[\w .()-]+\.(?:jpg|jpeg|png|webp|avif)$/i.test(value || '') ? value : 'img.png/Trekking.jpg';

async function updateNav() {
  const { user } = await api('/api/session');
  document.querySelectorAll('[data-auth-name]').forEach(node => { node.textContent = user ? user.name : ''; });
  document.querySelectorAll('[data-login]').forEach(link => { link.hidden = Boolean(user); });
  document.querySelectorAll('[data-logout]').forEach(link => { link.hidden = !user; link.addEventListener('click', async event => { event.preventDefault(); await api('/api/logout', { method: 'POST' }); location.href = 'index.html'; }); });
  return user;
}

async function setupLogin() {
  const form = document.querySelector('#loginForm'); if (!form) return;
  const requested = new URLSearchParams(location.search).get('next');
  const registerLink = document.querySelector('a[href="Register.html"]');
  if (requested && registerLink) registerLink.href = `Register.html?next=${encodeURIComponent(requested)}`;
  form.addEventListener('submit', async event => {
    event.preventDefault(); const message = form.querySelector('[data-message]');
    try {
      const result = await api('/api/login', { method: 'POST', body: JSON.stringify({ email: form.elements.email.value, password: form.elements.password.value }) });
      if (result.user.role === 'admin') location.href = 'Admin.html';
      else if (requested) { const target = new URL(requested, location.origin); location.href = target.origin === location.origin && /\/(?:trekking|Camping|Rafting|Climbing)\.html$/.test(target.pathname) ? target.href : 'home.html'; }
      else location.href = 'home.html';
    }
    catch (error) { showMessage(message, error.message); }
  });
}
async function setupRegistration() {
  const form = document.querySelector('#registerForm'); if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault(); const message = form.querySelector('[data-message]');
    if (form.elements.password.value !== form.elements.confirmPassword.value) return showMessage(message, 'Passwords do not match.');
    try {
      await api('/api/register', { method: 'POST', body: JSON.stringify({ name: form.elements.name.value, email: form.elements.email.value, phone: form.elements.phone.value, password: form.elements.password.value }) });
      const requested = new URLSearchParams(location.search).get('next');
      const target = requested ? new URL(requested, location.origin) : null;
      location.href = target && target.origin === location.origin && /\/(?:trekking|Camping|Rafting|Climbing)\.html$/.test(target.pathname) ? target.href : 'home.html';
    }
    catch (error) { showMessage(message, error.message); }
  });
}

async function setupPackageCards() {
  const grid = document.querySelector('[data-package-grid]'); if (!grid) return;
  try {
    const packages = await api('/api/packages'); grid.replaceChildren();
    const available = packages.filter(p => p.available);
    if (!available.length) { grid.textContent = 'No packages are available right now.'; return; }
    available.forEach(p => {
      const a = document.createElement('a'); a.className = 'card package-card'; a.href = `${detailPage(p.category)}?id=${encodeURIComponent(p.id)}`;
      const img = document.createElement('img'); img.src = safeImage(p.image); img.alt = p.name;
      const body = document.createElement('div'); body.className = 'package-card-content';
      const category = document.createElement('span'); category.className = 'package-category'; category.textContent = p.category;
      const title = document.createElement('h2'); title.textContent = p.name;
      const description = document.createElement('p'); description.textContent = p.description;
      const price = document.createElement('strong'); price.textContent = `${money(p.price)} / person`;
      body.append(category, title, description, price); a.append(img, body); grid.append(a);
    });
  } catch (error) { showMessage(document.querySelector('[data-message]'), error.message); }
}
function detailPage(category) { return ({ Trekking: 'trekking.html', Camping: 'Camping.html', Rafting: 'Rafting.html', Climbing: 'Climbing.html' })[category] || 'trekking.html'; }
async function setupPackageDetail(user) {
  const section = document.querySelector('[data-package-detail]'); if (!section) return;
  const id = new URLSearchParams(location.search).get('id'); const category = section.dataset.packageDetail;
  try {
    const packages = await api('/api/packages'); const p = (id ? packages.find(x => x.id === id) : packages.find(x => x.category.toLowerCase() === category.toLowerCase())) || packages.find(x => x.category.toLowerCase() === category.toLowerCase());
    if (!p || !p.available) { document.querySelector('.details-container')?.remove(); section.innerHTML = '<div class="hero-content"><h1>Package unavailable</h1><p>This adventure is no longer available.</p><a class="book-btn" href="adventures.html">Browse packages</a></div>'; return; }
    document.title = `${p.name} - Trek Around`;
    const title = document.querySelector('[data-package-name]'); if (title) title.textContent = p.name;
    const desc = document.querySelectorAll('[data-package-description]'); desc.forEach(node => node.textContent = p.description);
    const price = document.querySelector('[data-package-price]'); if (price) price.textContent = money(p.price);
    const duration = document.querySelector('[data-package-duration]'); if (duration) duration.textContent = p.duration;
    const difficulty = document.querySelector('[data-package-difficulty]'); if (difficulty) difficulty.textContent = p.difficulty;
    const locationNode = document.querySelector('[data-package-location]'); if (locationNode) locationNode.textContent = p.location;
    const hero = document.querySelector('.package-hero'); if (hero) hero.style.backgroundImage = `url("${safeImage(p.image)}")`;
    const form = document.querySelector('#bookingForm');
    if (form) {
      const requestedPeople = Number(new URLSearchParams(location.search).get('participants'));
      if (requestedPeople >= 1 && requestedPeople <= 20) form.elements.participants.value = requestedPeople;
      form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!user) { const next = `${location.pathname}${location.search}${location.search ? '&' : '?'}participants=${encodeURIComponent(form.elements.participants.value)}`; location.href = `index.html?next=${encodeURIComponent(next)}`; return; }
      try { const booking = await api('/api/bookings', { method: 'POST', body: JSON.stringify({ packageId: p.id, participants: Number(form.elements.participants.value) }) }); location.href = `Payment.html?booking=${encodeURIComponent(booking.id)}`; }
      catch (error) { showMessage(form.querySelector('[data-message]'), error.message); }
      });
    }
  } catch (error) { showMessage(section.querySelector('[data-message]'), error.message); }
}
async function setupPayment() {
  const form = document.querySelector('#paymentForm'); if (!form) return;
  const bookingId = new URLSearchParams(location.search).get('booking');
  if (!bookingId) { showMessage(form.querySelector('[data-message]'), 'No booking selected. Choose a package first.'); form.querySelector('button').disabled = true; return; }
  let booking;
  try { booking = await api(`/api/bookings/${encodeURIComponent(bookingId)}`); }
  catch (error) { showMessage(form.querySelector('[data-message]'), error.message); form.querySelector('button').disabled = true; return; }
  document.querySelector('[data-booking-id]').textContent = booking.id;
  document.querySelector('[data-payment-package]').textContent = booking.package_name;
  document.querySelector('[data-payment-people]').textContent = booking.participants;
  document.querySelector('[data-payment-amount]').textContent = money(booking.amount);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    try { await api(`/api/bookings/${encodeURIComponent(booking.id)}/demo-payment`, { method: 'POST', body: JSON.stringify({ method: 'UPI', provider: form.elements.provider.value }) }); location.href = `PaymentReview.html?booking=${encodeURIComponent(booking.id)}`; }
    catch (error) { showMessage(form.querySelector('[data-message]'), error.message); }
  });
}
async function setupReview() {
  const panel = document.querySelector('[data-review]'); if (!panel) return;
  const id = new URLSearchParams(location.search).get('booking');
  if (!id) { showMessage(panel, 'No booking reference was provided.'); return; }
  try {
    const b = await api(`/api/bookings/${encodeURIComponent(id)}`); const p = b.payment;
    const values = { 'booking-id': b.id, 'package-name': b.package_name, 'booking-date': new Date(b.created_at).toLocaleString(), participants: b.participants, 'payment-method': p?.method || 'Not paid', 'upi-app': p?.provider || '—', 'total-amount': money(b.amount), status: p?.status || b.status };
    Object.entries(values).forEach(([key, value]) => { const node = panel.querySelector(`[data-review-${key}]`); if (node) node.textContent = value; });
  } catch (error) { showMessage(panel, error.message); }
}
(async function init() {
  let user = null; try { user = await updateNav(); } catch { /* API unavailable: individual forms show their own errors. */ }
  await setupLogin(); await setupRegistration(); await setupPackageCards(); await setupPackageDetail(user); await setupPayment(); await setupReview();
})();
