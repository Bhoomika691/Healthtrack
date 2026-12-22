'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  validatePatientId,
  validateSeverity,
  validateTimestamp,
  validateSymptomPayload,
  validateLogId
} = require('../src/validation');

describe('validatePatientId', () => {
  it('accepts valid patient IDs and trims whitespace', () => {
    assert.deepEqual(validatePatientId('  PAT-1001  '), { valid: true, value: 'PAT-1001' });
    assert.equal(validatePatientId('patient_42.a').valid, true);
    assert.equal(validatePatientId('99881').valid, true);
  });

  it('rejects empty, invalid characters, and overly long patient IDs', () => {
    assert.equal(validatePatientId('').valid, false);
    assert.equal(validatePatientId('   ').valid, false);
    assert.equal(validatePatientId(null).valid, false);
    assert.equal(validatePatientId('../etc/passwd').valid, false);
    assert.equal(validatePatientId('PAT 1001').valid, false);
    assert.equal(validatePatientId('A'.repeat(65)).valid, false);
  });
});

describe('validateSeverity', () => {
  it('accepts integers from 1 through 10 inclusive', () => {
    for (let s = 1; s <= 10; s += 1) {
      assert.deepEqual(validateSeverity(s), { valid: true, value: s });
    }
    assert.deepEqual(validateSeverity('7'), { valid: true, value: 7 });
  });

  it('rejects out-of-range, non-integer, boolean, and empty values', () => {
    const invalidValues = [0, 11, -3, 5.5, NaN, Infinity, '', '   ', 'high', null, undefined, true, false, {}, []];
    for (const val of invalidValues) {
      assert.equal(validateSeverity(val).valid, false, `Expected ${String(val)} to be invalid`);
    }
  });
});

describe('validateTimestamp', () => {
  it('treats omitted timestamp as null', () => {
    assert.deepEqual(validateTimestamp(undefined), { valid: true, value: null });
    assert.deepEqual(validateTimestamp(''), { valid: true, value: null });
    assert.deepEqual(validateTimestamp(null), { valid: true, value: null });
  });

  it('normalizes valid ISO strings to UTC ISO format', () => {
    const res = validateTimestamp('2026-12-01T10:30:00+02:00');
    assert.equal(res.valid, true);
    assert.equal(res.value, '2026-12-01T08:30:00.000Z');
  });

  it('rejects malformed dates and far-future timestamps', () => {
    assert.equal(validateTimestamp('not-a-date').valid, false);
    assert.equal(validateTimestamp('1969-12-31T00:00:00Z').valid, false);
    const farFuture = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    assert.equal(validateTimestamp(farFuture).valid, false);
  });
});

describe('validateSymptomPayload', () => {
  it('accepts valid canonical and snake_case payloads', () => {
    const res1 = validateSymptomPayload({
      patientId: 'PAT-1001',
      description: '  Persistent migraine  ',
      severity: 8,
      timestamp: '2026-12-10T09:00:00Z'
    });
    assert.equal(res1.valid, true);
    assert.deepEqual(res1.data, {
      patientId: 'PAT-1001',
      description: 'Persistent migraine',
      severity: 8,
      timestamp: '2026-12-10T09:00:00.000Z'
    });

    const res2 = validateSymptomPayload({
      patient_id: 'PAT-2002',
      symptom_description: 'Mild cough',
      severity: 2
    });
    assert.equal(res2.valid, true);
    assert.equal(res2.data.patientId, 'PAT-2002');
    assert.equal(res2.data.description, 'Mild cough');
  });

  it('rejects empty description, invalid severity, and non-object bodies', () => {
    const emptyDesc = validateSymptomPayload({ patientId: 'PAT-1', description: '   ', severity: 5 });
    assert.equal(emptyDesc.valid, false);
    assert.ok(emptyDesc.errors.description);

    const longDesc = validateSymptomPayload({ patientId: 'PAT-1', description: 'x'.repeat(501), severity: 5 });
    assert.equal(longDesc.valid, false);
    assert.ok(longDesc.errors.description);

    const badSev = validateSymptomPayload({ patientId: 'PAT-1', description: 'Fever', severity: 12 });
    assert.equal(badSev.valid, false);
    assert.ok(badSev.errors.severity);

    assert.equal(validateSymptomPayload(null).valid, false);
    assert.equal(validateSymptomPayload([]).valid, false);
  });
});

describe('validateLogId', () => {
  it('validates positive integer IDs', () => {
    assert.deepEqual(validateLogId('12'), { valid: true, value: 12 });
    assert.equal(validateLogId('0').valid, false);
    assert.equal(validateLogId('-5').valid, false);
    assert.equal(validateLogId('abc').valid, false);
    assert.equal(validateLogId('1.5').valid, false);
  });
});
