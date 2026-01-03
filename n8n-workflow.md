# n8n Workflow: Weather + AQI Multi-City Alerts

This document contains the node-by-node configuration and the code snippets to paste into Code/Function nodes in n8n to reproduce the ETL and alerting logic.

1) **Code node — Cities**
```js
const cities = [
  { city: 'Paris',     lat: 48.8566, lon: 2.3522 },
  { city: 'Berlin',    lat: 52.5200, lon: 13.4050 },
  { city: 'Madrid',    lat: 40.4168, lon: -3.7038 },
  { city: 'Rome',      lat: 41.9028, lon: 12.4964 },
  { city: 'Amsterdam', lat: 52.3676, lon: 4.9041 },
];
return cities.map(c => ({ json: c }));
```

2) **Split In Batches**
- batchSize: 1

3) **HTTP Request — Weather**
- GET `https://api.open-meteo.com/v1/forecast?latitude={{ $json.lat }}&longitude={{ $json.lon }}&current_weather=true&hourly=precipitation&timezone=UTC`

4) **HTTP Request — AirQuality**
- GET `https://air-quality-api.open-meteo.com/v1/air-quality?latitude={{ $json.lat }}&longitude={{ $json.lon }}&hourly=european_aqi&timezone=UTC`

5) **Merge (Combine)**
- Combine the two HTTP outputs and keep `city`, `lat`, `lon` fields from the initial item so they can be used for matching.

6) **Function — Extract & Normalize**
```js
const w = $json['weatherResponse'] ?? $json;
const a = $json['airResponse'] ?? $json;
const city = $json.city || '';
const temp = w.current_weather?.temperature ?? null;
const wind = w.current_weather?.windspeed ?? 0;
let precipitation = 0;
if (w.hourly && Array.isArray(w.hourly.precipitation)) {
  precipitation = w.hourly.precipitation[w.hourly.precipitation.length - 1] ?? 0;
}
let aqi = null;
if (a.hourly && Array.isArray(a.hourly.european_aqi)) {
  aqi = a.hourly.european_aqi[a.hourly.european_aqi.length - 1] ?? null;
}
return [{ json: { city, lat: $json.lat, lon: $json.lon, temperature: temp, wind_speed: wind, precipitation, aqi, raw_weather: w, raw_air: a } }];
```

7) **Function — Compute Scores & Level**
```js
function tempScore(temp) { if (temp===null) return 0; if (temp<0 || temp>35) return 100; const dist = Math.min(Math.abs(temp-0),Math.abs(temp-35)); const normalized=1-(dist/17.5); return Math.round(Math.max(0,Math.min(100,normalized*100))); }
function windScore(w){ if (w===null) return 0; return Math.round(Math.max(0, Math.min(100, w))); }
function precipScore(p){ if (p===null) return 0; if (p>10) return 100; return Math.round(Math.max(0, Math.min(100, p*10))); }
const temp = $json.temperature; const wind = $json.wind_speed; const precip = $json.precipitation; const aqi = $json.aqi ?? 0;
const s_temp = tempScore(temp); const s_wind = windScore(wind); const s_precip = precipScore(precip); const s_aqi = Math.round(Math.max(0, Math.min(100, aqi)));
const finalScore = Math.round(s_temp*0.30 + s_wind*0.25 + s_precip*0.25 + s_aqi*0.20);
let level='VERT'; if(finalScore>=81) level='ROUGE'; else if(finalScore>=61) level='ORANGE'; else if(finalScore>=31) level='JAUNE';
return [{ json: { ...$json, scores:{temp:s_temp,wind:s_wind,precip:s_precip,aqi:s_aqi}, finalScore, level }}];
```

8) **Switch — Route ROUGE**
- Expression: `{{$json.level}}`
- Case `ROUGE` -> HTTP Request to webhook (POST JSON)

9) **Aggregate**
- Aggregate all items into one array and run a final Function to produce JSON, CSV and HTML outputs.

10) **Final Function — Produce artifacts**
Use the same CSV/HTML generation logic as in `build/run.js`.

---

This document is intended to be used to manually recreate the workflow in n8n or to copy/paste code into the respective nodes.
