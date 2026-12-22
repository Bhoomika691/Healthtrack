'use strict';

const { createDatabase } = require('./db');

/**
 * Generates UTC ISO timestamps relative to a reference date so demo data
 * always populates the last 30 days accurately.
 */
function buildRelativeIso(daysAgo, hourUtc, minuteUtc, referenceDate = new Date()) {
  const baseUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
    hourUtc,
    minuteUtc,
    0,
    0
  );
  return new Date(baseUtc - daysAgo * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Builds realistic demo symptom entries for two patients across the last 30 days.
 */
function getDemoSeedEntries(referenceDate = new Date()) {
  return [
    // PAT-1001: Gradual recovery trend over the last 30 days (14 unique timestamps)
    { patientId: 'PAT-1001', description: 'Throbbing frontal headache', severity: 8, timestamp: buildRelativeIso(28, 9, 15, referenceDate) },
    { patientId: 'PAT-1001', description: 'Fatigue and low energy', severity: 7, timestamp: buildRelativeIso(26, 14, 30, referenceDate) },
    { patientId: 'PAT-1001', description: 'Throbbing frontal headache', severity: 7, timestamp: buildRelativeIso(23, 10, 0, referenceDate) },
    { patientId: 'PAT-1001', description: 'Mild nausea after lunch', severity: 6, timestamp: buildRelativeIso(23, 15, 20, referenceDate) },
    { patientId: 'PAT-1001', description: 'Neck stiffness', severity: 6, timestamp: buildRelativeIso(20, 8, 45, referenceDate) },
    { patientId: 'PAT-1001', description: 'Fatigue and low energy', severity: 7, timestamp: buildRelativeIso(17, 17, 10, referenceDate) },
    { patientId: 'PAT-1001', description: 'Light sensitivity', severity: 5, timestamp: buildRelativeIso(14, 11, 5, referenceDate) },
    { patientId: 'PAT-1001', description: 'Tension headache', severity: 6, timestamp: buildRelativeIso(14, 18, 40, referenceDate) },
    { patientId: 'PAT-1001', description: 'Mild dizziness on standing', severity: 5, timestamp: buildRelativeIso(11, 9, 50, referenceDate) },
    { patientId: 'PAT-1001', description: 'Tension headache', severity: 4, timestamp: buildRelativeIso(8, 13, 15, referenceDate) },
    { patientId: 'PAT-1001', description: 'Fatigue and low energy', severity: 4, timestamp: buildRelativeIso(6, 16, 0, referenceDate) },
    { patientId: 'PAT-1001', description: 'Mild headache', severity: 3, timestamp: buildRelativeIso(3, 10, 30, referenceDate) },
    { patientId: 'PAT-1001', description: 'Mild neck tension', severity: 3, timestamp: buildRelativeIso(1, 14, 20, referenceDate) },
    { patientId: 'PAT-1001', description: 'Slight afternoon fatigue', severity: 2, timestamp: buildRelativeIso(0, 8, 15, referenceDate) },

    // PAT-1002: Respiratory flare-up pattern (6 unique timestamps)
    { patientId: 'PAT-1002', description: 'Dry persistent cough', severity: 3, timestamp: buildRelativeIso(24, 8, 0, referenceDate) },
    { patientId: 'PAT-1002', description: 'Dry persistent cough', severity: 4, timestamp: buildRelativeIso(18, 20, 15, referenceDate) },
    { patientId: 'PAT-1002', description: 'Chest tightness', severity: 5, timestamp: buildRelativeIso(12, 7, 45, referenceDate) },
    { patientId: 'PAT-1002', description: 'Shortness of breath on stairs', severity: 7, timestamp: buildRelativeIso(7, 11, 30, referenceDate) },
    { patientId: 'PAT-1002', description: 'Dry persistent cough', severity: 6, timestamp: buildRelativeIso(3, 21, 10, referenceDate) },
    { patientId: 'PAT-1002', description: 'Wheezing in morning', severity: 7, timestamp: buildRelativeIso(1, 7, 20, referenceDate) }
  ];
}

/**
 * Seeds the database only if it is currently empty.
 * @returns {number} Number of inserted rows.
 */
function seedDatabaseIfEmpty(repository, referenceDate = new Date()) {
  if (repository.countAllLogs() > 0) {
    return 0;
  }

  const entries = getDemoSeedEntries(referenceDate);
  let inserted = 0;
  for (const entry of entries) {
    repository.createSymptomLog(entry);
    inserted += 1;
  }
  return inserted;
}

if (require.main === module) {
  const repo = createDatabase();
  const inserted = seedDatabaseIfEmpty(repo);
  if (inserted > 0) {
    console.log(`Seeded ${inserted} symptom logs across demo patients PAT-1001 and PAT-1002.`);
  } else {
    console.log('Database already contains symptom logs; skipping seed.');
  }
  repo.close();
}

module.exports = {
  getDemoSeedEntries,
  seedDatabaseIfEmpty
};
