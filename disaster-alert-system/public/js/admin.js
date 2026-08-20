/**
 * admin.js — Command Center for admins/responders
 */
let map, mapMarkers = [], gdacsEvents = [];
let allAlerts = [];
let allReports = [];
let tableFilter = 'all';

document.addEventListener('DOMContentLoaded', async () => {
  Session.requireRole(['admin', 'responder']);
  hydrateUserChip();
  initSocket();
  initMap();
  initCreateForm();
  initTableFilters();

  await Promise.all([loadAlerts(), loadReports()]);
});

function hydrateUserChip() {
  const user = Session.getUser();
  if (!user) return;
  document.getElementById('userName').textContent = user.name;
  document.getElementById('userRole').textContent = user.role.toUpperCase();
  document.getElementById('avatarInitial').textContent = user.name.charAt(0).toUpperCase();
}

function initSocket() {
  if (typeof io === 'undefined') return;
  const socket = io();

  socket.on('presence:count', (count) => {
    const el = document.getElementById('presenceCount');
    if (el) el.textContent = count;
  });

  socket.on('alert:new', (alert) => {
    allAlerts.unshift(alert);
    refreshAll();
  });
  socket.on('alert:update', (alert) => {
    const idx = allAlerts.findIndex((a) => a.id === alert.id);
    if (idx > -1) allAlerts[idx] = alert;
    refreshAll();
  });
  socket.on('alert:delete', ({ id }) => {
    allAlerts = allAlerts.filter((a) => a.id !== id);
    refreshAll();
  });

  socket.on('report:new', (report) => {
    allReports.unshift(report);
    showToast(`New incident report: ${report.type} at ${report.location}`);
    renderReports();
    refreshKpis();
  });
  socket.on('report:update', (report) => {
    const idx = allReports.findIndex((r) => r.id === report.id);
    if (idx > -1) allReports[idx] = report;
    renderReports();
    refreshKpis();
  });
}

