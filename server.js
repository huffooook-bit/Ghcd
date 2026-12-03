const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, "db.json");

app.use(cors({
  origin: true,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.options("*", cors());
app.use(express.json({ limit: "50mb" }));

function readDB() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      const init = { accounts: [], games: [] };
      fs.writeFileSync(DB_PATH, JSON.stringify(init, null, 2));
      return init;
    }
    const raw = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    return {
      accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
      games: Array.isArray(raw.games) ? raw.games : []
    };
  } catch {
    return { accounts: [], games: [] };
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf8");
}

function hashPw(pw) {
  return crypto.createHash("sha256").update(String(pw)).digest("hex");
}

function makeToken() {
  return crypto.randomBytes(24).toString("hex");
}

function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return res.status(401).json({ error: "Thiếu token" });

  const db = readDB();
  const acc = db.accounts.find(a => a.token === token);
  if (!acc) return res.status(401).json({ error: "Token không hợp lệ" });

  req.account = acc;
  req.db = db;
  next();
}

function emptyWorkspace() {
  return {
    name: "Workspace",
    className: "Workspace",
    children: []
  };
}

// Health check
app.get("/api/health", (req, res) => {
  res.json({ ok: true, time: Date.now() });
});

// Đăng ký acc game
app.post("/api/auth/register", (req, res) => {
  const { username, password } = req.body || {};
  const uname = String(username || "").trim();
  if (!uname || !password) {
    return res.status(400).json({ error: "Nhập username và password" });
  }

  const db = readDB();
  if (db.accounts.some(a => a.username.toLowerCase() === uname.toLowerCase())) {
    return res.status(409).json({ error: "Tài khoản đã tồn tại" });
  }

  const acc = {
    id: Date.now(),
    username: uname,
    passwordHash: hashPw(password),
    token: makeToken(),
    currentGameId: null
  };

  db.accounts.push(acc);
  writeDB(db);

  res.status(201).json({
    token: acc.token,
    account: { id: acc.id, username: acc.username, currentGameId: acc.currentGameId }
  });
});

// Đăng nhập acc game
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body || {};
  const uname = String(username || "").trim();
  const db = readDB();

  const acc = db.accounts.find(
    a => a.username.toLowerCase() === uname.toLowerCase() && a.passwordHash === hashPw(password || "")
  );
  if (!acc) return res.status(401).json({ error: "Sai tài khoản hoặc mật khẩu" });

  acc.token = makeToken();
  writeDB(db);

  res.json({
    token: acc.token,
    account: { id: acc.id, username: acc.username, currentGameId: acc.currentGameId }
  });
});

// Lấy thông tin acc + game đang làm + toàn bộ game của acc
app.get("/api/me", auth, (req, res) => {
  const myGames = req.db.games.filter(g => g.accountId === req.account.id);
  const currentGame = myGames.find(g => String(g.id) === String(req.account.currentGameId)) || myGames[0] || null;

  res.json({
    account: {
      id: req.account.id,
      username: req.account.username,
      currentGameId: currentGame ? currentGame.id : null
    },
    currentGame,
    games: myGames
  });
});

// Danh sách game công khai cho BlockWorld
app.get("/games", (req, res) => {
  const db = readDB();
  res.json(db.games);
});

// Lấy chi tiết 1 game (kèm toàn bộ cây workspace)
app.get("/games/:id", (req, res) => {
  const db = readDB();
  const game = db.games.find(g => String(g.id) === String(req.params.id));
  if (!game) return res.status(404).json({ error: "Không tìm thấy game" });
  res.json(game);
});

// Tạo game mới hoặc lưu/ghi đè cây workspace của game đang làm
app.post("/api/games/save", auth, (req, res) => {
  const { gameId, name, workspace } = req.body || {};
  const tree = workspace && typeof workspace === "object" ? workspace : emptyWorkspace();

  let game = null;
  if (gameId) {
    game = req.db.games.find(
      g => String(g.id) === String(gameId) && g.accountId === req.account.id
    );
  }

  if (game) {
    if (name) game.name = String(name).trim();
    game.workspace = tree;
    game.updatedAt = Date.now();
  } else {
    game = {
      id: Date.now(),
      accountId: req.account.id,
      name: String(name || "Untitled").trim(),
      workspace: tree,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    req.db.games.unshift(game);
  }

  const acc = req.db.accounts.find(a => a.id === req.account.id);
  if (acc) acc.currentGameId = game.id;

  writeDB(req.db);
  res.json({ game, currentGameId: game.id });
});

// Đổi game đang làm hiện tại của acc
app.post("/api/games/select", auth, (req, res) => {
  const { gameId } = req.body || {};
  const game = req.db.games.find(
    g => String(g.id) === String(gameId) && g.accountId === req.account.id
  );
  if (!game) return res.status(404).json({ error: "Không tìm thấy game trong acc" });

  const acc = req.db.accounts.find(a => a.id === req.account.id);
  if (acc) acc.currentGameId = game.id;

  writeDB(req.db);
  res.json({ currentGameId: game.id, game });
});

// Xóa game khỏi acc
app.delete("/api/games/:id", auth, (req, res) => {
  const before = req.db.games.length;
  req.db.games = req.db.games.filter(
    g => !(String(g.id) === String(req.params.id) && g.accountId === req.account.id)
  );
  if (req.db.games.length === before) {
    return res.status(404).json({ error: "Không tìm thấy game" });
  }

  const acc = req.db.accounts.find(a => a.id === req.account.id);
  if (acc && String(acc.currentGameId) === String(req.params.id)) {
    const nextGame = req.db.games.find(g => g.accountId === req.account.id);
    acc.currentGameId = nextGame ? nextGame.id : null;
  }

  writeDB(req.db);
  res.json({ deleted: true, id: req.params.id, currentGameId: acc ? acc.currentGameId : null });
});

// Proxy asset / thumbnail từ Roblox cho Studio
app.get("/api/toolbox/asset-data/:id", async (req, res) => {
  const id = String(req.params.id || "").replace(/\D/g, "");
  if (!id) return res.status(400).json({ error: "ID không hợp lệ" });

  try {
    if (req.query.resolve === "image") {
      const thumbApi = `https://thumbnails.roblox.com/v1/assets?assetIds=${id}&returnPolicy=PlaceHolder&size=420x420&format=Png&isCircular=false`;
      const tRes = await fetch(thumbApi);
      const tJson = await tRes.json();
      const imgUrl = tJson?.data?.[0]?.imageUrl;
      if (imgUrl) {
        const imgRes = await fetch(imgUrl);
        const buf = Buffer.from(await imgRes.arrayBuffer());
        res.set("Content-Type", imgRes.headers.get("content-type") || "image/png");
        res.set("Cache-Control", "public, max-age=86400");
        return res.send(buf);
      }
    }

    const assetRes = await fetch(`https://assetdelivery.roblox.com/v1/asset/?id=${id}`, {
      headers: { "User-Agent": "Roblox/WinInet" }
    });
    if (!assetRes.ok) {
      return res.status(assetRes.status).json({ error: `Roblox HTTP ${assetRes.status}` });
    }

    const buf = Buffer.from(await assetRes.arrayBuffer());
    res.set("Content-Type", assetRes.headers.get("content-type") || "application/octet-stream");
    res.set("Cache-Control", "public, max-age=86400");
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/toolbox/search", async (req, res) => {
  const keyword = encodeURIComponent(req.query.q || "");
  try {
    const r = await fetch(`https://apis.roblox.com/toolbox-service/v1/marketplace/10?keyword=${keyword}&num=24`);
    const data = await r.json();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
