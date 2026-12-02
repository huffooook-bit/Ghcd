const http = require("http");
const { VOCAB_ENTRIES } = require("./vocab");
const { runCustomLanguage } = require("./lang");

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const NUMBER_WORDS = {
  "0": 0, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5,
  "6": 6, "7": 7, "8": 8, "9": 9, "10": 10,
  "mot": 1, "hai": 2, "ba": 3, "bon": 4, "nam": 5,
  "sau": 6, "bay": 7, "tam": 8, "chin": 9, "muoi": 10,
};

function normalize(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(str) {
  const norm = normalize(str);
  if (!norm) return [];
  return norm.split(/[^\p{L}\p{N}_-]+/u).filter(Boolean);
}

function extractAmount(message) {
  const lower = String(message || "").toLowerCase();
  const norm = normalize(message);
  const tokens = new Set(tokenize(message));

  const digitHits = lower.match(/\b\d+(?:[.,]\d+)?\b/g) || [];
  const numbers = digitHits.map((n) => Number(n.replace(",", ".")));

  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    if (tokens.has(word) && !numbers.includes(val)) {
      numbers.push(val);
    }
  }

  const isAll = ["tat ca", "toan bo", "het", "sach", "moi", "full", "all"].some((k) =>
    norm.includes(k)
  );
  const isMany = ["nhieu", "lon", "to", "khung", "manh", "cuc", "qua", "cao"].some((k) =>
    tokens.has(k) || norm.includes(k)
  );
  const isFew = ["it", "nho", "be", "ti", "chut", "xiu", "nhe", "so", "thap"].some((k) =>
    tokens.has(k) || norm.includes(k)
  );

  let scale = "normal";
  if (isAll) scale = "all";
  else if (isMany && !isFew) scale = "many";
  else if (isFew && !isMany) scale = "few";

  const amount =
    numbers.length > 0
      ? numbers[0]
      : scale === "all"
      ? "all"
      : scale === "many"
      ? 10
      : scale === "few"
      ? 1
      : null;

  return { numbers, scale, amount };
}

function analyzeInput(message) {
  const normMsg = normalize(message);
  const msgTokens = new Set(tokenize(message));
  const entries = Array.isArray(VOCAB_ENTRIES) ? VOCAB_ENTRIES : [];

  const matches = [];
  const zWords = [];
  const mWords = [];

  for (const entry of entries) {
    const words = Array.isArray(entry.words) ? entry.words : [];
    const found = words.filter((w) => {
      const nw = normalize(w);
      if (!nw) return false;
      return nw.includes(" ") ? normMsg.includes(nw) : msgTokens.has(nw);
    });

    if (found.length > 0) {
      matches.push({
        code: entry.code,
        label: entry.label,
        sign: entry.sign || "",
        words: found,
      });

      if (entry.sign === "z") zWords.push(...found);
      if (entry.sign === "m") mWords.push(...found);
    }
  }

  const quantity = extractAmount(message);
  const hasBot = normMsg.includes("bot") || zWords.some((w) => normalize(w).includes("bot"));
  const hasGiam = normMsg.includes("giam") || matches.some((m) => m.sign === "m");

  let actionMode = "neutral";
  if (hasBot) actionMode = "z_bot";
  else if (hasGiam) actionMode = "m_giam";
  else if (zWords.length > 0 && mWords.length === 0) actionMode = "z_sign";
  else if (mWords.length > 0 && zWords.length === 0) actionMode = "m_sign";

  return {
    message,
    normalizedMessage: normMsg,
    matches,
    zWords,
    mWords,
    actionMode,
    quantity,
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body, "utf-8"),
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && (urlPath === "/" || urlPath === "/health")) {
    return sendJson(res, 200, {
      status: "ok",
      entriesCount: Array.isArray(VOCAB_ENTRIES) ? VOCAB_ENTRIES.length : 0,
      uptime: Math.floor(process.uptime()),
    });
  }

  if (req.method === "POST" && urlPath === "/chat") {
    let rawBody = "";
    let tooLarge = false;

    req.on("data", (chunk) => {
      if (tooLarge) return;
      rawBody += chunk;
      if (Buffer.byteLength(rawBody, "utf-8") > 1e6) {
        tooLarge = true;
        sendJson(res, 413, { error: "Payload quá lớn." });
        req.destroy();
      }
    });

    req.on("end", () => {
      if (tooLarge) return;
      try {
        const parsed = rawBody ? JSON.parse(rawBody) : {};
        const message = typeof parsed.message === "string" ? parsed.message : "";
        const analysis = analyzeInput(message);
        const langResult = runCustomLanguage(analysis, analysis.normalizedMessage);

        return sendJson(res, 200, {
          reply: langResult.reply,
          statement: langResult.statement,
          rule: langResult.rule,
          analysis,
        });
      } catch {
        return sendJson(res, 400, { error: "JSON không hợp lệ." });
      }
    });

    req.on("error", () => {
      if (!res.headersSent) {
        sendJson(res, 400, { error: "Lỗi đọc dữ liệu request." });
      }
    });

    return;
  }

  return sendJson(res, 404, { error: "Not found." });
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
});

server.listen(PORT, HOST, () => {
  console.log(`Server running on http://${HOST}:${PORT}`);
});