async function initMap() {
  const config = await Api.getConfig();
  if (!config.googleMapsApiKey || config.googleMapsApiKey.includes('PASTE_YOUR')) {
    showToast('Google Maps API key is not configured in .env.', 'error');
    return;
  }
  await new Promise((resolve, reject) => {
    if (window.google?.maps) return resolve();
    window.__damsMapsReady = resolve;
    const script = document.createElement('script');
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.googleMapsApiKey)}&loading=async&callback=__damsMapsReady&v=weekly`;
    script.onerror = () => reject(new Error('Google Maps could not be loaded.'));
    document.head.appendChild(script);
  });
  map = new google.maps.Map(document.getElementById('googleMap'), {
    center: { lat: 20.5937, lng: 78.9629 }, zoom: 5, streetViewControl: false, fullscreenControl: true
  });
  await loadGdacsEvents();
}

async function loadGdacsEvents() {
  try {
    const { events } = await Api.getGdacsEvents();
    gdacsEvents = events || [];
    plotMap();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function plotMap() {
  if (!map) return;
  mapMarkers.forEach((m) => m.setMap(null));
  mapMarkers = [];
  const colors = { critical:'#ff4b3e', high:'#ffb100', medium:'#3ea6ff', low:'#22c55e' };
  gdacsEvents.forEach((e) => {
    const marker = new google.maps.Marker({
      map, position:{lat:e.lat,lng:e.lng}, title:e.title,
      icon:{path:google.maps.SymbolPath.CIRCLE,scale:9,fillColor:colors[e.severity]||'#8b93a6',fillOpacity:.9,strokeColor:'#fff',strokeWeight:2}
    });
    const info = new google.maps.InfoWindow({content:`<div style="min-width:220px;color:#111"><strong>${escapeHtml(e.eventType)} — ${escapeHtml(e.title)}</strong><br>${escapeHtml(e.country)}<br>Alert: ${escapeHtml(e.alertLevel)}<br>${e.magnitude ? `Magnitude: ${escapeHtml(String(e.magnitude))}<br>` : ''}${e.reportUrl ? `<a href="${escapeHtml(e.reportUrl)}" target="_blank" rel="noopener">GDACS report</a>`:''}</div>`});
    marker.addListener('click',()=>info.open({map,anchor:marker}));
    mapMarkers.push(marker);
  });
}

function initCreateForm() {
  document.getElementById('createForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('createBtn');
    const msg = document.getElementById('createMsg');
    btn.disabled = true;
    btn.textContent = 'Broadcasting…';

    try {
      const payload = {
        title: document.getElementById('cTitle').value.trim(),
        type: document.getElementById('cType').value,
        severity: document.getElementById('cSeverity').value,
        location: document.getElementById('cLocation').value.trim(),
        lat: document.getElementById('cLat').value || null,
        lng: document.getElementById('cLng').value || null,
        description: document.getElementById('cDesc').value.trim(),
      };
      await Api.createAlert(payload);
      msg.textContent = 'Alert broadcast to all connected citizens.';
      msg.className = 'form-msg show success';
      document.getElementById('createForm').reset();
      showToast('Alert broadcast successfully.', 'success');
      await loadAlerts();
    } catch (err) {
      msg.textContent = err.message;
      msg.className = 'form-msg show error';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Broadcast Alert →';
    }
  });
}

function initTableFilters() {
  document.querySelectorAll('#filterBar .filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#filterBar .filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      tableFilter = chip.dataset.filter;
      renderTable();
    });
  });
}

async function loadAlerts() {
  try {
    const { alerts } = await Api.getAlerts();
    allAlerts = alerts;
    refreshAll();
  } catch (err) {
    document.getElementById('alertsTableBody').innerHTML = `<tr><td colspan="7">${escapeHtml(err.message)}</td></tr>`;
  }
}

async function loadReports() {
  try {
    const { reports } = await Api.getReports();
    allReports = reports;
    renderReports();
    refreshKpis();
  } catch (err) {
    document.getElementById('reportsList').innerHTML = `<div class="empty-state"><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function refreshAll() {
  renderTable();
  plotMap();
  refreshKpis();
}

function refreshKpis() {
  document.getElementById('kpiActive').textContent = allAlerts.filter((a) => a.status === 'active').length;
  document.getElementById('kpiCritical').textContent = allAlerts.filter((a) => a.severity === 'critical').length;
  document.getElementById('kpiResolved').textContent = allAlerts.filter((a) => a.status === 'resolved').length;
  document.getElementById('kpiPending').textContent = allReports.filter((r) => r.status === 'pending').length;
}

function renderTable() {
  const body = document.getElementById('alertsTableBody');
  const filtered = tableFilter === 'all' ? allAlerts : allAlerts.filter((a) => a.status === tableFilter);

  if (!filtered.length) {
    body.innerHTML = `<tr><td colspan="7">No alerts to show.</td></tr>`;
    return;
  }

  body.innerHTML = filtered
    .map(
      (a) => `
    <tr>
      <td class="strong">${escapeHtml(a.title)}</td>
      <td>${escapeHtml(a.type)}</td>
      <td><span class="badge badge-${a.severity}">${escapeHtml(a.severity)}</span></td>
      <td>${escapeHtml(a.location)}</td>
      <td><span class="badge badge-${a.status === 'active' ? 'active' : 'resolved'}">${escapeHtml(a.status)}</span></td>
      <td class="mono">${timeAgo(a.createdAt)}</td>
      <td>
        <div style="display:flex;gap:6px">
          ${a.status === 'active'
            ? `<button class="btn btn-ghost btn-sm" onclick="resolveAlert('${a.id}')">Resolve</button>`
            : `<button class="btn btn-ghost btn-sm" onclick="reactivateAlert('${a.id}')">Reactivate</button>`}
          <button class="btn btn-ghost btn-sm" onclick="deleteAlert('${a.id}')" style="color:var(--alert)">Delete</button>
        </div>
      </td>
    </tr>`
    )
    .join('');
}

function renderReports() {
  const list = document.getElementById('reportsList');
  if (!allReports.length) {
    list.innerHTML = `<div class="empty-state"><div class="icon">📥</div><p>No incident reports yet.</p></div>`;
    return;
  }

  list.innerHTML = allReports
    .slice(0, 12)
    .map(
      (r) => `
      <div class="alert-card sev-${r.severity}" style="margin-bottom:12px">
        <div class="alert-card__body">
          <div class="alert-card__top">
            <span class="badge badge-${r.status === 'pending' ? 'pending' : 'resolved'}">${escapeHtml(r.status)}</span>
            <h4>${escapeHtml(r.type)}</h4>
          </div>
          <p class="desc">${escapeHtml(r.description)}</p>
          <div class="alert-card__meta">
            <span>📍 ${escapeHtml(r.location)}</span>
            <span>👤 ${escapeHtml(r.reportedByName)}</span>
            <span>🕒 ${timeAgo(r.createdAt)}</span>
          </div>
        </div>
        <div class="alert-card__actions">
          ${r.status === 'pending' ? `<button class="btn btn-ghost btn-sm" onclick="ackReport('${r.id}')">Acknowledge</button>` : ''}
          ${r.status !== 'resolved' ? `<button class="btn btn-ghost btn-sm" onclick="resolveReport('${r.id}')">Resolve</button>` : ''}
        </div>
      </div>`
    )
    .join('');
}

window.resolveAlert = async (id) => {
  try { await Api.updateAlert(id, { status: 'resolved' }); showToast('Alert marked resolved.', 'success'); await loadAlerts(); }
  catch (err) { showToast(err.message, 'error'); }
};
window.reactivateAlert = async (id) => {
  try { await Api.updateAlert(id, { status: 'active' }); showToast('Alert reactivated.'); await loadAlerts(); }
  catch (err) { showToast(err.message, 'error'); }
};
window.deleteAlert = async (id) => {
  if (!confirm('Permanently delete this alert?')) return;
  try { await Api.deleteAlert(id); showToast('Alert deleted.'); await loadAlerts(); }
  catch (err) { showToast(err.message, 'error'); }
};
window.ackReport = async (id) => {
  try { await Api.updateReport(id, { status: 'acknowledged' }); await loadReports(); }
  catch (err) { showToast(err.message, 'error'); }
};
window.resolveReport = async (id) => {
  try { await Api.updateReport(id, { status: 'resolved' }); showToast('Report resolved.', 'success'); await loadReports(); }
  catch (err) { showToast(err.message, 'error'); }
};
