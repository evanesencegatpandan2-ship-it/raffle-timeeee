
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const DRAW_DURATION = 6000;

function makeCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function finishDraw(room) {
  if (!room.drawing) return;

  const elapsed = Date.now() - room.drawing.startedAt;

  if (elapsed >= room.drawing.duration) {
    const winner = room.drawing.winner;

    room.winners.push({
      ...winner,
      drawNumber: ++room.drawCount,
      date: new Date().toISOString()
    });

    room.lastWinner = {
      ...winner,
      drawNumber: room.drawCount
    };

    room.drawing = null;
  }
}

function publicRoom(room) {
  finishDraw(room);

  return {
    code: room.code,
    participants: room.participants,
    winners: room.winners,
    drawCount: room.drawCount,
    lastWinner: room.lastWinner,
    drawing: room.drawing ? {
      names: room.drawing.names,
      startedAt: room.drawing.startedAt,
      duration: room.drawing.duration
    } : null
  };
}

function send(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function getBody(req) {
  return new Promise(resolve => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        resolve({});
      }
    });
  });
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

    while (rooms.has(code)) {
      code = makeCode();
    }

    const room = {
      code,
      participants: [],
      winners: [],
      drawCount: 0,
      drawing: null,
      lastWinner: null
    };

    rooms.set(code, room);

    return send(res, 200, {
      ok: true,
      room: publicRoom(room)
    });
  }

  if (url.pathname === '/api/join' && req.method === 'POST') {
    const body = await getBody(req);
    const room = rooms.get(String(body.code || '').toUpperCase());
    const name = String(body.name || '').trim();

    if (!room) {
      return send(res, 404, { error: 'Room not found.' });
    }

    if (!name) {
      return send(res, 400, { error: 'Enter your name.' });
    }

    if (room.drawing) {
      return send(res, 400, {
        error: 'Please wait until the current draw is finished.'
      });
    }

    if (room.participants.some(
      p => p.name.toLowerCase() === name.toLowerCase()
    )) {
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
    const room = rooms.get(
      String(url.searchParams.get('code') || '').toUpperCase()
    );

    if (!room) {
      return send(res, 404, { error: 'Room not found.' });
    }

    return send(res, 200, {
      ok: true,
      room: publicRoom(room)
    });
  }

  if (url.pathname === '/api/draw' && req.method === 'POST') {
    const body = await getBody(req);
    const room = rooms.get(String(body.code || '').toUpperCase());

    if (!room) {
      return send(res, 404, { error: 'Room not found.' });
    }

    finishDraw(room);

    if (room.drawing) {
      return send(res, 400, {
        error: 'A draw is already in progress!'
      });
    }

    const remaining = room.participants.filter(
      p => !room.winners.some(w => w.id === p.id)
    );

    if (!remaining.length) {
      return send(res, 400, {
        error: 'Everyone has already won!'
      });
    }

    const winner = remaining[
      Math.floor(Math.random() * remaining.length)
    ];

    room.drawing = {
      names: remaining.map(p => p.name),
      winner,
      startedAt: Date.now(),
      duration: DRAW_DURATION
    };

    return send(res, 200, {
      ok: true,
      room: publicRoom(room)
    });
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    fs.readFile('index.html', (err, data) => {
      if (err) {
        res.writeHead(500);
        return res.end('index.html not found');
      }

      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8'
      });

      res.end(data);
    });

    return;
  }

  send(res, 404, { error: 'Not found.' });
});

server.listen(PORT, () => {
  console.log(`Family Raffle running on port ${PORT}`);
});
