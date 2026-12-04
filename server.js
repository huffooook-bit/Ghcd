const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

const DB_PATH = path.join(__dirname, 'db.json');

function loadDB() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      const init = { accounts: [], games: [], friends: [] };
      fs.writeFileSync(DB_PATH, JSON.stringify(init, null, 2));
      return init;
    }
    const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    return {
      accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
      games: Array.isArray(raw.games) ? raw.games : [],
      friends: Array.isArray(raw.friends) ? raw.friends : []
    };
  } catch {
    return { accounts: [], games: [], friends: [] };
  }
}

function saveDB(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function hashPass(pass) {
  return crypto.createHash('sha256').update(String(pass)).digest('hex');
}

function makeToken(accountId) {
  return Buffer.from(`${accountId}:${crypto.randomBytes(16).toString('hex')}`).toString('base64');
}

function getAuthAccount(req, db) {
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  return db.accounts.find((a) => a.token === token) || null;
}

// ===== AUTH & TÀI KHOẢN =====
app.post('/api/auth/register', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    return res.status(400).json({ error: 'Nhập tên tài khoản và mật khẩu' });
  }

  const db = loadDB();
  if (db.accounts.some((a) => a.username.toLowerCase() === username.toLowerCase())) {
    return res.status(409).json({ error: 'Tên tài khoản đã tồn tại' });
  }

  const id = Date.now();
  const token = makeToken(id);
  const acc = {
    id,
    username,
    passwordHash: hashPass(password),
    token,
    currentGameId: null
  };
  db.accounts.push(acc);
  saveDB(db);

  res.json({
    token,
    account: { id: acc.id, username: acc.username }
  });
});

app.post('/api/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    return res.status(400).json({ error: 'Nhập tên tài khoản và mật khẩu' });
  }

  const db = loadDB();
  const acc = db.accounts.find(
    (a) => a.username.toLowerCase() === username.toLowerCase() && a.passwordHash === hashPass(password)
  );
  if (!acc) {
    return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu' });
  }

  acc.token = makeToken(acc.id);
  saveDB(db);

  res.json({
    token: acc.token,
    account: { id: acc.id, username: acc.username }
  });
});

app.get('/api/me', (req, res) => {
  const db = loadDB();
  const acc = getAuthAccount(req, db);
  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });

  const myGames = db.games.filter((g) => String(g.ownerId) === String(acc.id));
  const currentGame = myGames.find((g) => String(g.id) === String(acc.currentGameId)) || myGames[0] || null;

  res.json({
    account: { id: acc.id, username: acc.username },
    games: myGames,
    currentGame
  });
});

// ===== MULTIPLAYER (EXPRESS THUẦN - KHÔNG CẦN CÀI THƯ VIỆN NGOÀI) =====
const mpRooms = new Map();
let nextMpId = 1;
const MP_TIMEOUT_MS = 5000;

function getMpRoom(gameId) {
  const key = String(gameId);
  if (!mpRooms.has(key)) mpRooms.set(key, new Map());
  return mpRooms.get(key);
}

function cleanRoom(room) {
  const now = Date.now();
  for (const [pid, p] of room.entries()) {
    if (now - p.lastSeen > MP_TIMEOUT_MS) {
      room.delete(pid);
    }
  }
}

app.post('/api/room/join', (req, res) => {
  const { gameId, username, pos, rot } = req.body || {};
  if (!gameId) return res.status(400).json({ error: 'Thiếu gameId' });

  const room = getMpRoom(gameId);
  cleanRoom(room);

  const playerId = String(nextMpId++);
  const player = {
    id: playerId,
    username: String(username || 'Player_' + playerId).slice(0, 24),
    pos: Array.isArray(pos) && pos.length >= 3 ? pos.map(Number) : [0, 5, 0],
    rot: Array.isArray(rot) && rot.length >= 3 ? rot.map(Number) : [0, 0, 0],
    lastSeen: Date.now()
  };

  room.set(playerId, player);

  const players = [];
  for (const p of room.values()) {
    players.push({ id: p.id, username: p.username, pos: p.pos, rot: p.rot });
  }

  res.json({ playerId, count: room.size, players });
});

