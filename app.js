'use strict';

const API_FNG = 'https://api.alternative.me/fng/?limit=365&format=json';
const API_BTC = 'https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily';

let fngData = [];
let btcPrices = [];
let priceChart = null;
let distChart = null;
let currentRange = 90;

const ZONES = [
  { label: 'Extreme Fear', min: 0,  max: 24,  color: '#7B0D0D', bg: 'rgba(123,13,13,0.15)' },
  { label: 'Fear',         min: 25, max: 46,  color: '#C0392B', bg: 'rgba(192,57,43,0.15)' },
  { label: 'Neutral',      min: 47, max: 55,  color: '#E67E22', bg: 'rgba(230,126,34,0.15)' },
  { label: 'Greed',        min: 56, max: 74,  color: '#27AE60', bg: 'rgba(39,174,96,0.15)' },
  { label: 'Extreme Greed',min: 75, max: 100, color: '#1A8F3C', bg: 'rgba(26,143,60,0.15)' },
];

function getZone(val) {
  for (const z of ZONES) if (val >= z.min && val <= z.max) return z;
  return ZONES[2];
}

async function loadData() {
  document.getElementById('last-updated').textContent = 'Loading...';
  try {
    const [fngRes, btcRes] = await Promise.all([
      fetch(API_FNG),
      fetch(API_BTC),
    ]);
    const fngJson = await fngRes.json();
    const btcJson = await btcRes.json();

    fngData = (fngJson.data || []).map(d => ({
      value: +d.value,
      label: d.value_classification,
      ts: +d.timestamp * 1000,
      date: new Date(+d.timestamp * 1000),
    })).reverse(); // oldest first

    btcPrices = (btcJson.prices || []).map(([ts, price]) => ({ ts, price }));

    render();
    document.getElementById('last-updated').textContent = 'Updated ' + new Date().toLocaleTimeString();
  } catch (e) {
    document.getElementById('last-updated').textContent = 'Error loading data';
    console.error(e);
  }
}

function render() {
  renderGauge();
  renderStats();
  renderCalendar();
  renderPriceChart();
  renderDistChart();
  renderEvents();
}

// ── GAUGE ──────────────────────────────────────────────────────────────────
function renderGauge() {
  if (!fngData.length) return;
  const today = fngData[fngData.length - 1];
  const yesterday = fngData[fngData.length - 2];
  const lastWeek = fngData[fngData.length - 8];
  const lastMonth = fngData[fngData.length - 31];

  document.getElementById('gauge-value').textContent = today.value;
  const zone = getZone(today.value);
  document.getElementById('gauge-label').textContent = zone.label;
  document.getElementById('gauge-value').style.color = zone.color;
  document.getElementById('gauge-card').style.borderColor = zone.color + '66';

  const mkMeta = (val) => val ? `<span style="color:${getZone(val.value).color}">${val.value}</span>` : '--';
  document.getElementById('yesterday-val').innerHTML = mkMeta(yesterday);
  document.getElementById('lastweek-val').innerHTML = mkMeta(lastWeek);
  document.getElementById('lastmonth-val').innerHTML = mkMeta(lastMonth);

  // Draw arc gauge
  const canvas = document.getElementById('gaugeCanvas');
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const cx = 120, cy = 130, r = 100, lw = 18;
  const startAngle = Math.PI;
  const endAngle = 2 * Math.PI;

  // Background arc
  const grad = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  grad.addColorStop(0,    '#7B0D0D');
  grad.addColorStop(0.25, '#C0392B');
  grad.addColorStop(0.5,  '#E67E22');
  grad.addColorStop(0.75, '#27AE60');
  grad.addColorStop(1,    '#1A8F3C');

  ctx.beginPath();
  ctx.arc(cx, cy, r, startAngle, endAngle);
  ctx.lineWidth = lw;
  ctx.strokeStyle = grad;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Needle
  const pct = today.value / 100;
  const needleAngle = Math.PI + pct * Math.PI;
  const nx = cx + (r) * Math.cos(needleAngle);
  const ny = cy + (r) * Math.sin(needleAngle);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(nx, ny);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, 2 * Math.PI);
  ctx.fillStyle = '#fff';
  ctx.fill();
}

