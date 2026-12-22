# HealthTrack

A lightweight, zero-dependency web application that empowers patients to log and track their symptoms over time, while providing clear visualizations and actionable summaries for healthcare providers.

> **Demo Disclaimer:** This is a fictional health-tech demo application. Do not store real protected health information (PHI).

## Features

- **SQLite Symptom Storage (`src/db.js`)**: Persists patient symptom logs with `patient_id`, `description`, `severity` (1–10), `timestamp` (UTC ISO-8601), and `created_at`. Enforces a `UNIQUE(patient_id, timestamp)` constraint and index on `(patient_id, timestamp ASC)`.
- **Strict Input Validation (`src/validation.js`)**: Rejects empty/whitespace symptom descriptions, invalid patient IDs, out-of-range or non-integer severities, malformed/far-future timestamps, and invalid JSON payloads with descriptive error messages.
- **Sorted Retrieval API (`src/server.js`)**: Returns all symptom logs for a given patient sorted in **ascending chronological order** by timestamp, alongside 30-day trend data and provider insights.
- **Interactive Patient Interface (`public/`)**:
  - Submit symptoms with quick-pick chips, synchronized 1–10 severity buttons and slider, character counter, and optional custom date/time.
  - View symptom logs in a filterable table with the **latest entry displayed at the bottom**.
  - Robust error handling for client-side validation errors, server 4xx/5xx responses, duplicate timestamp conflicts (409), and network failures — keeping user inputs intact.
  - Export logs to CSV (with formula-injection protection) or print a clean, doctor-ready **Provider Report**.
- **30-Day Severity Trend Visualization (`public/chart.js`)**: Interactive responsive SVG line chart plotting daily average symptom severity across the last 30 days, with a 30-day mean reference line, severity-coded markers, and hover/keyboard tooltips showing min–max ranges and logged symptoms.
- **Demo Seed Data (`src/seed.js`)**: Automatically seeds two realistic demo patients (`PAT-1001` with 14 logs showing an improving trend and `PAT-1002` with 6 logs showing a flare-up trend) when starting against an empty database.

## Tech Stack

- **Runtime**: Node.js `>= 22.5.0` (uses built-in `node:sqlite`, `node:http`, and `node:test`)
- **Database**: SQLite (file-backed at `data/healthtrack.db`, WAL mode enabled)
- **Frontend**: Vanilla HTML5, CSS3, ES6 JavaScript, and custom accessible SVG charting

No external npm dependencies are required.

## Quick Start

```bash
# Start the server (auto-seeds demo data on first run)
npm start

# Open in your browser
# http://127.0.0.1:3000
```

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start HealthTrack on `http://127.0.0.1:3000` (configurable via `PORT` / `HOST`) |
| `npm run dev` | Start with Node `--watch` auto-reload |
| `npm run seed` | Seed demo patients if the database is empty |
| `npm test` | Run all unit, database, analytics, and API integration tests |

### Environment Variables

- `PORT` — HTTP port (default: `3000`)
- `HOST` — Bind address (default: `127.0.0.1`)
- `HEALTHTRACK_DB_PATH` — Custom SQLite database path (default: `./data/healthtrack.db`)
- `HEALTHTRACK_SKIP_SEED` — Set to `true` to disable automatic seeding on startup

## API Reference

### `GET /api/health`
Returns service status and current UTC timestamp.

### `GET /api/patients`
Returns a list of distinct patients with log counts, latest timestamp, and average severity.

### `POST /api/symptoms`
Submit a new symptom entry.

**Request Body:**
```json
{
  "patientId": "PAT-1001",
  "description": "Throbbing headache behind right eye",
  "severity": 7,
  "timestamp": "2026-12-21T08:30:00Z"
}
```
- `timestamp` is optional; when omitted, the server assigns the current UTC timestamp and guarantees uniqueness per patient.
- Also accepts `patient_id` and `symptom_description` aliases for convenience.

**Responses:**
- `201 Created`: `{ "message": "Symptom entry logged successfully.", "entry": { ... } }`
- `400 Bad Request`: Validation error or malformed JSON with `{ "error": "...", "errors": { ... } }`
- `409 Conflict`: Duplicate explicit timestamp for the same patient
- `413 Payload Too Large`: Request body exceeds 64 KB

### `GET /api/symptoms?patientId=PAT-1001`
*(Alias: `GET /api/patients/:patientId/symptoms`)*

Returns all symptom logs for the specified patient sorted in **ascending** order by timestamp, plus 30-day daily average trend buckets and summary insights.

### `DELETE /api/symptoms/:id`
Deletes a single symptom log entry by its numeric ID (`200 OK`, `400 Bad Request`, or `404 Not Found`).

## Project Structure

```
healthtrack/
├── package.json
├── src/
│   ├── validation.js     # Input validation & normalization
│   ├── analytics.js      # 30-day daily averages & provider insights
│   ├── db.js             # SQLite schema & repository methods
│   ├── seed.js           # Idempotent demo data seeder
│   └── server.js         # HTTP REST API & static file server
├── public/
│   ├── index.html        # Accessible semantic UI
│   ├── styles.css        # Clinical design system + print stylesheet
│   ├── chart.js          # Interactive 30-day SVG line chart
│   └── app.js            # State, API client, error handling, CSV export
└── tests/
    ├── validation.test.js
    ├── db.test.js
    └── api.test.js
```
