'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createDatabase, ConflictError } = require('../src/db');
const { analyzeSymptoms } = require('../src/analytics');
const { seedDatabaseIfEmpty } = require('../src/seed');

describe('Database repository', () => {
  let repo;

  beforeEach(() => {
    repo = createDatabase(':memory:');
  });

  afterEach(() => {
    repo.close();
  });

  it('stores and retrieves at least 5 symptom logs with unique timestamps sorted ascending', () => {
    // Insert deliberately out of chronological order
    const entries = [
      { patientId: 'PAT-ALPHA', description: 'Fifth symptom', severity: 3, timestamp: '2026-12-15T12:00:00.000Z' },
      { patientId: 'PAT-ALPHA', description: 'First symptom', severity: 8, timestamp: '2026-12-10T08:00:00.000Z' },
      { patientId: 'PAT-ALPHA', description: 'Third symptom', severity: 6, timestamp: '2026-12-12T10:30:00.000Z' },
      { patientId: 'PAT-ALPHA', description: 'Second symptom', severity: 7, timestamp: '2026-12-11T09:15:00.000Z' },
      { patientId: 'PAT-ALPHA', description: 'Fourth symptom', severity: 4, timestamp: '2026-12-14T18:45:00.000Z' },
      { patientId: 'PAT-ALPHA', description: 'Sixth symptom', severity: 2, timestamp: '2026-12-16T07:00:00.000Z' }
    ];

    for (const entry of entries) {
      repo.createSymptomLog(entry);
    }

    const retrieved = repo.getSymptomLogsByPatient('PAT-ALPHA');
    assert.equal(retrieved.length, 6);

    const timestamps = retrieved.map((r) => r.timestamp);
    assert.equal(new Set(timestamps).size, 6, 'All timestamps must be unique');

    for (let i = 1; i < timestamps.length; i += 1) {
      assert.ok(timestamps[i] > timestamps[i - 1], 'Timestamps must be sorted in ascending order');
    }

    assert.equal(retrieved[0].description, 'First symptom');
    assert.equal(retrieved[retrieved.length - 1].description, 'Sixth symptom');
  });

  it('rejects duplicate explicit timestamps for the same patient but allows them across patients', () => {
    const ts = '2026-12-15T10:00:00.000Z';
    repo.createSymptomLog({ patientId: 'PAT-1', description: 'Headache', severity: 5, timestamp: ts });

    assert.throws(() => {
      repo.createSymptomLog({ patientId: 'PAT-1', description: 'Dizziness', severity: 4, timestamp: ts });
    }, ConflictError);

    // Same timestamp for a different patient succeeds
    const other = repo.createSymptomLog({ patientId: 'PAT-2', description: 'Cough', severity: 3, timestamp: ts });
    assert.equal(other.patientId, 'PAT-2');
  });

  it('auto-generates unique timestamps when omitted during rapid inserts', () => {
    const created = [];
    for (let i = 0; i < 6; i += 1) {
      created.push(
        repo.createSymptomLog({
          patientId: 'PAT-RAPID',
          description: `Rapid log #${i + 1}`,
          severity: (i % 10) + 1
        })
      );
    }

    const uniqueTimestamps = new Set(created.map((c) => c.timestamp));
    assert.equal(uniqueTimestamps.size, 6);
  });

  it('isolates logs by patient and supports deletion', () => {
    const a = repo.createSymptomLog({ patientId: 'PAT-A', description: 'Fatigue', severity: 4 });
    repo.createSymptomLog({ patientId: 'PAT-B', description: 'Nausea', severity: 6 });

    assert.equal(repo.getSymptomLogsByPatient('PAT-A').length, 1);
    assert.equal(repo.getSymptomLogsByPatient('PAT-B').length, 1);

    assert.equal(repo.deleteSymptomLog(a.id), true);
    assert.equal(repo.deleteSymptomLog(a.id), false);
    assert.equal(repo.getSymptomLogsByPatient('PAT-A').length, 0);
  });

  it('seeds demo database idempotently only when empty', () => {
    const first = seedDatabaseIfEmpty(repo, new Date('2026-12-21T10:00:00Z'));
    assert.ok(first >= 10);
    const second = seedDatabaseIfEmpty(repo, new Date('2026-12-21T10:00:00Z'));
    assert.equal(second, 0);
  });
});

describe('30-day symptom analytics', () => {
  it('computes 30 daily buckets with accurate daily averages and improving trend', () => {
    const ref = new Date('2026-12-21T12:00:00Z');
    const logs = [
      { id: 1, description: 'Headache', severity: 8, timestamp: '2026-12-01T09:00:00.000Z' },
      { id: 2, description: 'Headache', severity: 6, timestamp: '2026-12-01T18:00:00.000Z' },
      { id: 3, description: 'Fatigue', severity: 4, timestamp: '2026-12-10T10:00:00.000Z' },
      { id: 4, description: 'Mild ache', severity: 2, timestamp: '2026-12-20T09:00:00.000Z' },
      { id: 5, description: 'Old log outside 30d', severity: 10, timestamp: '2026-10-01T09:00:00.000Z' }
    ];

    const { dailyTrend, summary } = analyzeSymptoms(logs, ref);
    assert.equal(dailyTrend.length, 30);

    const dec1 = dailyTrend.find((d) => d.date === '2026-12-01');
    assert.equal(dec1.count, 2);
    assert.equal(dec1.averageSeverity, 7);
    assert.equal(dec1.minSeverity, 6);
    assert.equal(dec1.maxSeverity, 8);

    const dec20 = dailyTrend.find((d) => d.date === '2026-12-20');
    assert.equal(dec20.averageSeverity, 2);

    assert.equal(summary.totalLogs, 5);
    assert.equal(summary.last30DaysCount, 4);
    assert.equal(summary.last30DaysAverage, 5);
    assert.equal(summary.trendDirection, 'improving');
    assert.equal(summary.topSymptoms[0].description, 'Headache');
    assert.equal(summary.topSymptoms[0].count, 2);
  });
});
