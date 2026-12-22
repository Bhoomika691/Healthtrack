'use strict';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats a Date into UTC YYYY-MM-DD key.
 * @param {Date} date
 * @returns {string}
 */
function toUtcDateKey(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Formats a YYYY-MM-DD key into a short human-readable label like "Dec 21".
 * @param {string} dateKey
 * @returns {string}
 */
function formatShortDateLabel(dateKey) {
  const [, monthStr, dayStr] = dateKey.split('-');
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);
  return `${MONTH_NAMES[monthIdx] || monthStr} ${day}`;
}

/**
 * Rounds a number to 2 decimal places.
 * @param {number} value
 * @returns {number}
 */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Computes daily average symptom severity across the last `days` UTC days (inclusive of referenceDate).
 * @param {Array<{ description: string, severity: number, timestamp: string }>} symptoms
 * @param {number} [days=30]
 * @param {Date} [referenceDate=new Date()]
 */
function buildDailyTrend(symptoms, days = 30, referenceDate = new Date()) {
  const endUtc = new Date(Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  ));

  const buckets = new Map();
  const orderedKeys = [];

  for (let i = days - 1; i >= 0; i -= 1) {
    const dayDate = new Date(endUtc.getTime() - i * 24 * 60 * 60 * 1000);
    const key = toUtcDateKey(dayDate);
    orderedKeys.push(key);
    buckets.set(key, []);
  }

  for (const log of symptoms) {
    const dateKey = String(log.timestamp).slice(0, 10);
    if (buckets.has(dateKey)) {
      buckets.get(dateKey).push(log);
    }
  }

  return orderedKeys.map((date) => {
    const entries = buckets.get(date);
    if (entries.length === 0) {
      return {
        date,
        label: formatShortDateLabel(date),
        averageSeverity: null,
        minSeverity: null,
        maxSeverity: null,
        count: 0,
        symptoms: []
      };
    }

    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const entry of entries) {
      sum += entry.severity;
      if (entry.severity < min) min = entry.severity;
      if (entry.severity > max) max = entry.severity;
    }

    return {
      date,
      label: formatShortDateLabel(date),
      averageSeverity: round2(sum / entries.length),
      minSeverity: min,
      maxSeverity: max,
      count: entries.length,
      symptoms: entries.map((e) => e.description)
    };
  });
}

/**
 * Builds provider-facing summary statistics and insights from sorted symptom logs.
 * @param {Array<{ id?: number, description: string, severity: number, timestamp: string }>} symptoms
 * @param {ReturnType<typeof buildDailyTrend>} dailyTrend
 */
function buildSummary(symptoms, dailyTrend) {
  const totalLogs = symptoms.length;
  if (totalLogs === 0) {
    return {
      totalLogs: 0,
      allTimeAverage: null,
      last30DaysCount: 0,
      last30DaysAverage: null,
      daysLoggedInLast30: 0,
      peakSeverity: null,
      peakSymptom: null,
      peakTimestamp: null,
      latestEntry: null,
      trendDirection: 'insufficient_data',
      trendDelta: null,
      topSymptoms: []
    };
  }

  let totalSum = 0;
  let peak = symptoms[0];
  const windowDates = new Set(dailyTrend.map((d) => d.date));
  const recentLogs = [];
  const freqMap = new Map();

  for (const log of symptoms) {
    totalSum += log.severity;
    if (log.severity > peak.severity || (log.severity === peak.severity && log.timestamp > peak.timestamp)) {
      peak = log;
    }

    const dayKey = String(log.timestamp).slice(0, 10);
    if (windowDates.has(dayKey)) {
      recentLogs.push(log);
    }

    const normalized = log.description.trim().toLowerCase();
    const existing = freqMap.get(normalized);
    if (existing) {
      existing.count += 1;
      existing.severitySum += log.severity;
      if (log.timestamp > existing.lastLoggedAt) {
        existing.lastLoggedAt = log.timestamp;
      }
    } else {
      freqMap.set(normalized, {
        description: log.description.trim(),
        count: 1,
        severitySum: log.severity,
        lastLoggedAt: log.timestamp
      });
    }
  }

  const daysLoggedInLast30 = dailyTrend.filter((d) => d.count > 0).length;
  const last30DaysCount = recentLogs.length;
  const last30DaysAverage =
    last30DaysCount > 0
      ? round2(recentLogs.reduce((acc, item) => acc + item.severity, 0) / last30DaysCount)
      : null;

  let trendDirection = 'insufficient_data';
  let trendDelta = null;
  if (recentLogs.length >= 4) {
    const mid = Math.floor(recentLogs.length / 2);
    const earlier = recentLogs.slice(0, mid);
    const later = recentLogs.slice(mid);
    const earlierAvg = earlier.reduce((acc, item) => acc + item.severity, 0) / earlier.length;
    const laterAvg = later.reduce((acc, item) => acc + item.severity, 0) / later.length;
    trendDelta = round2(laterAvg - earlierAvg);
    if (trendDelta <= -0.5) {
      trendDirection = 'improving';
    } else if (trendDelta >= 0.5) {
      trendDirection = 'worsening';
    } else {
      trendDirection = 'stable';
    }
  }

  const topSymptoms = Array.from(freqMap.values())
    .map((item) => ({
      description: item.description,
      count: item.count,
      averageSeverity: round2(item.severitySum / item.count),
      lastLoggedAt: item.lastLoggedAt
    }))
    .sort((a, b) => b.count - a.count || b.averageSeverity - a.averageSeverity || a.description.localeCompare(b.description))
    .slice(0, 5);

  return {
    totalLogs,
    allTimeAverage: round2(totalSum / totalLogs),
    last30DaysCount,
    last30DaysAverage,
    daysLoggedInLast30,
    peakSeverity: peak.severity,
    peakSymptom: peak.description,
    peakTimestamp: peak.timestamp,
    latestEntry: symptoms[symptoms.length - 1],
    trendDirection,
    trendDelta,
    topSymptoms
  };
}

/**
 * Convenience helper returning both the 30-day daily trend and summary insights.
 * @param {Array<{ id?: number, description: string, severity: number, timestamp: string }>} symptoms
 * @param {Date} [referenceDate=new Date()]
 */
function analyzeSymptoms(symptoms, referenceDate = new Date()) {
  const dailyTrend = buildDailyTrend(symptoms, 30, referenceDate);
  const summary = buildSummary(symptoms, dailyTrend);
  return { dailyTrend, summary };
}

module.exports = {
  toUtcDateKey,
  formatShortDateLabel,
  buildDailyTrend,
  buildSummary,
  analyzeSymptoms
};
