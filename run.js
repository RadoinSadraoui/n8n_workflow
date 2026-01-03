import fs from 'fs/promises';

const CITIES = [
  { city: 'Paris',     lat: 48.8566, lon: 2.3522 },
  { city: 'Berlin',    lat: 52.5200, lon: 13.4050 },
  { city: 'Madrid',    lat: 40.4168, lon: -3.7038 },
  { city: 'Rome',      lat: 41.9028, lon: 12.4964 },
  { city: 'Amsterdam', lat: 52.3676, lon: 4.9041 },
];

const WEATHER_URL = (lat, lon) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=precipitation&timezone=UTC`;
const AIR_URL = (lat, lon) =>
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=european_aqi&timezone=UTC`;

function tempScore(temp) {
  if (temp === null || temp === undefined) return 0;
  if (temp < 0 || temp > 35) return 100;
  const dist = Math.min(Math.abs(temp - 0), Math.abs(temp - 35));
  const normalized = 1 - (dist / 17.5);
  return Math.round(Math.max(0, Math.min(100, normalized * 100)));
}
function windScore(w) {
  if (w === null || w === undefined) return 0;
  return Math.round(Math.max(0, Math.min(100, w)));
}
function precipScore(p) {
  if (p === null || p === undefined) return 0;
  if (p > 10) return 100;
  return Math.round(Math.max(0, Math.min(100, p * 10)));
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`HTTP ${res.status} ${res.statusText} - ${t}`);
  }
  return res.json();
}

async function fetchCityData(city) {
  const weather = await fetchJson(WEATHER_URL(city.lat, city.lon));
  const air = await fetchJson(AIR_URL(city.lat, city.lon));

  const temp = weather.current_weather?.temperature ?? null;
  const wind = weather.current_weather?.windspeed ?? 0;

  let precipitation = 0;
  if (weather.hourly && Array.isArray(weather.hourly.precipitation)) {
    const p = weather.hourly.precipitation;
    precipitation = p[p.length - 1] ?? 0;
  }

  let aqi = null;
  if (air.hourly && Array.isArray(air.hourly.european_aqi)) {
    const arr = air.hourly.european_aqi;
    aqi = arr[arr.length - 1] ?? null;
  }

  const s_temp = tempScore(temp);
  const s_wind = windScore(wind);
  const s_precip = precipScore(precipitation);
  const s_aqi = Math.round(Math.max(0, Math.min(100, aqi ?? 0)));

  const finalScore = Math.round(
    s_temp * 0.30 + s_wind * 0.25 + s_precip * 0.25 + s_aqi * 0.20
  );

  let level = 'VERT';
  if (finalScore >= 81) level = 'ROUGE';
  else if (finalScore >= 61) level = 'ORANGE';
  else if (finalScore >= 31) level = 'JAUNE';

  return {
    city: city.city,
    lat: city.lat,
    lon: city.lon,
    temperature: temp,
    wind_speed: wind,
    precipitation,
    aqi,
    scores: { temp: s_temp, wind: s_wind, precip: s_precip, aqi: s_aqi },
    finalScore,
    level,
    raw: { weather, air },
  };
}

function toCSV(items) {
  const headers = ['city','temperature','wind_speed','precipitation','aqi','finalScore','level'];
  const escape = v => {
    if (v === null || v === undefined) return '';
    const s = String(v).replace(/"/g,'""');
    return `"${s}"`;
  };
  const rows = [headers.join(',')];
  for (const it of items) {
    rows.push(headers.map(h => escape(it[h])).join(','));
  }
  return rows.join('\n');
}

function toHTML(items) {
  let html = `<!doctype html><html><head><meta charset="utf-8"><style>
  table{border-collapse:collapse;width:100%}
  th,td{border:1px solid #ddd;padding:8px}
  th{background:#f2f2f2}
  .red{background:#fdd}
  .orange{background:#ffd}
  .yellow{background:#ffdba2}
  .green{background:#dfd}
  </style></head><body>
  <h2>Dashboard Météo - Synthèse</h2>
  <table><tr>
  <th>Ville</th><th>Temp (°C)</th><th>Vent (km/h)</th><th>Pluie (mm)</th><th>AQI</th><th>Score</th><th>Niveau</th>
  </tr>`;

  for (const it of items) {
    const cls = (it.level === 'ROUGE') ? 'red' : (it.level === 'ORANGE') ? 'orange' : (it.level === 'JAUNE') ? 'yellow' : 'green';
    html += `<tr class="${cls}"><td>${it.city}</td><td>${it.temperature ?? ''}</td><td>${it.wind_speed ?? ''}</td><td>${it.precipitation ?? ''}</td><td>${it.aqi ?? ''}</td><td>${it.finalScore}</td><td>${it.level}</td></tr>`;
  }
  html += `</table></body></html>`;
  return html;
}

async function sendWebhook(item) {
  const url = process.env.WEBHOOK_URL;
  if (!url) return null;
  const body = {
    city: item.city,
    level: item.level,
    score: item.finalScore,
    message: `Alerte critique météo pour ${item.city}`,
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: res.status };
  } catch (err) {
    return { error: String(err) };
  }
}

async function main() {
  const results = [];
  for (const c of CITIES) {
    try {
      console.log(`Fetching ${c.city}...`);
      const r = await fetchCityData(c);
      results.push(r);
      if (r.level === 'ROUGE') {
        const resp = await sendWebhook(r);
        console.log(`Webhook for ${r.city}:`, resp);
      }
    } catch (err) {
      console.error(`Error for ${c.city}:`, err.message);
      results.push({ city: c.city, error: err.message });
    }
  }

  const outDir = new URL('./samples/', import.meta.url).pathname;
  await fs.mkdir(outDir, { recursive: true });

  await fs.writeFile(new URL('./samples/report.json', import.meta.url), JSON.stringify(results, null, 2));
  await fs.writeFile(new URL('./samples/report.csv', import.meta.url), toCSV(results));
  await fs.writeFile(new URL('./samples/dashboard.html', import.meta.url), toHTML(results));

  console.log('Reports written to ./samples/');
}

if (process.argv[1] && process.argv[1].endsWith('run.js')) {
  main().catch(err => { console.error(err); process.exit(1); });
}