app.post('/api/room/sync', (req, res) => {
  const { gameId, playerId, username, pos, rot } = req.body || {};
  if (!gameId || !playerId) return res.status(400).json({ error: 'Thiếu gameId hoặc playerId' });

  const room = getMpRoom(gameId);
  cleanRoom(room);

  const pid = String(playerId);
  let player = room.get(pid);
  if (!player) {
    player = {
      id: pid,
      username: String(username || 'Player_' + pid).slice(0, 24),
      pos: [0, 5, 0],
      rot: [0, 0, 0],
      lastSeen: Date.now()
    };
    room.set(pid, player);
  }

  if (Array.isArray(pos) && pos.length >= 3) {
    player.pos = [Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0];
  }
  if (Array.isArray(rot) && rot.length >= 3) {
    player.rot = [Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0];
  }
  player.lastSeen = Date.now();

  const others = [];
  for (const p of room.values()) {
    if (p.id !== pid) {
      others.push({ id: p.id, username: p.username, pos: p.pos, rot: p.rot });
    }
  }

  res.json({ count: room.size, players: others });
});

app.post('/api/room/leave', (req, res) => {
  const { gameId, playerId } = req.body || {};
  if (gameId && playerId) {
    const room = mpRooms.get(String(gameId));
    if (room) {
      room.delete(String(playerId));
      if (room.size === 0) mpRooms.delete(String(gameId));
    }
  }
  res.json({ ok: true });
});

app.get('/api/online', (req, res) => {
  const counts = {};
  for (const [gid, room] of mpRooms.entries()) {
    cleanRoom(room);
    if (room.size > 0) counts[gid] = room.size;
    else mpRooms.delete(gid);
  }
  res.json(counts);
});

// ===== GAMES & WORKSPACE =====
app.get('/games', (req, res) => {
  const db = loadDB();
  const list = db.games.map((g) => {
    const room = mpRooms.get(String(g.id));
    if (room) cleanRoom(room);
    const livePlayers = room ? room.size : (g.players || 0);
    return {
      id: g.id,
      ownerId: g.ownerId || null,
      name: g.name || 'Untitled',
      desc: g.desc || '',
      thumb: g.thumb || '',
      bg: g.bg || '',
      like: g.like ?? 0,
      players: livePlayers
    };
  });
  res.json(list);
});

app.get('/games/:id', (req, res) => {
  const db = loadDB();
  const game = db.games.find((g) => String(g.id) === String(req.params.id));
  if (!game) return res.status(404).json({ error: 'Không tìm thấy game' });
  res.json(game);
});

app.post('/games', (req, res) => {
  const db = loadDB();
  const acc = getAuthAccount(req, db);
  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });

  const { id, name, desc, thumb, bg, workspace } = req.body || {};
  let game = id ? db.games.find((g) => String(g.id) === String(id)) : null;

  if (game) {
    if (String(game.ownerId) !== String(acc.id)) {
      return res.status(403).json({ error: 'Không có quyền sửa game này' });
    }
    if (name !== undefined) game.name = String(name);
    if (desc !== undefined) game.desc = String(desc);
    if (thumb !== undefined) game.thumb = String(thumb);
    if (bg !== undefined) game.bg = String(bg);
    if (workspace !== undefined) game.workspace = workspace;
    game.updatedAt = Date.now();
  } else {
    game = {
      id: Date.now(),
      ownerId: acc.id,
      name: String(name || 'Game mới'),
      desc: String(desc || ''),
      thumb: String(thumb || ''),
      bg: String(bg || ''),
      like: 0,
      players: 0,
      workspace: workspace || { name: 'Workspace', className: 'Folder', children: [] },
      updatedAt: Date.now()
    };
    db.games.push(game);
  }

  acc.currentGameId = game.id;
  saveDB(db);
  res.json(game);
});

app.get('/friends', (req, res) => {
  const db = loadDB();
  res.json(db.friends);
});

app.get('/', (req, res) => {
  res.json({ ok: true, service: 'BlockWorld API' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('BlockWorld server listening on port', PORT);
});
