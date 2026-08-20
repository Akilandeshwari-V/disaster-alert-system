const express = require('express');

const router = express.Router();

const GDACS_BASE = 'https://www.gdacs.org/gdacsapi/api/Events/geteventlist/map';
const EVENT_TYPES = ['EQ', 'TC', 'FL', 'WF', 'VO', 'DR'];
const INDIA_ISO2 = 'IN';
const INDIA_ISO3 = 'IND';
const INDIA_BOUNDS = { minLat: 6.0, maxLat: 37.5, minLng: 68.0, maxLng: 97.5 };

const TYPE_NAMES = {
  EQ: 'Earthquake',
  TC: 'Tropical Cyclone',
  FL: 'Flood',
  WF: 'Wildfire',
  VO: 'Volcano',
  DR: 'Drought',
};

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

function normalizeText(value) {
  return String(value ?? '').trim().toLowerCase();
}

function isIndiaEvent(feature) {
  if (!feature) return false;
  const p = feature.properties || {};
  const countryIso = normalizeText(p.iso3 || p.countryiso3 || p.countryCode || p.iso);
  const country = normalizeText(p.country || p.countryname);
  const affected = asArray(p.affectedcountries || p.affectedCountries);

  if (countryIso === INDIA_ISO3.toLowerCase() || country.includes('india')) return true;
  if (
    affected.some((c) => {
      const iso2 = normalizeText(c?.iso2 || c?.ISO2);
      const iso3 = normalizeText(c?.iso3 || c?.ISO3);
      const name = normalizeText(c?.countryname || c?.countryName || c?.name);
      return iso2 === INDIA_ISO2.toLowerCase() || iso3 === INDIA_ISO3.toLowerCase() || name.includes('india');
    })
  ) return true;

  const name = normalizeText(p.name || p.title);
  const desc = normalizeText(p.description || p.htmldescription);
  if (name.includes('india') || desc.includes('india')) return true;

  const coords = feature.geometry?.coordinates;
  if (Array.isArray(coords) && coords.length >= 2) {
    let lng = Number(coords[0]);
    let lat = Number(coords[1]);
    if (Array.isArray(lng)) lng = Number(lng[0]);
    if (Array.isArray(lat)) lat = Number(lat[0]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= INDIA_BOUNDS.minLat &&
      lat <= INDIA_BOUNDS.maxLat &&
      lng >= INDIA_BOUNDS.minLng &&
      lng <= INDIA_BOUNDS.maxLng
    ) {
      return true;
    }
  }
  return false;
}

function severityFromAlertLevel(level) {
  switch (normalizeText(level)) {
    case 'red':
      return 'critical';
    case 'orange':
      return 'high';
    case 'green':
      return 'low';
    default:
      return 'medium';
  }
}

function extractMagnitude(p) {
  const s = p.severitydata || p.severityData || {};
  const value = s.severity ?? p.severity;
  return value === undefined || value === null || value === '' ? null : Number(value);
}

function normalizeFeature(feature) {
  const p = feature.properties || {};
  const coords = feature.geometry?.coordinates || [];
  let lng = Number(coords[0]);
  let lat = Number(coords[1]);
  if (Array.isArray(coords[0])) lng = Number(coords[0][0]);
  if (Array.isArray(coords[1])) lat = Number(coords[1][0]);

  const alertLevel = p.alertlevel || p.alertLevel || 'Green';
  const eventType = String(p.eventtype || p.eventType || '').toUpperCase();
  const type = TYPE_NAMES[eventType] || eventType || 'Disaster';
  const affected = asArray(p.affectedcountries || p.affectedCountries);
  const magnitude = extractMagnitude(p);
  const severityClass = severityFromAlertLevel(alertLevel);
  const name = p.name || p.title || `${type} event`;
  const reportUrl = p.url?.report || p.url?.details || null;
  const detailsUrl = p.url?.details || p.url?.report || null;
  const gdacsUrl = reportUrl || detailsUrl || `https://www.gdacs.org/report.aspx?eventtype=${eventType}&eventid=${p.eventid}`;

  return {
    id: `${eventType}-${p.eventid ?? p.eventId ?? Math.random().toString(36).slice(2)}`,
    gdacsId: p.eventid ?? p.eventId ?? null,
    eventType,
    type,
    name,
    title: name,
    latitude: lat,
    longitude: lng,
    lat,
    lng,
    country: p.country || p.countryname || 'Unknown',
    iso3: p.iso3 || null,
    affectedCountries: affected.map((c) => c?.countryname || c?.countryName || c?.name).filter(Boolean),
    alertLevel,
    severity: magnitude !== null ? magnitude : severityClass,
    severityClass,
    severityText: p.severitydata?.severitytext || p.severityData?.severitytext || p.severitytext || (magnitude ? `Magnitude ${magnitude}` : alertLevel),
    date: p.fromdate || p.fromDate || new Date().toISOString(),
    fromDate: p.fromdate || p.fromDate || null,
    toDate: p.todate || p.toDate || null,
    description: (p.description || p.htmldescription || p.htmlDescription || `${type} in ${p.country || 'the region'}`).replace(/<[^>]*>?/gm, ''),
    gdacsUrl,
    detailsUrl,
    reportUrl,
    source: 'GDACS',
  };
}

async function fetchGdacs() {
  const url = new URL(GDACS_BASE);
  url.searchParams.set('eventtype', EVENT_TYPES.join(','));
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`GDACS returned HTTP ${response.status}`);
  return response.json();
}

async function handleDisasters(req, res) {
  try {
    const data = await fetchGdacs();
    const features = Array.isArray(data?.features) ? data.features : [];
    const region = req.query.region || (req.query.all === 'true' ? 'all' : 'india');

    let filteredFeatures = features;
    if (region === 'india') {
      filteredFeatures = features.filter(isIndiaEvent);
    }

    const disasters = filteredFeatures
      .map(normalizeFeature)
      .filter((e) => Number.isFinite(e.latitude) && Number.isFinite(e.longitude));

    disasters.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    res.json({
      success: true,
      source: 'GDACS',
      region: region === 'all' ? 'global' : 'india',
      count: disasters.length,
      updatedAt: new Date().toISOString(),
      disasters,
      events: disasters,
    });
  } catch (err) {
    console.error('[GDACS Error]', err.stack || err.message);
    res.status(502).json({
      success: false,
      message: 'GDACS data temporarily unavailable.',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined,
      disasters: [],
      events: [],
    });
  }
}

router.get('/', handleDisasters);
router.get('/events', handleDisasters);

module.exports = router;

