const adminApi = async (url, options = {}) => {
  const response = await fetch(url, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
};
const adminMoney = value => `₹${Number(value || 0).toLocaleString('en-IN')}`;
const adminEscape = value => String(value ?? '');
const adminPage = document.body.dataset.adminPage;
const notify = (text, error = false) => { const node = document.querySelector('[data-notice]'); if (node) { node.textContent = text; node.hidden = false; node.className = `notice ${error ? 'error' : 'success'}`; } };
const td = (row, value) => { const cell = document.createElement('td'); cell.textContent = adminEscape(value); row.append(cell); return cell; };
const setStats = (values) => Object.entries(values).forEach(([key, value]) => { const el = document.querySelector(`[data-stat="${key}"]`); if (el) el.textContent = value; });
function tableRow(table, values) { const row = table.insertRow(); values.forEach(value => td(row, value)); return row; }
function addSearch(table) { const input = document.querySelector('[data-search]'); if (!input) return; input.oninput = () => { const q = input.value.toLowerCase(); [...table.tBodies[0].rows].forEach(row => row.hidden = !row.innerText.toLowerCase().includes(q)); }; }
function statusPill(status) { const span = document.createElement('span'); span.className = `status ${status === 'Confirmed' || status.startsWith('Demo paid') ? 'confirmed' : status === 'Cancelled' ? 'cancelled' : 'pending'}`; span.textContent = status; return span; }
async function checkAdmin() {
  const { user } = await adminApi('/api/session');
  if (!user || user.role !== 'admin') { location.href = 'index.html'; return false; }
  document.querySelectorAll('[data-admin-name]').forEach(node => node.textContent = user.name);
  document.querySelectorAll('[data-admin-logout]').forEach(link => link.addEventListener('click', async event => { event.preventDefault(); await adminApi('/api/logout', { method: 'POST' }); location.href = 'index.html'; }));
  return true;
}
async function dashboard() {
  const [users, packages, bookings, report] = await Promise.all([adminApi('/api/users'), adminApi('/api/packages'), adminApi('/api/bookings'), adminApi('/api/reports')]);
  setStats({ users: users.length, bookings: bookings.length, packages: packages.length, revenue: adminMoney(report.stats.demoRevenue) });
  const body = document.querySelector('[data-recent-bookings]');
  bookings.slice(0, 7).forEach(b => { const row = tableRow(body, [b.id, b.customer_name, b.package_name, adminMoney(b.amount)]); const cell = row.insertCell(); cell.append(statusPill(b.status)); });
  if (!body.rows.length) { const row = body.insertRow(); const cell = row.insertCell(); cell.colSpan = 5; cell.textContent = 'No bookings yet.'; }
}
async function usersPage() {
  const users = await adminApi('/api/users'); const body = document.querySelector('[data-users]'); body.replaceChildren();
  setStats({ users: users.length, active: users.length, new: users.filter(u => Date.now() - new Date(u.created_at).getTime() < 30 * 86400000).length });
  users.forEach(user => { const row = tableRow(body, [user.id, user.name, user.email, user.phone || '—', new Date(user.created_at).toLocaleDateString()]); const action = row.insertCell(); const button = document.createElement('button'); button.className = 'btn btn-danger'; button.textContent = 'Delete'; button.addEventListener('click', async () => { if (!confirm(`Delete customer ${user.name}? Their bookings and demo payment records will also be removed.`)) return; try { await adminApi(`/api/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' }); await usersPage(); } catch (e) { notify(e.message, true); } }); action.append(button); });
  if (!users.length) tableRow(body, ['No registered customers yet.', '', '', '', '']); addSearch(document.querySelector('table'));
}
function packageDialog(existing = {}) {
  const dialog = document.querySelector('#packageDialog'); const form = dialog.querySelector('form'); form.reset();
  for (const [key, value] of Object.entries(existing)) { const input = form.elements.namedItem(key); if (input) input.value = value; }
  form.elements.available.checked = existing.available !== false;
  dialog.querySelector('[data-dialog-title]').textContent = existing.id ? 'Edit package' : 'Add trekking package';
  dialog.showModal();
  form.onsubmit = async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(form)); data.price = Number(data.price); data.available = form.elements.available.checked; try { await adminApi(existing.id ? `/api/packages/${encodeURIComponent(existing.id)}` : '/api/packages', { method: existing.id ? 'PUT' : 'POST', body: JSON.stringify(data) }); dialog.close(); await packagesPage(); notify(existing.id ? 'Package updated.' : 'Package added.'); } catch (e) { notify(e.message, true); } };
}
async function packagesPage() {
  const packages = await adminApi('/api/packages'); const body = document.querySelector('[data-packages]'); body.replaceChildren();
  setStats({ packages: packages.length, available: packages.filter(p => p.available).length, unavailable: packages.filter(p => !p.available).length });
  packages.forEach(p => { const row = tableRow(body, [p.id, p.name, p.category, adminMoney(p.price), p.duration]); const status = row.insertCell(); status.append(statusPill(p.available ? 'Available' : 'Unavailable')); const actions = row.insertCell(); const edit = document.createElement('button'); edit.className = 'btn'; edit.textContent = 'Edit'; edit.addEventListener('click', () => packageDialog(p)); const remove = document.createElement('button'); remove.className = 'btn btn-danger'; remove.textContent = 'Delete'; remove.addEventListener('click', async () => { if (!confirm(`Delete ${p.name}? Existing booking snapshots will remain in reports.`)) return; try { await adminApi(`/api/packages/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); await packagesPage(); notify('Package deleted.'); } catch (e) { notify(e.message, true); } }); actions.append(edit, remove); });
  document.querySelector('[data-add-package]').onclick = () => packageDialog();
  addSearch(document.querySelector('table'));
}
async function bookingsPage() {
  const bookings = await adminApi('/api/bookings'); const body = document.querySelector('[data-bookings]'); body.replaceChildren();
  setStats({ bookings: bookings.length, confirmed: bookings.filter(b => b.status === 'Confirmed').length, pending: bookings.filter(b => b.status === 'Pending payment').length });
  bookings.forEach(b => { const row = tableRow(body, [b.id, b.customer_name, b.customer_email, b.package_name, b.participants, adminMoney(b.amount)]); const statusCell = row.insertCell(); const select = document.createElement('select'); ['Pending payment', 'Confirmed', 'Cancelled'].forEach(s => { const opt = document.createElement('option'); opt.value = s; opt.textContent = s; opt.selected = b.status === s; select.append(opt); }); select.addEventListener('change', async () => { try { await adminApi(`/api/bookings/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: JSON.stringify({ status: select.value }) }); await bookingsPage(); notify('Booking status updated.'); } catch (e) { notify(e.message, true); } }); statusCell.append(select); });
  if (!bookings.length) { const row = body.insertRow(); const cell = row.insertCell(); cell.colSpan = 7; cell.textContent = 'No bookings yet.'; } addSearch(document.querySelector('table'));
}
async function paymentsPage() {
  const payments = await adminApi('/api/payments'); const body = document.querySelector('[data-payments]'); body.replaceChildren();
  setStats({ transactions: payments.length, revenue: adminMoney(payments.filter(p => p.status.startsWith('Demo paid')).reduce((n, p) => n + p.amount, 0)), methods: new Set(payments.map(p => p.provider)).size });
  payments.forEach(p => { const row = tableRow(body, [p.id, p.customer_name, p.booking_id, `${p.method} · ${p.provider}`, adminMoney(p.amount)]); const status = row.insertCell(); status.append(statusPill(p.status)); td(row, new Date(p.created_at).toLocaleString()); });
  if (!payments.length) { const row = body.insertRow(); const cell = row.insertCell(); cell.colSpan = 7; cell.textContent = 'No payment transactions recorded yet.'; } addSearch(document.querySelector('table'));
}
async function reportsPage() {
  const { stats, popular } = await adminApi('/api/reports'); setStats({ users: stats.users, bookings: stats.bookings, revenue: adminMoney(stats.demoRevenue), confirmed: stats.confirmed, packages: stats.packages, transactions: stats.payments });
  const list = document.querySelector('[data-popular]'); popular.forEach(p => { const li = document.createElement('li'); li.textContent = `${p.name} — ${p.bookings} booking${p.bookings === 1 ? '' : 's'}`; list.append(li); });
  if (!popular.length) list.textContent = 'No booking data available yet.';
}
(async () => { try { if (!await checkAdmin()) return; const pages = { dashboard, users: usersPage, packages: packagesPage, bookings: bookingsPage, payments: paymentsPage, reports: reportsPage }; await (pages[adminPage] || dashboard)(); } catch (error) { notify(error.message, true); if (error.message.includes('Administrator')) location.href = 'index.html'; } })();