// ── STATS ──────────────────────────────────────────────────────────────────
function renderStats() {
  if (!fngData.length) return;
  const vals = fngData.map(d => d.value);
  const avg = (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(0);
  document.getElementById('avg-365').textContent = avg;

  const counts = { ef: 0, fear: 0, neutral: 0, greed: 0, eg: 0 };
  vals.forEach(v => {
    if (v <= 24) counts.ef++;
    else if (v <= 46) counts.fear++;
    else if (v <= 55) counts.neutral++;
    else if (v <= 74) counts.greed++;
    else counts.eg++;
  });
  document.getElementById('days-fear').textContent = counts.fear + counts.ef;
  document.getElementById('days-greed').textContent = counts.greed + counts.eg;
  document.getElementById('days-extreme-fear').textContent = counts.ef;
  document.getElementById('days-extreme-greed').textContent = counts.eg;

  // Current streak
  const last = fngData[fngData.length - 1];
  const lastZone = getZone(last.value);
  let streak = 0;
  for (let i = fngData.length - 1; i >= 0; i--) {
    if (getZone(fngData[i].value).label === lastZone.label) streak++;
    else break;
  }
  document.getElementById('current-streak').textContent = streak + 'd';
  document.getElementById('streak-label').textContent = lastZone.label + ' Streak';
  document.getElementById('streak-icon').textContent = streak > 14 ? '🔥' : '⚡';
}

// ── CALENDAR ───────────────────────────────────────────────────────────────
function renderCalendar() {
  const grid = document.getElementById('calendar-grid');
  grid.innerHTML = '';

  if (!fngData.length) return;

  // Pad to start on Monday
  const first = fngData[0].date;
  const dow = (first.getDay() + 6) % 7; // Mon=0
  for (let i = 0; i < dow; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-cell empty';
    grid.appendChild(empty);
  }

  const tooltip = document.getElementById('tooltip');
  let lastMonth = -1;

  fngData.forEach((d, idx) => {
    const cell = document.createElement('div');
    cell.className = 'cal-cell';
    const zone = getZone(d.value);
    cell.style.background = zone.color;
    cell.style.opacity = 0.4 + (d.value / 100) * 0.6;

    const col = Math.floor((idx + dow) / 7);

    // Month label
    const m = d.date.getMonth();
    if (m !== lastMonth) {
      lastMonth = m;
      const ml = document.createElement('div');
      ml.className = 'month-label';
      ml.style.gridColumn = col + 1;
      ml.style.gridRow = '1';
      ml.textContent = d.date.toLocaleString('default', { month: 'short' });
      // append month label before first cell of month — handled via CSS grid positioning
    }

    cell.addEventListener('mousemove', e => {
      tooltip.classList.remove('hidden');
      tooltip.innerHTML = `
        <div class="tooltip-date">${d.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
        <div class="tooltip-value" style="color:${zone.color}">${d.value}</div>
        <div class="tooltip-label">${zone.label}</div>
      `;
      tooltip.style.left = (e.clientX + 12) + 'px';
      tooltip.style.top  = (e.clientY - 10) + 'px';
    });
    cell.addEventListener('mouseleave', () => tooltip.classList.add('hidden'));
    grid.appendChild(cell);
  });
}

// ── PRICE CHART ─────────────────────────────────────────────────────────────
function renderPriceChart() {
  if (!fngData.length || !btcPrices.length) return;

  const n = currentRange;
  const slice = fngData.slice(-n);
  const labels = slice.map(d => d.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  const fngVals = slice.map(d => d.value);

  // Match BTC prices by date
  const btcMap = {};
  btcPrices.forEach(p => {
    const k = new Date(p.ts).toDateString();
    btcMap[k] = p.price;
  });
  const btcVals = slice.map(d => btcMap[d.date.toDateString()] || null);

  const ctx = document.getElementById('priceChart').getContext('2d');
  if (priceChart) priceChart.destroy();

  priceChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'BTC Price',
          data: btcVals,
          yAxisID: 'yBTC',
          borderColor: '#F7931A',
          backgroundColor: 'rgba(247,147,26,0.08)',
          fill: true,
          pointRadius: 0,
          borderWidth: 2,
          tension: 0.3,
        },
        {
          label: 'Fear & Greed',
          data: fngVals,
          yAxisID: 'yFNG',
          borderColor: '#6366f1',
          backgroundColor: 'rgba(99,102,241,0.1)',
          fill: false,
          pointRadius: 0,
          borderWidth: 2,
          tension: 0.3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#94a3b8', font: { size: 11 } } },
        tooltip: {
          backgroundColor: '#1e2d45',
          titleColor: '#e2e8f0',
          bodyColor: '#94a3b8',
          borderColor: '#1e2d45',
          borderWidth: 1,
          callbacks: {
            afterBody(items) {
              const fi = items.find(i => i.dataset.label === 'Fear & Greed');
              if (fi) return [`Zone: ${getZone(fi.raw).label}`];
              return [];
            }
          }
        },
      },
      scales: {
        x: { ticks: { color: '#475569', maxTicksLimit: 8, font: { size: 10 } }, grid: { color: '#1e2d45' } },
        yBTC: {
          position: 'left',
          ticks: { color: '#F7931A', font: { size: 10 }, callback: v => '$' + v.toLocaleString() },
          grid: { color: '#1e2d45' },
        },
        yFNG: {
          position: 'right',
          min: 0, max: 100,
          ticks: { color: '#6366f1', font: { size: 10 } },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

// ── DISTRIBUTION CHART ──────────────────────────────────────────────────────
function renderDistChart() {
  if (!fngData.length) return;

  // Count days per zone
  const counts = ZONES.map(z => ({
    ...z,
    count: fngData.filter(d => d.value >= z.min && d.value <= z.max).length,
  }));

  // Avg BTC return when in each zone (compare day+1 price to day price)
  const returns = ZONES.map(z => {
    let total = 0, n = 0;
    fngData.forEach((d, i) => {
      if (d.value >= z.min && d.value <= z.max && i + 1 < fngData.length) {
        const btcMap = {};
        btcPrices.forEach(p => { btcMap[new Date(p.ts).toDateString()] = p.price; });
        const p0 = btcMap[d.date.toDateString()];
        const p1 = btcMap[fngData[i + 1].date.toDateString()];
        if (p0 && p1) { total += (p1 - p0) / p0 * 100; n++; }
      }
    });
    return n ? (total / n).toFixed(2) : null;
  });

  const ctx = document.getElementById('distChart').getContext('2d');
  if (distChart) distChart.destroy();

  distChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ZONES.map(z => z.label),
      datasets: [{
        data: counts.map(c => c.count),
        backgroundColor: ZONES.map(z => z.color),
        borderColor: '#111827',
        borderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: '#94a3b8', font: { size: 10 }, padding: 10 } },
        tooltip: {
          backgroundColor: '#1e2d45',
          titleColor: '#e2e8f0',
          bodyColor: '#94a3b8',
          callbacks: {
            label: ctx => `${ctx.label}: ${ctx.raw} days (${((ctx.raw / fngData.length) * 100).toFixed(1)}%)`,
          }
        }
      },
    },
  });

  // Fill table
  const tbody = document.getElementById('dist-tbody');
  tbody.innerHTML = '';
  ZONES.forEach((z, i) => {
    const pct = ((counts[i].count / fngData.length) * 100).toFixed(1);
    const ret = returns[i];
    const retColor = ret === null ? '' : +ret >= 0 ? '#27AE60' : '#C0392B';
    const retStr = ret === null ? 'N/A' : `<span style="color:${retColor}">${ret > 0 ? '+' : ''}${ret}%</span>`;
    tbody.innerHTML += `
      <tr>
        <td><span class="zone-badge" style="background:${z.color}22;color:${z.color}">${z.label}</span></td>
        <td>${z.min}–${z.max}</td>
        <td>${counts[i].count} <span style="color:var(--muted);font-size:0.7rem">(${pct}%)</span></td>
        <td>${retStr}</td>
      </tr>`;
  });
}

// ── EXTREME EVENTS ──────────────────────────────────────────────────────────
function renderEvents() {
  if (!fngData.length) return;
  const extremes = fngData
    .filter(d => d.value <= 15 || d.value >= 85)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 12);

  const list = document.getElementById('events-list');
  if (!extremes.length) { list.innerHTML = '<p style="color:var(--muted)">No extreme days in the last 365 days.</p>'; return; }

  list.innerHTML = extremes.map(d => {
    const z = getZone(d.value);
    return `
      <div class="event-card" style="border-color:${z.color}44">
        <div class="event-date">${d.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
        <div class="event-value" style="color:${z.color}">${d.value}</div>
        <div class="event-label" style="color:${z.color}">${z.label}</div>
      </div>`;
  }).join('');
}

// ── RANGE BUTTONS ───────────────────────────────────────────────────────────
document.querySelectorAll('.range-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentRange = +btn.dataset.range;
    renderPriceChart();
  });
});

loadData();
