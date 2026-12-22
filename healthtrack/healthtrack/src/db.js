'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
    this.statusCode = 409;
  }
}

const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'healthtrack.db');

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS symptom_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id TEXT NOT NULL,
    description TEXT NOT NULL CHECK(length(trim(description)) > 0),
    severity INTEGER NOT NULL CHECK(severity >= 1 AND severity <= 10),
    timestamp TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(patient_id, timestamp)
  );

  CREATE INDEX IF NOT EXISTS idx_symptom_logs_patient_time
    ON symptom_logs (patient_id, timestamp ASC);
`;

/**
 * Creates a SQLite-backed HealthTrack database repository.
 * @param {string} [dbPath] Absolute path to SQLite file or ':memory:' for tests.
 */
function createDatabase(dbPath = process.env.HEALTHTRACK_DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA_SQL);

  const insertStmt = db.prepare(`
    INSERT INTO symptom_logs (patient_id, description, severity, timestamp, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const existsAtTimestampStmt = db.prepare(`
    SELECT 1 FROM symptom_logs WHERE patient_id = ? AND timestamp = ? LIMIT 1
  `);

  const selectByIdStmt = db.prepare(`
    SELECT
      id,
      patient_id AS patientId,
      description,
      severity,
      timestamp,
      created_at AS createdAt
    FROM symptom_logs
    WHERE id = ?
  `);

  const selectByPatientStmt = db.prepare(`
    SELECT
      id,
      patient_id AS patientId,
      description,
      severity,
      timestamp,
      created_at AS createdAt
    FROM symptom_logs
    WHERE patient_id = ?
    ORDER BY timestamp ASC, id ASC
  `);

  const deleteByIdStmt = db.prepare(`
    DELETE FROM symptom_logs WHERE id = ?
  `);

  const listPatientsStmt = db.prepare(`
    SELECT
      patient_id AS patientId,
      COUNT(*) AS logCount,
      MAX(timestamp) AS latestTimestamp,
      ROUND(AVG(severity), 2) AS averageSeverity
    FROM symptom_logs
    GROUP BY patient_id
    ORDER BY MAX(timestamp) DESC, patient_id ASC
  `);

  const countAllStmt = db.prepare(`
    SELECT COUNT(*) AS count FROM symptom_logs
  `);

  /**
   * Inserts a new symptom log for a patient.
   * When timestamp is omitted, automatically guarantees uniqueness by advancing +1ms if needed.
   */
  function createSymptomLog({ patientId, description, severity, timestamp = null }) {
    const nowIso = new Date().toISOString();

    if (timestamp) {
      const normalizedTs = new Date(timestamp).toISOString();
      try {
        const result = insertStmt.run(patientId, description, severity, normalizedTs, nowIso);
        return selectByIdStmt.get(Number(result.lastInsertRowid));
      } catch (err) {
        if (err && String(err.message).includes('UNIQUE constraint failed')) {
          throw new ConflictError(
            `A symptom log already exists for patient "${patientId}" at timestamp ${normalizedTs}. Please use a unique timestamp.`
          );
        }
        throw err;
      }
    }

    let candidateMs = Date.now();
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidateIso = new Date(candidateMs).toISOString();
      const exists = existsAtTimestampStmt.get(patientId, candidateIso);
      if (!exists) {
        try {
          const result = insertStmt.run(patientId, description, severity, candidateIso, nowIso);
          return selectByIdStmt.get(Number(result.lastInsertRowid));
        } catch (err) {
          if (err && String(err.message).includes('UNIQUE constraint failed')) {
            candidateMs += 1;
            continue;
          }
          throw err;
        }
      }
      candidateMs += 1;
    }

    throw new ConflictError('Could not allocate a unique timestamp for this symptom entry.');
  }

  /**
   * Returns all symptom logs for a patient sorted in ascending order by timestamp.
   */
  function getSymptomLogsByPatient(patientId) {
    return selectByPatientStmt.all(patientId);
  }

  /**
   * Deletes a symptom log by ID.
   * @returns {boolean} true if a row was deleted.
   */
  function deleteSymptomLog(id) {
    const result = deleteByIdStmt.run(id);
    return Number(result.changes) > 0;
  }

  /**
   * Lists distinct patients with basic aggregate metrics.
   */
  function listPatients() {
    return listPatientsStmt.all();
  }

  /**
   * Returns total count of symptom log rows across all patients.
   */
  function countAllLogs() {
    const row = countAllStmt.get();
    return Number(row ? row.count : 0);
  }

  function close() {
    db.close();
  }

  return {
    dbPath,
    createSymptomLog,
    getSymptomLogsByPatient,
    deleteSymptomLog,
    listPatients,
    countAllLogs,
    close
  };
}

module.exports = {
  DEFAULT_DB_PATH,
  ConflictError,
  createDatabase
};
