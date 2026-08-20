/**
 * dashboard.js — citizen/responder dashboard
 * Integrated with Google Maps JavaScript API & Real GDACS Data
 */
let map, infoWindow;
let googleMapMarkers = [];
let currentFilter = 'all';
let currentRegion = 'india';
let allDisasters = [];
let mapInitialized = false;

document.addEventListener('DOMContentLoaded', async () => {
  Session.requireAuth();
  hydrateUserChip();
  initSocket();
  initFilters();
  initRegionSelector();
  initRefreshButton();
  initReportForm();

  // Initialize Map and fetch real GDACS data
  initGoogleMap();
  await Promise.all([loadDisasters(), loadMyReports()]);

  // Auto-refresh fresh GDACS data every 5 minutes
  setInterval(loadDisasters, 5 * 60 * 1000);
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
    showToast(`New ${alert.severity.toUpperCase()} alert: ${alert.title}`, alert.severity === 'critical' ? 'error' : 'default');
  });
}

function initFilters() {
  document.querySelectorAll('#filterBar .filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#filterBar .filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.dataset.filter;
      renderAlerts();
      plotMap();
    });
  });
}

function initRegionSelector() {
  const select = document.getElementById('regionSelect');
  if (!select) return;
  select.addEventListener('change', async (e) => {
    currentRegion = e.target.value;
    const subTitle = document.getElementById('mapSubTitle');
    if (subTitle) {
      subTitle.textContent = currentRegion === 'all' ? 'Real data · GDACS (Global)' : 'Real data · GDACS (India Filtered)';
    }
    await loadDisasters();
  });
}

function initRefreshButton() {
  const btn = document.getElementById('btnRefresh');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '🔄 Refreshing…';
    await loadDisasters();
    btn.disabled = false;
    btn.textContent = '🔄 Refresh';
    showToast('Disaster data refreshed.', 'success');
  });
}

function renderMapError(message) {
  const container = document.getElementById('googleMap');
  if (!container) return;
  container.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;min-height:520px;padding:32px;text-align:center;background:#10141d;color:#ff4b3e;border:1px dashed #ff4b3e;border-radius:8px;font-family:sans-serif">
      <div style="font-size:32px;margin-bottom:12px">⚠️</div>
      <div style="font-size:16px;font-weight:bold;margin-bottom:8px">Google Maps Could Not Be Loaded</div>
      <div style="font-size:13px;color:var(--muted);max-width:480px;line-height:1.5">${escapeHtml(message)}</div>
    </div>
  `;
}

async function initGoogleMap() {
  window.gm_authFailure = function () {
    console.error('Google Maps API Authentication Failure: Invalid key, billing disabled, or referrer restriction.');
    renderMapError('Google Maps authentication failed. Check the API key, Maps JavaScript API, billing, and API restrictions.');
  };

  try {
    const config = await Api.getConfig();
    const apiKey = config?.googleMapsApiKey;

    if (!apiKey || apiKey.includes('PASTE_YOUR')) {
      renderMapError('Google Maps API key is not configured in .env. Please set GOOGLE_MAPS_API_KEY in server environment.');
      return;
    }

    if (window.google?.maps) {
      createGoogleMap();
      return;
    }

    window.__damsDashboardMapReady = () => {
      createGoogleMap();
    };

    const script = document.createElement('script');
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=__damsDashboardMapReady&v=weekly`;
    script.onerror = () => {
      console.error('Failed to load Google Maps JS API script element.');
      renderMapError('Google Maps could not be loaded. Check network connectivity, API key, Maps JavaScript API, billing, and API restrictions.');
    };
    document.head.appendChild(script);
  } catch (err) {
    console.error('Error in initGoogleMap:', err);
    renderMapError('Google Maps initialization failed: ' + err.message);
  }
}

