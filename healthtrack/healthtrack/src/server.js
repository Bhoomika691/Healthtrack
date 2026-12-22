'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');

const { createDatabase, ConflictError } = require('./db');
const { validatePatientId, validateSymptomPayload, validateLogId } = require('./validation');
const { analyzeSymptoms } = require('./analytics');
const { seedDatabaseIfEmpty } = require('./seed');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_BODY_BYTES = 64 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

class HttpError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * Sends a JSON response with standard security and CORS headers.
 */
function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(payload);
}

/**
 * Reads and parses a JSON request body with strict byte-size protection.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        req.destroy();
        reject(new HttpError(413, `Request payload exceeds the ${MAX_BODY_BYTES}-byte limit.`));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw.trim().length === 0) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, 'Invalid JSON payload. Please check your request body syntax.'));
      }
    });

    req.on('error', () => {
      reject(new HttpError(400, 'Failed to read request body.'));
    });
  });
}

/**
 * Serves static assets from the public/ directory with path-traversal protection.
 */
function serveStaticFile(reqPath, res) {
  const requested = reqPath === '/' ? '/index.html' : reqPath;
  let decoded;
  try {
    decoded = decodeURIComponent(requested);
  } catch {
    sendJson(res, 400, { error: 'Malformed URL path.' });
    return;
  }

  const resolvedPath = path.resolve(PUBLIC_DIR, `.${decoded}`);
  if (!resolvedPath.startsWith(PUBLIC_DIR + path.sep) && resolvedPath !== path.join(PUBLIC_DIR, 'index.html')) {
    sendJson(res, 403, { error: 'Forbidden.' });
    return;
  }

  fs.stat(resolvedPath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      // Fall back to index.html only for non-API navigation paths without a file extension
      if (!path.extname(decoded)) {
        const indexPath = path.join(PUBLIC_DIR, 'index.html');
        fs.readFile(indexPath, (indexErr, data) => {
          if (indexErr) {
            sendJson(res, 404, { error: 'Not found.' });
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': data.length,
            'X-Content-Type-Options': 'nosniff'
          });
          res.end(data);
        });
        return;
      }
      sendJson(res, 404, { error: 'Resource not found.' });
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(resolvedPath, (readErr, data) => {
      if (readErr) {
        sendJson(res, 500, { error: 'Failed to read static asset.' });
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': data.length,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=300'
      });
      res.end(data);
    });
  });
}

/**
 * Helper to fetch and return a patient's sorted logs along with 30-day trend & summary.
 */
function handleGetPatientSymptoms(repository, rawPatientId, res, referenceDate) {
  const idCheck = validatePatientId(rawPatientId);
  if (!idCheck.valid) {
    sendJson(res, 400, {
      error: idCheck.error,
      errors: { patientId: idCheck.error }
    });
    return;
  }

  const patientId = idCheck.value;
  const symptoms = repository.getSymptomLogsByPatient(patientId);
  const { dailyTrend, summary } = analyzeSymptoms(symptoms, referenceDate);

  sendJson(res, 200, {
    patientId,
    count: symptoms.length,
    sortOrder: 'asc',
    symptoms,
    dailyTrend,
    summary
  });
}

/**
 * Creates a configured Node HTTP server bound to the provided repository.
 */
function createAppServer(repository, options = {}) {
  const getReferenceDate = options.getReferenceDate || (() => new Date());

  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url || '/', `http://${host}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      if (method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end();
        return;
      }

      // Health check
      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'HealthTrack API',
          timestamp: new Date().toISOString()
        });
        return;
      }

      // List patients with summary metadata
      if (method === 'GET' && pathname === '/api/patients') {
        const patients = repository.listPatients();
        sendJson(res, 200, { patients });
        return;
      }

      // GET /api/patients/:patientId/symptoms (RESTful alias)
      const patientSymptomsMatch = pathname.match(/^\/api\/patients\/([^/]+)\/symptoms$/);
      if (method === 'GET' && patientSymptomsMatch) {
        let decodedId;
        try {
          decodedId = decodeURIComponent(patientSymptomsMatch[1]);
        } catch {
          sendJson(res, 400, { error: 'Malformed patient ID in URL.' });
          return;
        }
        handleGetPatientSymptoms(repository, decodedId, res, getReferenceDate());
        return;
      }

      // GET /api/symptoms?patientId=...
      if (method === 'GET' && pathname === '/api/symptoms') {
        const rawPatientId = url.searchParams.get('patientId') ?? url.searchParams.get('patient_id');
        if (!rawPatientId) {
          sendJson(res, 400, {
            error: 'Query parameter "patientId" is required.',
            errors: { patientId: 'Query parameter "patientId" is required.' }
          });
          return;
        }
        handleGetPatientSymptoms(repository, rawPatientId, res, getReferenceDate());
        return;
      }

      // POST /api/symptoms
      if (method === 'POST' && pathname === '/api/symptoms') {
        const body = await readJsonBody(req);
        const validation = validateSymptomPayload(body);
        if (!validation.valid) {
          sendJson(res, 400, {
            error: validation.message,
            errors: validation.errors
          });
          return;
        }

        const entry = repository.createSymptomLog(validation.data);
        sendJson(res, 201, {
          message: 'Symptom entry logged successfully.',
          entry
        });
        return;
      }

      // DELETE /api/symptoms/:id
      const deleteMatch = pathname.match(/^\/api\/symptoms\/([^/]+)$/);
      if (method === 'DELETE' && deleteMatch) {
        const idCheck = validateLogId(deleteMatch[1]);
        if (!idCheck.valid) {
          sendJson(res, 400, { error: idCheck.error });
          return;
        }

        const deleted = repository.deleteSymptomLog(idCheck.value);
        if (!deleted) {
          sendJson(res, 404, { error: `Symptom log with ID ${idCheck.value} was not found.` });
          return;
        }

        sendJson(res, 200, {
          message: 'Symptom entry deleted successfully.',
          deletedId: idCheck.value
        });
        return;
      }

      // Unknown API route
      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: `API endpoint not found: ${method} ${pathname}` });
        return;
      }

      // Static front-end assets
      if (method === 'GET' || method === 'HEAD') {
        serveStaticFile(pathname, res);
        return;
      }

      sendJson(res, 405, { error: `Method ${method} is not allowed on ${pathname}.` });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.statusCode, { error: err.message, ...(err.details ? { errors: err.details } : {}) });
        return;
      }
      if (err instanceof ConflictError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      console.error('Unhandled server error:', err);
      sendJson(res, 500, { error: 'An unexpected server error occurred. Please try again later.' });
    }
  });

  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const repository = createDatabase();

  const shouldSeed = process.env.HEALTHTRACK_SKIP_SEED !== 'true';
  if (shouldSeed) {
    const inserted = seedDatabaseIfEmpty(repository);
    if (inserted > 0) {
      console.log(`Seeded ${inserted} initial demo symptom logs (PAT-1001, PAT-1002).`);
    }
  }

  const server = createAppServer(repository);

  server.listen(port, host, () => {
    console.log(`HealthTrack server running at http://${host}:${port}`);
  });

  const shutdown = () => {
    console.log('\nShutting down HealthTrack server...');
    server.close(() => {
      repository.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = {
  createAppServer
};
