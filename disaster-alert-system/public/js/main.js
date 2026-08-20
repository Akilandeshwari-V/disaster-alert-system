/**
 * main.js — landing page only.
 * Renders the radar signature element, animates counters, wires the
 * scroll-reveal system, and pulls a live preview of active alerts.
 */
document.addEventListener('DOMContentLoaded', () => {
  initNavAuthState();
  renderRadarBlips();
  initScrollReveal();
  loadStatsAndCounters();
  loadTickerAndFeed();
});

function initNavAuthState() {
  const loggedIn = Session.isLoggedIn();
  const guestLinks = document.querySelectorAll('[data-guest-only]');
  const authLinks = document.querySelectorAll('[data-auth-only]');
  guestLinks.forEach((el) => { el.style.display = loggedIn ? 'none' : ''; });
  authLinks.forEach((el) => { el.style.display = loggedIn ? '' : 'none'; });

  const dashLink = document.querySelector('[data-dash-link]');
  if (dashLink && loggedIn) {
    dashLink.href = Session.isAdmin() ? '/pages/admin.html' : '/pages/dashboard.html';
  }
}

function renderRadarBlips() {
  const wrap = document.getElementById('radarBlips');
  if (!wrap) return;
  const blips = [
    { top: '22%', left: '64%', tone: '' },
    { top: '58%', left: '30%', tone: 'warn' },
    { top: '68%', left: '70%', tone: 'info' },
    { top: '38%', left: '38%', tone: 'warn' },
  ];
  wrap.innerHTML = blips
    .map((b, i) => `<span class="radar-blip ${b.tone}" style="top:${b.top};left:${b.left};animation-delay:${i * 0.4}s"></span>`)
    .join('');
}

function initScrollReveal() {
  const items = document.querySelectorAll('.reveal');
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );
  items.forEach((el) => io.observe(el));
}

function animateCount(el, target, suffix = '') {
  const duration = 900;
  const start = performance.now();
  function tick(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(eased * target) + suffix;
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function loadStatsAndCounters() {
  try {
    const { stats } = await Api.getAlertStats();
    const map = {
      statTotal: stats.total,
      statActive: stats.active,
      statResolved: stats.resolved,
      statCritical: stats.critical,
    };
    Object.entries(map).forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (el) animateCount(el, value);
    });
  } catch (err) {
    // Landing page should still look complete even if the API is unreachable
    console.warn('Stats unavailable:', err.message);
  }
}

async function loadTickerAndFeed() {
  const tickerTrack = document.getElementById('tickerTrack');
  const feedList = document.getElementById('landingFeed');

  try {
    const { alerts } = await Api.getAlerts('?status=active');
    if (tickerTrack) {
      const items = alerts.length
        ? alerts
        : [{ title: 'No active alerts right now — systems nominal', severity: 'low', location: 'All regions' }];
      const html = items
        .map((a) => `<span class="eas-ticker__item"><span class="eas-ticker__dot"></span>${escapeHtml(a.severity.toUpperCase())} · ${escapeHtml(a.title)} — ${escapeHtml(a.location)}</span>`)
        .join('');
      tickerTrack.innerHTML = html + html; // duplicate for seamless loop
    }

    if (feedList) {
      feedList.innerHTML = alerts.length
        ? alerts.slice(0, 4).map(renderAlertCard).join('')
        : `<div class="empty-state"><div class="icon">📡</div><p>No active alerts. The radar is quiet — check back anytime.</p></div>`;
    }
  } catch (err) {
    if (feedList) {
      feedList.innerHTML = `<div class="empty-state"><div class="icon">⚠️</div><p>Could not load live alerts. Is the backend server running?</p></div>`;
    }
  }
}

function renderAlertCard(a) {
  return `
    <div class="alert-card sev-${a.severity}">
      <div class="alert-card__body">
        <div class="alert-card__top">
          <span class="badge badge-${a.severity}">${escapeHtml(a.severity)}</span>
          <h4>${escapeHtml(a.title)}</h4>
        </div>
        <p class="desc">${escapeHtml(a.description)}</p>
        <div class="alert-card__meta">
          <span>📍 ${escapeHtml(a.location)}</span>
          <span>🕒 ${timeAgo(a.createdAt)}</span>
          <span class="mono">#${a.id.slice(0, 8)}</span>
        </div>
      </div>
    </div>`;
}
