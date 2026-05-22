const fs = require('fs');
const http = require('http');
const path = require('path');
const { PokerTable } = require('./gameEngine');

const PORT = process.env.PORT || 3000;
const PUBLIC_URL = normalizePublicUrl(process.env.PUBLIC_URL || '');
const PUBLIC_DIR = path.join(__dirname, 'public');
const table = new PokerTable();
const streams = new Map();

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
};

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...corsHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...extra,
  };
}

function normalizePublicUrl(value) {
  const trimmed = String(value || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : '';
  } catch (error) {
    return '';
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('请求体过大。'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error('请求格式不是有效 JSON。'));
      }
    });
    req.on('error', reject);
  });
}

function sendState(stream, room) {
  const payload = table.sanitize(room, stream.clientId);
  stream.res.write(`event: roomState\ndata: ${JSON.stringify(payload)}\n\n`);
}

function emitRoom(room) {
  for (const stream of streams.values()) {
    if (stream.roomId === room.id) {
      sendState(stream, room);
    }
  }
}

function addStream(req, res, roomId, clientId) {
  const room = table.getRoom(roomId);
  if (!room) {
    json(res, 404, { error: '房间不存在。' });
    return;
  }

  const streamId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  table.joinRoom(room.id, clientId, undefined, streamId);

  res.writeHead(200, {
    ...corsHeaders(),
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const stream = { id: streamId, roomId: room.id, clientId, res };
  streams.set(streamId, stream);
  sendState(stream, room);
  emitRoom(room);

  req.on('close', () => {
    streams.delete(streamId);
    const changedRoom = table.disconnect(streamId);
    if (changedRoom) emitRoom(changedRoom);
  });
}

async function handleApi(req, res, url) {
  try {
    if (req.method === 'GET' && url.pathname === '/api/config') {
      json(res, 200, { publicUrl: PUBLIC_URL });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/rooms') {
      const body = await readBody(req);
      const room = table.createRoom();
      table.joinRoom(room.id, body.clientId, body.name, null);
      json(res, 201, { roomId: room.id, state: table.sanitize(room, body.clientId) });
      return;
    }

    const stateMatch = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/state$/i);
    if (req.method === 'GET' && stateMatch) {
      const clientId = url.searchParams.get('clientId');
      const room = table.getRoom(stateMatch[1]);
      if (!room) {
        json(res, 404, { error: '房间不存在。' });
        return;
      }
      json(res, 200, { state: table.sanitize(room, clientId) });
      return;
    }

    const readyMatch = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/ready$/i);
    if (req.method === 'POST' && readyMatch) {
      const body = await readBody(req);
      const room = table.setReady(readyMatch[1], body.clientId, body.ready);
      emitRoom(room);
      json(res, 200, { state: table.sanitize(room, body.clientId) });
      return;
    }

    const actionMatch = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/action$/i);
    if (req.method === 'POST' && actionMatch) {
      const body = await readBody(req);
      const room = table.playerAction(actionMatch[1], body.clientId, body.action);
      emitRoom(room);
      json(res, 200, { state: table.sanitize(room, body.clientId) });
      return;
    }

    const joinMatch = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/join$/i);
    if (req.method === 'POST' && joinMatch) {
      const body = await readBody(req);
      const result = table.joinRoom(joinMatch[1], body.clientId, body.name, null);
      emitRoom(result.room);
      json(res, 200, { roomId: result.room.id, state: table.sanitize(result.room, body.clientId) });
      return;
    }

    json(res, 404, { error: '接口不存在。' });
  } catch (error) {
    json(res, 400, { error: error.message });
  }
}

function serveStatic(res, pathname) {
  const normalized = pathname === '/' || pathname.match(/^\/r\/[A-Z0-9]+$/i) ? '/index.html' : pathname;
  const resolved = path.resolve(PUBLIC_DIR, `.${decodeURIComponent(normalized)}`);

  if (!resolved.startsWith(PUBLIC_DIR)) {
    json(res, 403, { error: '禁止访问。' });
    return;
  }

  fs.readFile(resolved, (error, data) => {
    if (error) {
      json(res, 404, { error: '文件不存在。' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(resolved)] || 'application/octet-stream',
      'Content-Length': data.length,
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders());
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/healthz') {
    json(res, 200, { ok: true });
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url);
    return;
  }

  const eventsMatch = url.pathname.match(/^\/events\/([A-Z0-9]+)\/([^/]+)$/i);
  if (req.method === 'GET' && eventsMatch) {
    addStream(req, res, eventsMatch[1], decodeURIComponent(eventsMatch[2]));
    return;
  }

  if (req.method !== 'GET') {
    json(res, 405, { error: '方法不允许。' });
    return;
  }

  serveStatic(res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`Two-player poker room running at http://localhost:${PORT}`);
});
