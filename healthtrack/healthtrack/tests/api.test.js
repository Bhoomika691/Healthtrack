'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase } = require('../src/db');
const { createAppServer } = require('../src/server');

async function startTestServer(repo) {
  const server = createAppServer(repo, {
    getReferenceDate: () => new Date('2026-12-21T12:00:00.000Z')
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

describe('HealthTrack HTTP API', () => {
  let repo;
  let server;
  let baseUrl;

  beforeEach(async () => {
    repo = createDatabase(':memory:');
    ({ server, baseUrl } = await startTestServer(repo));
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    repo.close();
  });

  it('serves health check and frontend index HTML', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, 'ok');

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('HealthTrack'));
  });

  it('creates 5 valid symptom entries and retrieves them sorted ascending by timestamp', async () => {
    const payloads = [
      { patientId: 'PAT-900', description: 'Mid headache', severity: 5, timestamp: '2026-12-10T12:00:00Z' },
      { patientId: 'PAT-900', description: 'Initial migraine', severity: 9, timestamp: '2026-12-05T08:00:00Z' },
      { patientId: 'PAT-900', description: 'Latest mild ache', severity: 2, timestamp: '2026-12-20T18:00:00Z' },
      { patientId: 'PAT-900', description: 'Fatigue', severity: 6, timestamp: '2026-12-08T14:00:00Z' },
      { patientId: 'PAT-900', description: 'Neck tension', severity: 4, timestamp: '2026-12-15T09:30:00Z' }
    ];

    for (const payload of payloads) {
      const res = await fetch(`${baseUrl}/api/symptoms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.match(data.message, /success/i);
      assert.equal(data.entry.patientId, 'PAT-900');
    }

    const getRes = await fetch(`${baseUrl}/api/symptoms?patientId=PAT-900`);
    assert.equal(getRes.status, 200);
    const body = await getRes.json();
    assert.equal(body.count, 5);
    assert.equal(body.sortOrder, 'asc');
    assert.equal(body.symptoms[0].description, 'Initial migraine');
    assert.equal(body.symptoms[4].description, 'Latest mild ache');
    assert.equal(body.dailyTrend.length, 30);

    // RESTful alias returns identical sorted data
    const aliasRes = await fetch(`${baseUrl}/api/patients/PAT-900/symptoms`);
    assert.equal(aliasRes.status, 200);
    const aliasBody = await aliasRes.json();
    assert.equal(aliasBody.count, 5);
  });

  it('returns 400 with clear errors for invalid payloads and malformed JSON', async () => {
    const emptyDescRes = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId: 'PAT-1', description: '   ', severity: 5 })
    });
    assert.equal(emptyDescRes.status, 400);
    const emptyDescBody = await emptyDescRes.json();
    assert.match(emptyDescBody.errors.description, /empty/i);

    const lowSevRes = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId: 'PAT-1', description: 'Nausea', severity: 0 })
    });
    assert.equal(lowSevRes.status, 400);
    assert.ok((await lowSevRes.json()).errors.severity);

    const highSevRes = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId: 'PAT-1', description: 'Nausea', severity: 11 })
    });
    assert.equal(highSevRes.status, 400);

    const badJsonRes = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json'
    });
    assert.equal(badJsonRes.status, 400);

    const missingPatientRes = await fetch(`${baseUrl}/api/symptoms`);
    assert.equal(missingPatientRes.status, 400);
  });

  it('returns 409 on duplicate explicit timestamp for same patient', async () => {
    const payload = {
      patientId: 'PAT-DUP',
      description: 'Vertigo',
      severity: 6,
      timestamp: '2026-12-18T11:00:00Z'
    };
    const first = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    assert.equal(first.status, 201);

    const second = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    assert.equal(second.status, 409);
  });

  it('deletes symptom logs and handles missing IDs and unknown API routes', async () => {
    const postRes = await fetch(`${baseUrl}/api/symptoms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId: 'PAT-DEL', description: 'Dizziness', severity: 4 })
    });
    const { entry } = await postRes.json();

    const delRes = await fetch(`${baseUrl}/api/symptoms/${entry.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    const delAgainRes = await fetch(`${baseUrl}/api/symptoms/${entry.id}`, { method: 'DELETE' });
    assert.equal(delAgainRes.status, 404);

    const badIdRes = await fetch(`${baseUrl}/api/symptoms/not-a-number`, { method: 'DELETE' });
    assert.equal(badIdRes.status, 400);

    const unknownApiRes = await fetch(`${baseUrl}/api/unknown`);
    assert.equal(unknownApiRes.status, 404);
  });
});
