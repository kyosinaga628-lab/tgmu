// Local preview / editing server. Not used in production (the site is served
// statically by Vercel); it only listens on localhost.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3001;
const HOST = process.env.HOST || '127.0.0.1';
const PROJECT_ROOT = path.resolve(__dirname);
const DATA_FILE = path.join(PROJECT_ROOT, 'data.json');
const MAX_BODY_BYTES = 2 * 1024 * 1024;

// Only these file types are served; anything else (e.g. .md, .url) is 404.
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
};

// Files that exist in the project but must never be served.
const BLOCKED_FILES = new Set(['server.js', 'diff.txt']);

const baseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function send(res, status, contentType, body) {
  res.writeHead(status, { ...baseHeaders, 'Content-Type': contentType });
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj));
}

function sendNotFound(res) {
  send(res, 404, 'text/plain; charset=utf-8', 'Not Found');
}

// Maps a request URL to a file inside PROJECT_ROOT, or returns null if it must not be served.
function resolveStaticPath(reqUrl) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(reqUrl, 'http://localhost').pathname);
  } catch (e) {
    return null;
  }
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const resolved = path.resolve(PROJECT_ROOT, '.' + urlPath);
  const relative = path.relative(PROJECT_ROOT, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;

  const segments = relative.split(path.sep);
  if (segments.some(s => s.startsWith('.'))) return null; // .git, .env, .vercelignore ...
  if (BLOCKED_FILES.has(relative)) return null;
  if (!mimeTypes[path.extname(resolved).toLowerCase()]) return null;
  return resolved;
}

function handleGet(req, res) {
  const filePath = resolveStaticPath(req.url);
  if (!filePath) return sendNotFound(res);

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return sendNotFound(res);
      console.error(error);
      return send(res, 500, 'text/plain; charset=utf-8', 'Internal Server Error');
    }
    send(res, 200, mimeTypes[path.extname(filePath).toLowerCase()], content);
  });
}

function hashesMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function handleSave(req, res) {
  // Requiring application/json forces a CORS preflight, so other sites cannot post here.
  const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return sendJson(res, 415, { success: false, message: 'Content-Type must be application/json' });
  }

  const chunks = [];
  let size = 0;
  let aborted = false;
  req.on('data', chunk => {
    if (aborted) return;
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      aborted = true;
      sendJson(res, 413, { success: false, message: 'Payload too large' });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (aborted) return;
    let json;
    try {
      json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (e) {
      return sendJson(res, 400, { success: false, message: 'Invalid JSON payload' });
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      return sendJson(res, 400, { success: false, message: 'Invalid JSON payload' });
    }

    fs.readFile(DATA_FILE, 'utf8', (err, data) => {
      if (err) {
        console.error(err);
        return sendJson(res, 500, { success: false, message: 'Server file read error' });
      }

      let current = {};
      try {
        current = JSON.parse(data);
      } catch (e) {
        // A broken data.json has no hash, so the save below is refused.
      }

      const serverHash = current.admin && current.admin.passwordHash;
      const clientHash = json.admin && json.admin.passwordHash;
      if (!hashesMatch(serverHash, clientHash)) {
        return sendJson(res, 403, { success: false, message: 'Invalid Admin Password.' });
      }

      fs.writeFile(DATA_FILE, JSON.stringify(json, null, 2), 'utf8', (writeErr) => {
        if (writeErr) {
          console.error(writeErr);
          return sendJson(res, 500, { success: false, message: 'Failed to write file' });
        }
        console.log('Data saved successfully');
        sendJson(res, 200, { success: true, message: 'Data saved successfully' });
      });
    });
  });
}

const server = http.createServer((req, res) => {
  console.log(`${req.method} ${req.url}`);
  const pathname = req.url.split('?')[0];

  if (req.method === 'GET' || req.method === 'HEAD') {
    handleGet(req, res);
  } else if (req.method === 'POST' && pathname === '/api/save') {
    handleSave(req, res);
  } else {
    send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}/`);
  console.log(`To edit content, visit http://${HOST}:${PORT}/admin.html`);
});
