const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

function resolveDBPath() {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  const railwayVol = '/data';
  try {
    if (fs.existsSync(railwayVol)) {
      return path.join(railwayVol, 'db.json');
    }
  } catch {}
  return path.join(__dirname, 'data', 'db.json');
}

const DB_PATH = resolveDBPath();

function ensureDBFile() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const init = { accounts: [], games: [], friends: [], assets: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(init, null, 2), 'utf8');
  }
}

function loadDB() {
  ensureDBFile();
  try {
    const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    return {
      accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
      games: Array.isArray(raw.games) ? raw.games : [],
      friends: Array.isArray(raw.friends) ? raw.friends : [],
      assets: Array.isArray(raw.assets) ? raw.assets : []
    };
  } catch {
    return { accounts: [], games: [], friends: [], assets: [] };
  }
}

function saveDB(db) {
  ensureDBFile();
  const tmpPath = DB_PATH + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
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

// ===== MÀU NHÂN VẬT =====
const AVATAR_KEYS = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];

// Trả về object màu hợp lệ (số nguyên 0..0xFFFFFF cho từng bộ phận) hoặc null nếu không hợp lệ
function sanitizeColors(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {};
  for (const k of AVATAR_KEYS) {
    const v = Number(c[k]);
    if (!Number.isInteger(v) || v < 0 || v > 0xffffff) return null;
    out[k] = v;
  }
  return out;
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
    currentGameId: null,
    avatar: null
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
    avatar: acc.avatar || null,
    games: myGames,
    currentGame
  });
});

// Lưu màu nhân vật của tài khoản đang đăng nhập
app.post('/api/avatar', (req, res) => {
  const db = loadDB();
  const acc = getAuthAccount(req, db);
  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });

  const colors = sanitizeColors(req.body?.colors);
  if (!colors) return res.status(400).json({ error: 'Màu không hợp lệ' });

  acc.avatar = colors;
  saveDB(db);
  res.json({ ok: true, avatar: colors });
});

// ===== INVENTORY: MESH / IMAGE / MODEL / SOUND CỦA TÀI KHOẢN =====
const ASSET_KINDS = ['mesh', 'image', 'model', 'sound'];
const ASSET_MAX_BYTES = 10 * 1024 * 1024;   // 10MB / file
const ASSET_MAX_COUNT = 200;                // tối đa / tài khoản

function assetsDir() {
  const d = path.join(path.dirname(DB_PATH), 'assets');
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  return d;
}

// ID kiểu Roblox: số 10 chữ số tăng dần. Dùng dạng  assetid://<id>
function newAssetId(db) {
  let max = 1000000000;
  for (const a of db.assets) { const n = Number(a.id); if (Number.isFinite(n) && n > max) max = n; }
  return String(max + 1);
}
const ASSET_ID_RE = /^[A-Za-z0-9]{1,32}$/;

function publicAsset(a) {
  return { id: a.id, assetId: 'assetid://' + a.id, kind: a.kind, name: a.name, mime: a.mime, size: a.size, createdAt: a.createdAt, url: `/api/assets/${a.id}/file` };
}

// Danh sách asset của tôi (không kèm dữ liệu file)
app.get('/api/assets', (req, res) => {
  const db = loadDB();
  const acc = getAuthAccount(req, db);
  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });
  const kind = String(req.query.kind || '');
  const list = db.assets
    .filter((a) => String(a.ownerId) === String(acc.id) && (!kind || a.kind === kind))
    .sort((x, y) => y.createdAt - x.createdAt)
    .map(publicAsset);
  res.json({ assets: list });
});

// Xuất (upload) 1 file lên tài khoản. body: { kind, name, mime, data }  (data = dataURL hoặc base64)
app.post('/api/assets', (req, res) => {
  const db = loadDB();
  const acc = getAuthAccount(req, db);
  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });

  const kind = String(req.body?.kind || '');
  if (!ASSET_KINDS.includes(kind)) return res.status(400).json({ error: 'Loại file không hợp lệ' });

  const raw = String(req.body?.data || '');
  const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(raw);
  const b64 = m ? m[3] : raw;
  let buf;
  try { buf = Buffer.from(b64, 'base64'); } catch { return res.status(400).json({ error: 'Dữ liệu file lỗi' }); }
  if (!buf.length) return res.status(400).json({ error: 'File rỗng' });
  if (buf.length > ASSET_MAX_BYTES) return res.status(413).json({ error: 'File quá lớn (tối đa 10MB)' });

  const mine = db.assets.filter((a) => String(a.ownerId) === String(acc.id));
  if (mine.length >= ASSET_MAX_COUNT) return res.status(403).json({ error: 'Inventory đã đầy (tối đa ' + ASSET_MAX_COUNT + ' file)' });

  const id = newAssetId(db);
  const mime = String(req.body?.mime || (m && m[1]) || 'application/octet-stream').slice(0, 100);
  const name = String(req.body?.name || 'file').replace(/[\r\n]/g, ' ').trim().slice(0, 80) || 'file';

  try {
    fs.writeFileSync(path.join(assetsDir(), id), buf);
  } catch (e) {
    return res.status(500).json({ error: 'Không ghi được file trên server' });
  }
  const asset = { id, ownerId: acc.id, kind, name, mime, size: buf.length, createdAt: Date.now() };
  db.assets.push(asset);
  saveDB(db);
  res.json({ ok: true, asset: publicAsset(asset) });
});

