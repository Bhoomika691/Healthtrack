'use strict';

const PATIENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MAX_PATIENT_ID_LENGTH = 64;
const MAX_DESCRIPTION_LENGTH = 500;
const MIN_SEVERITY = 1;
const MAX_SEVERITY = 10;
const MAX_FUTURE_TOLERANCE_MS = 24 * 60 * 60 * 1000;

/**
 * Validates and normalizes a patient ID.
 * @param {unknown} rawPatientId
 * @returns {{ valid: boolean, value?: string, error?: string }}
 */
function validatePatientId(rawPatientId) {
  if (typeof rawPatientId !== 'string') {
    return { valid: false, error: 'Patient ID is required and must be a string.' };
  }

  const trimmed = rawPatientId.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: 'Patient ID cannot be empty.' };
  }

  if (trimmed.length > MAX_PATIENT_ID_LENGTH) {
    return {
      valid: false,
      error: `Patient ID must be at most ${MAX_PATIENT_ID_LENGTH} characters.`
    };
  }

  if (!PATIENT_ID_PATTERN.test(trimmed)) {
    return {
      valid: false,
      error: 'Patient ID may only contain letters, numbers, dots, underscores, and hyphens, and must start with a letter or number.'
    };
  }

  return { valid: true, value: trimmed };
}

/**
 * Validates and parses a symptom severity integer in the range 1-10.
 * @param {unknown} rawSeverity
 * @returns {{ valid: boolean, value?: number, error?: string }}
 */
function validateSeverity(rawSeverity) {
  if (rawSeverity === undefined || rawSeverity === null || rawSeverity === '') {
    return { valid: false, error: 'Severity is required (integer between 1 and 10).' };
  }

  if (typeof rawSeverity === 'boolean' || typeof rawSeverity === 'object') {
    return { valid: false, error: 'Severity must be a whole number between 1 and 10.' };
  }

  if (typeof rawSeverity === 'string' && rawSeverity.trim() === '') {
    return { valid: false, error: 'Severity is required (integer between 1 and 10).' };
  }

  const parsed = Number(rawSeverity);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return { valid: false, error: 'Severity must be a whole number between 1 and 10.' };
  }

  if (parsed < MIN_SEVERITY || parsed > MAX_SEVERITY) {
    return {
      valid: false,
      error: `Severity must be between ${MIN_SEVERITY} and ${MAX_SEVERITY}.`
    };
  }

  return { valid: true, value: parsed };
}

/**
 * Validates an optional timestamp and normalizes it to UTC ISO-8601 format.
 * @param {unknown} rawTimestamp
 * @returns {{ valid: boolean, value?: string | null, error?: string }}
 */
function validateTimestamp(rawTimestamp) {
  if (rawTimestamp === undefined || rawTimestamp === null || rawTimestamp === '') {
    return { valid: true, value: null };
  }

  if (typeof rawTimestamp !== 'string' && typeof rawTimestamp !== 'number') {
    return { valid: false, error: 'Timestamp must be a valid ISO date string or Unix timestamp.' };
  }

  if (typeof rawTimestamp === 'string' && rawTimestamp.trim() === '') {
    return { valid: true, value: null };
  }

  const date = new Date(rawTimestamp);
  if (Number.isNaN(date.getTime())) {
    return { valid: false, error: 'Timestamp is not a valid date.' };
  }

  if (date.getTime() < Date.UTC(1970, 0, 1)) {
    return { valid: false, error: 'Timestamp cannot be earlier than 1970-01-01.' };
  }

  if (date.getTime() > Date.now() + MAX_FUTURE_TOLERANCE_MS) {
    return { valid: false, error: 'Timestamp cannot be more than 24 hours in the future.' };
  }

  return { valid: true, value: date.toISOString() };
}

/**
 * Validates a full symptom entry submission payload.
 * Accepts canonical camelCase keys as well as common snake_case aliases.
 * @param {unknown} payload
 * @returns {{ valid: boolean, data?: { patientId: string, description: string, severity: number, timestamp: string | null }, errors?: Record<string, string>, message?: string }}
 */
function validateSymptomPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      valid: false,
      errors: { payload: 'Request body must be a JSON object.' },
      message: 'Request body must be a JSON object.'
    };
  }

  const errors = {};

  const rawPatientId = payload.patientId ?? payload.patient_id;
  const patientResult = validatePatientId(rawPatientId);
  if (!patientResult.valid) {
    errors.patientId = patientResult.error;
  }

  const rawDescription =
    payload.description ?? payload.symptomDescription ?? payload.symptom_description;
  let description = '';
  if (typeof rawDescription !== 'string') {
    errors.description = 'Symptom description is required and must be a string.';
  } else {
    description = rawDescription.trim();
    if (description.length === 0) {
      errors.description = 'Symptom description cannot be empty.';
    } else if (description.length > MAX_DESCRIPTION_LENGTH) {
      errors.description = `Symptom description must be at most ${MAX_DESCRIPTION_LENGTH} characters.`;
    }
  }

  const severityResult = validateSeverity(payload.severity);
  if (!severityResult.valid) {
    errors.severity = severityResult.error;
  }

  const timestampResult = validateTimestamp(payload.timestamp);
  if (!timestampResult.valid) {
    errors.timestamp = timestampResult.error;
  }

  if (Object.keys(errors).length > 0) {
    const message = Object.values(errors).join(' ');
    return { valid: false, errors, message };
  }

  return {
    valid: true,
    data: {
      patientId: patientResult.value,
      description,
      severity: severityResult.value,
      timestamp: timestampResult.value
    }
  };
}

/**
 * Validates a positive integer record ID.
 * @param {string | number} rawId
 * @returns {{ valid: boolean, value?: number, error?: string }}
 */
function validateLogId(rawId) {
  const num = Number(rawId);
  if (!Number.isInteger(num) || num <= 0 || String(rawId).trim() === '') {
    return { valid: false, error: 'Log ID must be a positive integer.' };
  }
  return { valid: true, value: num };
}

module.exports = {
  MIN_SEVERITY,
  MAX_SEVERITY,
  MAX_DESCRIPTION_LENGTH,
  MAX_PATIENT_ID_LENGTH,
  validatePatientId,
  validateSeverity,
  validateTimestamp,
  validateSymptomPayload,
  validateLogId
};
