# n8n Weather & AQI Alerts - Local ETL runner

This folder contains a Node.js implementation of the n8n exercise (multi-city weather & AQI ETL, risk scoring and alerts).

Prerequisites
- Node.js 18+ (uses `fetch` global)

Files
- `run.js` - main script. Fetches weather + AQI for 5 cities, computes the risk score, writes `samples/report.json`, `samples/report.csv`, `samples/dashboard.html`, and sends a webhook POST for cities with level `ROUGE` if `WEBHOOK_URL` is set.
- `package.json` - basic manifest
- `samples/` - generated output files after running the script

Usage
1. Install Node.js 18+.
2. (Optional) Create a webhook at https://webhook.site and set it as an environment variable:

```bash
export WEBHOOK_URL="https://webhook.site/your-token"
```

3. From the `n8n_workflow` directory run:

```bash
node run.js
```

4. Inspect `n8n_workflow/samples/report.json`, `report.csv` and `dashboard.html`.

Notes
- The script uses the Open-Meteo and Open-Meteo Air Quality endpoints (no API key required).
- This directory also contains an `n8n` documentation file explaining how to map these steps into an n8n workflow nodes (see `n8n-workflow.md`).