function createGoogleMap() {
  const container = document.getElementById('googleMap');
  if (!container) return;

  // Center on India: latitude 22.5937, longitude 78.9629, zoom 5
  map = new google.maps.Map(container, {
    center: { lat: 22.5937, lng: 78.9629 },
    zoom: 5,
    streetViewControl: false,
    fullscreenControl: true,
    mapTypeControl: true,
    styles: [
      { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
      { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
      { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
      { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
      { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
      { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#38414e' }] },
      { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#212a37' }] },
      { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca5b3' }] },
      { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#17263c' }] },
    ],
  });

  infoWindow = new google.maps.InfoWindow();
  mapInitialized = true;
  plotMap();
}

function getMarkerColor(severityClass) {
  switch (severityClass) {
    case 'critical':
      return '#ff4b3e';
    case 'high':
      return '#ffb100';
    case 'medium':
      return '#3ea6ff';
    case 'low':
      return '#22c55e';
    default:
      return '#3ea6ff';
  }
}

function plotMap() {
  if (!mapInitialized || !map) return;

  // Clear existing markers
  googleMapMarkers.forEach((m) => m.setMap(null));
  googleMapMarkers = [];

  const filtered = currentFilter === 'all'
    ? allDisasters
    : allDisasters.filter((d) => d.severityClass === currentFilter);

  filtered.forEach((d) => {
    if (!Number.isFinite(d.latitude) || !Number.isFinite(d.longitude)) return;

    const color = getMarkerColor(d.severityClass);
    const marker = new google.maps.Marker({
      map,
      position: { lat: d.latitude, lng: d.longitude },
      title: `${d.type}: ${d.name}`,
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        scale: 9,
        fillColor: color,
        fillOpacity: 0.9,
        strokeColor: '#ffffff',
        strokeWeight: 2,
      },
    });

    const infoContent = `
      <div style="min-width:240px;color:#111;font-family:sans-serif;padding:4px">
        <div style="font-weight:bold;font-size:14px;margin-bottom:4px;color:#000">${escapeHtml(d.type)} — ${escapeHtml(d.name)}</div>
        <div style="font-size:12px;color:#444;margin-bottom:6px">📍 ${escapeHtml(d.country || 'Region')} ${d.iso3 ? `(${escapeHtml(d.iso3)})` : ''}</div>
        <div style="font-size:12px;margin-bottom:4px">
          <strong>Alert Level:</strong> <span style="font-weight:bold;color:${color}">${escapeHtml(d.alertLevel)}</span> (${escapeHtml(d.severityClass.toUpperCase())})
        </div>
        ${d.magnitude ? `<div style="font-size:12px;margin-bottom:4px"><strong>Magnitude / Severity:</strong> ${escapeHtml(String(d.magnitude))}</div>` : ''}
        ${d.severityText ? `<div style="font-size:12px;margin-bottom:4px"><strong>Details:</strong> ${escapeHtml(d.severityText)}</div>` : ''}
        <div style="font-size:11px;color:#666;margin-bottom:4px"><strong>Event ID:</strong> ${escapeHtml(d.id)}</div>
        <div style="font-size:11px;color:#666;margin-bottom:8px">🕒 ${timeAgo(d.date)} (${new Date(d.date).toLocaleString()})</div>
        ${d.gdacsUrl ? `<a href="${escapeHtml(d.gdacsUrl)}" target="_blank" rel="noopener" style="display:inline-block;font-size:12px;color:#0284c7;font-weight:bold;text-decoration:underline">View GDACS Official Report →</a>` : ''}
      </div>
    `;

    marker.addListener('click', () => {
      infoWindow.setContent(infoContent);
      infoWindow.open(map, marker);
    });

    googleMapMarkers.push({ id: d.id, marker });
  });
}

async function loadDisasters() {
  const feed = document.getElementById('alertFeed');
  try {
    const res = await Api.getDisasters(`?region=${currentRegion}`);
    if (res.success && Array.isArray(res.disasters)) {
      allDisasters = res.disasters;
    } else {
      allDisasters = [];
    }
    renderAlerts();
    plotMap();
    refreshKpis();
  } catch (err) {
    console.error('Failed to load GDACS disasters:', err);
    if (feed) {
      feed.innerHTML = `<div class="empty-state"><div class="icon">⚠️</div><p>GDACS data temporarily unavailable.</p></div>`;
    }
  }
}

function renderAlerts() {
  const feed = document.getElementById('alertFeed');
  if (!feed) return;

  const filtered = currentFilter === 'all'
    ? allDisasters
    : allDisasters.filter((d) => d.severityClass === currentFilter);

  if (!filtered.length) {
    const regionMsg = currentRegion === 'india'
      ? 'No active GDACS disasters currently reported for India.'
      : 'No disasters match this filter.';
    feed.innerHTML = `<div class="empty-state"><div class="icon">📡</div><p>${regionMsg}</p></div>`;
    return;
  }

  feed.innerHTML = filtered
    .map(
      (d) => `
      <div class="alert-card sev-${d.severityClass}">
        <div class="alert-card__body">
          <div class="alert-card__top">
            <span class="badge badge-${d.severityClass}">${escapeHtml(d.type)}</span>
            <span class="badge badge-${d.severityClass}">${escapeHtml(d.alertLevel)}</span>
            <h4>${escapeHtml(d.name)}</h4>
          </div>
          <p class="desc">${escapeHtml(d.description)}</p>
          <div class="alert-card__meta">
            <span>📍 ${escapeHtml(d.country)} ${d.iso3 ? `(${escapeHtml(d.iso3)})` : ''}</span>
            <span>🕒 ${timeAgo(d.date)}</span>
            <span>📊 ${escapeHtml(d.severityText || d.severityClass)}</span>
            <span>🆔 ${escapeHtml(d.id)}</span>
          </div>
          <div style="margin-top:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-ghost btn-sm" onclick="focusDisasterOnMap(${d.latitude}, ${d.longitude}, '${d.id}')" style="border:1px solid var(--border);color:var(--primary)">📍 View on Map</button>
            ${d.gdacsUrl ? `<a href="${escapeHtml(d.gdacsUrl)}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm" style="color:var(--muted)">🔗 GDACS Link</a>` : ''}
          </div>
        </div>
      </div>`
    )
    .join('');
}

window.focusDisasterOnMap = (lat, lng, id) => {
  const mapElement = document.getElementById('map');
  if (mapElement) mapElement.scrollIntoView({ behavior: 'smooth' });

  if (map && Number.isFinite(lat) && Number.isFinite(lng)) {
    map.setCenter({ lat, lng });
    map.setZoom(7);

    const match = googleMapMarkers.find((m) => m.id === id);
    if (match && match.marker && infoWindow) {
      google.maps.event.trigger(match.marker, 'click');
    }
  }
};

function refreshKpis() {
  const kpiActive = document.getElementById('kpiActive');
  const kpiCritical = document.getElementById('kpiCritical');
  const kpiResolved = document.getElementById('kpiResolved');

  if (kpiActive) kpiActive.textContent = allDisasters.length;
  if (kpiCritical) kpiCritical.textContent = allDisasters.filter((d) => d.severityClass === 'critical').length;
  if (kpiResolved) kpiResolved.textContent = allDisasters.filter((d) => d.severityClass === 'low').length;
}

function initReportForm() {
  const form = document.getElementById('reportForm');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('reportBtn');
    const msg = document.getElementById('reportMsg');
    btn.disabled = true;
    btn.textContent = 'Submitting…';

    try {
      const payload = {
        type: document.getElementById('rType').value,
        severity: document.getElementById('rSeverity').value,
        location: document.getElementById('rLocation').value.trim(),
        description: document.getElementById('rDesc').value.trim(),
      };
      await Api.createReport(payload);
      msg.textContent = 'Report submitted. Response teams have been notified.';
      msg.className = 'form-msg show success';
      document.getElementById('reportForm').reset();
      await loadMyReports();
      showToast('Incident report submitted successfully.', 'success');
    } catch (err) {
      msg.textContent = err.message;
      msg.className = 'form-msg show error';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Report →';
    }
  });
}

async function loadMyReports() {
  const list = document.getElementById('myReportsList');
  if (!list) return;
  try {
    const { reports } = await Api.getMyReports();
    const kpiMyReports = document.getElementById('kpiMyReports');
    if (kpiMyReports) kpiMyReports.textContent = reports.length;

    if (!reports.length) {
      list.innerHTML = `<div class="empty-state"><div class="icon">📋</div><p>You haven't submitted any reports yet.</p></div>`;
      return;
    }

    list.innerHTML = reports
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
              <span>🕒 ${timeAgo(r.createdAt)}</span>
            </div>
          </div>
        </div>`
      )
      .join('');
  } catch (err) {
    list.innerHTML = `<div class="empty-state"><p>${escapeHtml(err.message)}</p></div>`;
  }
}

