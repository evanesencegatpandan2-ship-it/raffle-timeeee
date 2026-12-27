
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const rooms = new Map();

function makeCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function send(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function getBody(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
  });
}

function publicRoom(room) {
  return {
    code: room.code,
    participants: room.participants,
    winners: room.winners,
    drawCount: room.drawCount
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/create' && req.method === 'POST') {
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();

    const room = {
      code,
      participants: [],
      winners: [],
      drawCount: 0
    };

    rooms.set(code, room);
    return send(res, 200, { ok: true, room: publicRoom(room) });
  }

  if (url.pathname === '/api/join' && req.method === 'POST') {
    const body = await getBody(req);
    const room = rooms.get(String(body.code || '').toUpperCase());
    const name = String(body.name || '').trim();

    if (!room) return send(res, 404, { error: 'Room not found.' });
    if (!name) return send(res, 400, { error: 'Enter your name.' });

    if (room.participants.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      return send(res, 409, { error: 'Name already joined.' });
    }

    const participant = {
      id: crypto.randomBytes(12).toString('hex'),
      name
    };

    room.participants.push(participant);
    return send(res, 200, {
      ok: true,
      participant,
      room: publicRoom(room)
    });
  }

  if (url.pathname === '/api/room' && req.method === 'GET') {
    const room = rooms.get(String(url.searchParams.get('code') || '').toUpperCase());
    if (!room) return send(res, 404, { error: 'Room not found.' });
    return send(res, 200, { ok: true, room: publicRoom(room) });
  }

  if (url.pathname === '/api/draw' && req.method === 'POST') {
    const body = await getBody(req);
    const room = rooms.get(String(body.code || '').toUpperCase());

    if (!room) return send(res, 404, { error: 'Room not found.' });

    const remaining = room.participants.filter(
      p => !room.winners.some(w => w.id === p.id)
    );

    if (!remaining.length) {
      return send(res, 400, { error: 'Everyone has already won!' });
    }

    const winner = remaining[Math.floor(Math.random() * remaining.length)];

    room.winners.push({
      ...winner,
      drawNumber: ++room.drawCount,
      date: new Date().toISOString()
    });

    return send(res, 200, {
      ok: true,
      winner,
      room: publicRoom(room)
    });
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    fs.readFile('index.html', (err, data) => {
      if (err) {
        res.writeHead(500);
        return res.end('index.html not found');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  send(res, 404, { error: 'Not found.' });
});

server.listen(PORT, () => {
  console.log(`Family Raffle running on port ${PORT}`);
});
