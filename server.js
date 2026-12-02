const http = require("http");
const { VOCAB_ENTRIES } = require("./vocab");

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
      : 1;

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

  const qty = extractAmount(message);
  const hasBot = normMsg.includes("bot") || zWords.some((w) => normalize(w).includes("bot"));
  const hasGiam = normMsg.includes("giam") || entrySignPresent(matches, "m");

  // Xác định hướng xử lý chính theo z (bớt/tăng) và m (giảm)
  let actionMode = "neutral";
  if (hasBot) actionMode = "z_bot";
  else if (hasGiam) actionMode = "m_giam";
  else if (zWords.length > 0 && mWords.length === 0) actionMode = "z_sign";
  else if (mWords.length > 0 && zWords.length === 0) actionMode = "m_sign";

  return {
    message,
    matches,
    zWords,
    mWords,
    hasBot,
    hasGiam,
    actionMode,
    quantity: qty,
  };
}

function entrySignPresent(matches, sign) {
  return matches.some((m) => m.sign === sign);
}

// Ghép mảnh code Luau dựa trên mã khớp + hướng z/m + số lượng
function buildLuauFromAnalysis(analysis) {
  const { matches, actionMode, quantity } = analysis;
  if (matches.length === 0) return "";

  const codes = new Set(matches.map((m) => m.code));
  const stepVal = quantity.amount === "all" ? '"all"' : quantity.amount;
  const lines = [];

  lines.push(`local soLuong = ${stepVal}`);

  if (actionMode === "z_bot" || actionMode === "m_giam") {
    const signTag = actionMode === "z_bot" ? "z (bot)" : "m (giam)";
    lines.push(`-- Xu ly theo tin hieu ${signTag}, muc: ${quantity.scale}`);
    lines.push(`local giaTri = math.max(0, 10 - (type(soLuong) == "number" and soLuong or 1))`);
    lines.push(`print("Cap nhat sau ${signTag}:", giaTri)`);
  } else if (codes.has("1a.0.z") || codes.has("1a.1.z")) {
    lines.push(`-- Tao / them theo ma 1a (z)`);
    lines.push(`local ds = {}`);
    lines.push(`for i = 1, (type(soLuong) == "number" and soLuong or 1) do`);
    lines.push(`\ttable.insert(ds, i)`);
    lines.push(`end`);
  }

  if (Array.from(codes).some((c) => c.startsWith("1b."))) {
    lines.push(`-- Di chuyen theo ma 1b`);
    lines.push(`local huong = Vector3.new(0, 0, -1)`);
    lines.push(`print("Huong di chuyen:", huong, "muc:", soLuong)`);
  }

  if (Array.from(codes).some((c) => c.startsWith("3b."))) {
    lines.push(`-- Bien / dieu kien theo ma 3b`);
    lines.push(`if soLuong ~= nil then`);
    lines.push(`\tprint("Gia tri hop le:", soLuong)`);
    lines.push(`end`);
  }

  if (lines.length === 1) {
    const summaryCodes = matches.map((m) => `${m.code}[${m.sign}]`).join(", ");
    lines.push(`-- Ma khop: ${summaryCodes}`);
    lines.push(`print("Da nhan yeu cau:", soLuong)`);
  }

  return lines.join("\n");
}

function formatReply(analysis, luauCode) {
  if (!analysis.message.trim()) {
    return "Nhap noi dung can xu ly (vi du: bot nhieu, giam 2, them 3).";
  }

  if (analysis.matches.length === 0) {
    return `Khong tim thay tu nao trong vocab.js cho: "${analysis.message}".`;
  }

  const matchedSummary = analysis.matches
    .map((m) => `${m.code} (${m.sign || "-"}): ${m.words.join(", ")}`)
    .join(" | ");

  const qtyInfo = `so=${analysis.quantity.amount} (${analysis.quantity.scale})`;
  const modeInfo = `che_do=${analysis.actionMode}`;

  if (!luauCode) {
    return `Khop: ${matchedSummary} | ${qtyInfo} | ${modeInfo}`;
  }

  return [
    `Khop: ${matchedSummary} | ${qtyInfo} | ${modeInfo}`,
    "```luau",
    luauCode,
    "```",
  ].join("\n");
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
        sendJson(res, 413, { error: "Payload qua lon." });
        req.destroy();
      }
    });

    req.on("end", () => {
      if (tooLarge) return;
      try {
        const parsed = rawBody ? JSON.parse(rawBody) : {};
        const message = typeof parsed.message === "string" ? parsed.message : "";
        const analysis = analyzeInput(message);
        const luauCode = buildLuauFromAnalysis(analysis);
        const reply = formatReply(analysis, luauCode);

        return sendJson(res, 200, {
          reply,
          luauCode,
          analysis,
        });
      } catch {
        return sendJson(res, 400, { error: "JSON khong hop le." });
      }
    });

    req.on("error", () => {
      if (!res.headersSent) {
        sendJson(res, 400, { error: "Loi doc du lieu request." });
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