// Tải file (công khai theo id ngẫu nhiên khó đoán, để game/ảnh/âm thanh dùng thẳng được)
function serveAsset(req, res) {
  const id = String(req.params.id || '');
  if (!ASSET_ID_RE.test(id)) return res.status(400).json({ error: 'id không hợp lệ' });
  const db = loadDB();
  const a = db.assets.find((x) => x.id === id);
  if (!a) return res.status(404).json({ error: 'Không tìm thấy file' });
  const file = path.join(assetsDir(), id);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'File đã mất trên server' });
  res.setHeader('Content-Type', a.mime || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.sendFile(file);
}
app.get('/api/assets/:id/file', serveAsset);
app.get('/asset/:id', serveAsset);   // assetid://<id>  ->  <server>/asset/<id>

app.delete('/api/assets/:id', (req, res) => {
  const db = loadDB();
  const acc = getAuthAccount(req, db);
  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });
  const id = String(req.params.id || '');
  const idx = db.assets.findIndex((x) => x.id === id);
  if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy file' });
  if (String(db.assets[idx].ownerId) !== String(acc.id)) return res.status(403).json({ error: 'Không có quyền xoá file này' });
  db.assets.splice(idx, 1);
  saveDB(db);
  if (ASSET_ID_RE.test(id)) { try { fs.unlinkSync(path.join(assetsDir(), id)); } catch {} }
  res.json({ ok: true });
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

function publicPlayer(p) {
  return { id: p.id, username: p.username, pos: p.pos, rot: p.rot, colors: p.colors || null };
}

app.post('/api/room/join', (req, res) => {
  const { gameId, username, pos, rot, colors } = req.body || {};
  if (!gameId) return res.status(400).json({ error: 'Thiếu gameId' });

  const room = getMpRoom(gameId);
  cleanRoom(room);

  const playerId = String(nextMpId++);
  const player = {
    id: playerId,
    username: String(username || 'Player_' + playerId).slice(0, 24),
    pos: Array.isArray(pos) && pos.length >= 3 ? pos.map(Number) : [0, 5, 0],
    rot: Array.isArray(rot) && rot.length >= 3 ? rot.map(Number) : [0, 0, 0],
    colors: sanitizeColors(colors),
    lastSeen: Date.now()
  };

  room.set(playerId, player);

  const players = [];
  for (const p of room.values()) {
    players.push(publicPlayer(p));
  }

  res.json({ playerId, count: room.size, players });
});

app.post('/api/room/sync', (req, res) => {
  const { gameId, playerId, username, pos, rot, colors } = req.body || {};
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
      colors: null,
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
  const cs = sanitizeColors(colors);
  if (cs) player.colors = cs;
  player.lastSeen = Date.now();

  const others = [];
  for (const p of room.values()) {
    if (p.id !== pid) {
      others.push(publicPlayer(p));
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

function upsertGameHandler(req, res) {
  const db = loadDB();
  let acc = getAuthAccount(req, db);

  if (!acc && req.body?.username) {
    const uname = String(req.body.username).trim().toLowerCase();
    acc = db.accounts.find((a) => a.username.toLowerCase() === uname) || null;
  }

  if (!acc) return res.status(401).json({ error: 'Chưa đăng nhập' });

  const { id, name, title, desc, description, thumb, bg, workspace, map } = req.body || {};
  const gameName = String(name ?? title ?? 'Game mới').trim() || 'Game mới';
  const gameDesc = String(desc ?? description ?? '');
  const gameWorkspace = workspace ?? map;

  let game = id ? db.games.find((g) => String(g.id) === String(id)) : null;

  if (game) {
    if (game.ownerId && String(game.ownerId) !== String(acc.id)) {
      return res.status(403).json({ error: 'Không có quyền sửa game này' });
    }
    game.ownerId = game.ownerId || acc.id;
    if (name !== undefined || title !== undefined) game.name = gameName;
    if (desc !== undefined || description !== undefined) game.desc = gameDesc;
    if (thumb !== undefined) game.thumb = String(thumb);
    if (bg !== undefined) game.bg = String(bg);
    if (gameWorkspace !== undefined) game.workspace = gameWorkspace;
    game.updatedAt = Date.now();
  } else {
    game = {
      id: Date.now(),
      ownerId: acc.id,
      name: gameName,
      desc: gameDesc,
      thumb: String(thumb || ''),
      bg: String(bg || ''),
      like: 0,
      players: 0,
      workspace: gameWorkspace || { name: 'Workspace', className: 'Folder', children: [] },
      updatedAt: Date.now()
    };
    db.games.push(game);
  }

  acc.currentGameId = game.id;
  saveDB(db);
  res.json({ ok: true, id: game.id, game });
}

app.post('/api/games/save', upsertGameHandler);
app.post('/games', upsertGameHandler);

app.get('/friends', (req, res) => {
  const db = loadDB();
  res.json(db.friends);
});

app.get('/', (req, res) => {
  res.json({ ok: true, service: 'BlockWorld API', storage: DB_PATH });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('BlockWorld server listening on port', PORT, '| DB:', DB_PATH);
});
