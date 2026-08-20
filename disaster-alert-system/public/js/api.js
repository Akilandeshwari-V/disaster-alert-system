/**
 * api.js — shared across every page.
 * Wraps fetch() with the auth token, exposes small session helpers,
 * and a toast notification utility used app-wide.
 */
const API_BASE = '/api';

const Session = {
  getToken() { return localStorage.getItem('dams_token'); },
  getUser() {
    try { return JSON.parse(localStorage.getItem('dams_user') || 'null'); }
    catch { return null; }
  },
  save(token, user) {
    localStorage.setItem('dams_token', token);
    localStorage.setItem('dams_user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('dams_token');
    localStorage.removeItem('dams_user');
  },
  isLoggedIn() { return !!this.getToken(); },
  isAdmin() { return this.getUser()?.role === 'admin'; },
  isResponder() { return ['admin', 'responder'].includes(this.getUser()?.role); },
  requireAuth() {
    if (!this.isLoggedIn()) window.location.href = '/pages/login.html';
  },
  requireRole(roles) {
    if (!this.isLoggedIn()) { window.location.href = '/pages/login.html'; return; }
    if (!roles.includes(this.getUser()?.role)) { window.location.href = '/pages/dashboard.html'; }
  },
  logout() { this.clear(); window.location.href = '/index.html'; },
};

async function apiRequest(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = Session.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    throw new Error('Could not reach the server. Check your connection and that the backend is running.');
  }

  let data;
  try { data = await res.json(); }
  catch { data = { success: false, message: 'Unexpected server response.' }; }

  if (!res.ok || data.success === false) {
    throw new Error(data.message || 'Something went wrong.');
  }
  return data;
}

const Api = {
  register: (payload) => apiRequest('/auth/register', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/auth/login', { method: 'POST', body: payload }),
  me: () => apiRequest('/auth/me', { auth: true }),

  getAlerts: (params = '') => apiRequest(`/alerts${params}`),
  getDisasters: (params = '') => apiRequest(`/disasters${params}`),
  getGdacsEvents: (params = '') => apiRequest(`/gdacs/events${params}`),
  getConfig: () => apiRequest('/config'),
  getAlertStats: () => apiRequest('/alerts/stats'),
  createAlert: (payload) => apiRequest('/alerts', { method: 'POST', body: payload, auth: true }),
  updateAlert: (id, payload) => apiRequest(`/alerts/${id}`, { method: 'PATCH', body: payload, auth: true }),
  deleteAlert: (id) => apiRequest(`/alerts/${id}`, { method: 'DELETE', auth: true }),

  getReports: () => apiRequest('/reports', { auth: true }),
  getMyReports: () => apiRequest('/reports/mine', { auth: true }),
  createReport: (payload) => apiRequest('/reports', { method: 'POST', body: payload, auth: true }),
  updateReport: (id, payload) => apiRequest(`/reports/${id}`, { method: 'PATCH', body: payload, auth: true }),
};

function showToast(message, tone = 'default') {
  let stack = document.querySelector('.toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const toast = document.createElement('div');
  toast.className = 'toast';
  if (tone === 'error') toast.style.borderLeftColor = 'var(--alert)';
  if (tone === 'success') toast.style.borderLeftColor = 'var(--safe)';
  toast.textContent = message;
  stack.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s ease';
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4200);
}

function timeAgo(isoString) {
  const diff = Math.max(0, Date.now() - new Date(isoString).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function escapeHtml(str = '') {
  return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
