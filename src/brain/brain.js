// Brain.js - tổng hợp code Luau & C++ qua AST/builder, trạng thái code (3 kiểu sửa),
// đoán/học từ lạ, không có yêu cầu cụ thể trả về "Không có yêu cầu cụ thể hãy yêu cầu để tôi hỗ trợ".

const { speakCandidates } = require("./mouthGenerator");
const { retrieveSemanticContext, embedText, cosineSimilarity } = require("./DataKnowledge");
const LuauLang = require("./LuauLang");
const CppLang = require("./CppLang");
const {
  AST,
  isCodeRequest: isLuauCodeRequest,
  toIdentifier,
  synthesizeLuauCode,
  validateAndRepairAST,
  emitBlock,
  verifyEmittedCode
} = LuauLang;

// ======================== CẤU HÌNH ========================
const CONFIG = {
  minConfidence: 0.35,
  minSnippetScore: 2,
  maxAlternatives: 2,
  rudePenalty: 100,
  guessBelow: 0.5,
  embedMin: 0.8,
  defaultReply: "Không có yêu cầu cụ thể hãy yêu cầu để tôi hỗ trợ"
};

// ======================== TIỆN ÍCH ========================
const L = "\\p{L}";
const wordRe = (w) => new RegExp(`(?<!${L})(?:${w})(?!${L})`, "iu");
const hasWord = (text, words) => wordRe(words).test(String(text || ""));

const RUDE = wordRe("mày|tao|tụi mày|bọn mày|thằng|con kia|đm|đmm|vcl|vl|đéo|cút|ngu");

function tokenizeWords(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean);
}

function normNum(n) {
  return String(n).replace(",", ".");
}

function extractNumbers(text) {
  return (String(text || "").match(/\d+(?:[.,]\d+)?/g) || []).map(normNum);
}

function normText(text) {
  return String(text || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
}

function textOf(m) {
  return typeof m === "string" ? m : m && m.text ? m.text : "";
}

function stripVi(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

function sanitizeCodeOutput(code, lang = "luau") {
  const clean = String(code || "")
    .replace(/^```[a-zA-Z0-9_+#-]*\n?|\n?```$/g, "")
    .trim();
  if (lang === "cpp") {
    return clean;
  }
  return clean.replace(/(^|\n)(\s*)Local\b/g, "$1$2local").trim();
}

function wrapCodeFence(code, lang = "luau") {
  const safeLang = lang === "cpp" ? "cpp" : "luau";
  const clean = sanitizeCodeOutput(code, safeLang);
  return "```" + safeLang + "\n" + clean + "\n```";
}

function result(sentence, extra = {}) {
  const cleanSentence = String(sentence ?? "");
  const confidence = extra.confidence ?? 0.9;
  const score = extra.score ?? Math.round(confidence * 100);
  return {
    chosenSentence: cleanSentence,
    bestScore: score,
    confidence,
    associatedWords: extra.associatedWords || [],
    candidatesRanked: extra.candidatesRanked || [
      { candidate: cleanSentence, score, confidence, signals: [extra.mode || "luật"] }
    ],
    selfCheck: extra.selfCheck || String(extra.mode || "luật"),
    dailyLinesCount: extra.dailyLinesCount || 0,
    mode: extra.mode || "luật",
    needsHelp: Boolean(extra.needsHelp),
    ...(extra.guesses ? { guesses: extra.guesses } : {})
  };
}

// ======================== KIẾN THỨC & ĐOÁN TỪ LẠ ========================
const CONCEPTS = {
  part: ["part", "khối", "gạch", "brick", "block", "cục"],
  button: ["button", "nút", "btn", "textbutton", "bấm", "nhấn", "click"],
  rainbow: ["rainbow", "cầu vồng", "hsv", "đổi màu"],
  color: ["color", "màu", "colour"],
  corner: ["bo góc", "corner", "uicorner", "góc tròn"],
  door: ["door", "cửa", "cổng", "gate"],
  coin: ["coin", "xu", "tiền", "money"],
  speed: ["speed", "tốc độ", "walkspeed", "chạy nhanh"],
  jump: ["jump", "nhảy", "jumppower"],
  health: ["health", "máu", "heal", "hồi máu"],
  damage: ["damage", "sát thương", "dame", "trừ máu"],
  teleport: ["teleport", "dịch chuyển", "tele"],
  checkpoint: ["checkpoint", "điểm hồi sinh", "spawn"],
  leaderstats: ["leaderstats", "bảng điểm", "score"],
  datastore: ["datastore", "lưu dữ liệu"],
  loop: ["loop", "lặp", "vòng lặp"],
  sound: ["sound", "âm thanh", "nhạc", "music"],
  camera: ["camera", "máy quay"],
  npc: ["npc", "quái", "enemy", "mob", "zombie"],
  gui: ["gui", "giao diện", "menu"],
  tween: ["tween", "hiệu ứng mượt", "animation"],
  platform: ["platform", "bệ", "sàn"],
  spin: ["spin", "xoay", "quay", "rotate"],
  timer: ["timer", "đếm ngược", "countdown", "đồng hồ"],
  remote: ["remote", "remoteevent", "remotefunction"],
  module: ["module", "modulescript"],
  aimbot: ["aimbot", "tự ngắm", "khóa mục tiêu", "fov"],
  esp: ["esp", "wallhack", "xuyên tường", "box"],
  hitbox: ["hitbox", "vùng va chạm"],
  noclip: ["noclip", "xuyên vật"],
  dash: ["dash", "lướt", "đột phá"],
  combo: ["combo", "liên kích", "chuỗi đòn"],
  cpp: ["c++", "cpp", "std", "iostream", "vector", "cout", "cin"],
  array: ["mảng", "array", "vector", "danh sách"],
  func: ["hàm", "function", "func"]
};

const COMMON = new Set((
  "tạo viết cho mình bạn một cái nhé với và thì là của này đó khi nếu để code script luau cpp giúp hãy như sao gì " +
  "không có làm được muốn cần tôi nó ra vào lên xuống mới thêm sửa đổi chạy trả về lại rồi đang đã sẽ rất quá " +
  "nữa nào đâu ai thế vậy ơi hôm nay trời đẹp the and for you please make create write"
).split(" "));

const LEARNED = new Map();

function learnWord(word, meaning) {
  const k = stripVi(word).trim();
  const v = String(meaning || "").trim().toLowerCase();
  if (k && v) LEARNED.set(k, v);
}

function exportLearned() {
  return Object.fromEntries(LEARNED);
}

function importLearned(obj = {}) {
  for (const [k, v] of Object.entries(obj || {})) learnWord(k, v);
}

function addConcept(canonical, synonyms = []) {
  CONCEPTS[canonical] = [canonical, ...synonyms.filter((s) => s !== canonical)];
}

const TEACH_RE = /^\s*(?:từ\s+)?["“'`]?([\p{L}\p{N}_+#]+)["”'`]?\s+(?:nghĩa là|có nghĩa là|tức là|=)\s+["“'`]?([\p{L}\p{N}_ +#]+?)["”'`]?\s*[.!]?\s*$/iu;

function tryTeach(text) {
  const m = TEACH_RE.exec(String(text || ""));
  if (!m) return null;
  learnWord(m[1], m[2]);
  return { word: m[1], meaning: m[2].trim() };
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[n];
}

function splitWords(text) {
  return String(text || "").match(/[\p{L}\p{N}_+#]+/gu) || [];
}

function buildConceptIndex() {
  const exact = new Map();
  const stripped = new Map();
  const multi = [];
  for (const [concept, syns] of Object.entries(CONCEPTS)) {
    for (const s of syns) {
      const low = s.toLowerCase();
      const st = stripVi(s);
      if (/\s/.test(st)) {
        multi.push(st);
        continue;
      }
      exact.set(low, concept);
      if (!stripped.has(st)) stripped.set(st, concept);
    }
  }
  return { exact, stripped, multi };
}

function guessUnknownWords(text, tokens = []) {
  const { exact, stripped, multi } = buildConceptIndex();
  const words = splitWords(text);
  const known = new Array(words.length).fill(false);

  const sw = words.map(stripVi);
  for (const phrase of multi) {
    const p = phrase.split(/\s+/);
    for (let i = 0; i + p.length <= sw.length; i++) {
      if (p.every((w, k) => sw[i + k] === w)) {
        for (let k = 0; k < p.length; k++) known[i + k] = true;
      }
    }
  }

  const tokenKnown = new Set(
    (tokens || []).filter((t) => t && t.known).map((t) => stripVi(t.word))
  );

  const guesses = [];
  const unresolved = [];
  const map = {};

  words.forEach((w, i) => {
    const low = w.toLowerCase();
    const st = sw[i];
    if (known[i] || /^\d/.test(w) || w.length < 2 || COMMON.has(low) || tokenKnown.has(st) || exact.has(low)) {
      return;
    }

    if (LEARNED.has(st)) {
      const meaning = LEARNED.get(st);
      guesses.push({ word: w, canonical: meaning, method: "đã học", confidence: 0.99, alternatives: [] });
      map[st] = meaning;
      return;
    }

    if (stripped.has(st)) {
      guesses.push({ word: w, canonical: stripped.get(st), method: "bỏ dấu", confidence: 0.92, alternatives: [] });
      map[st] = stripped.get(st);
      return;
    }

    const cands = [];
    for (const [syn, concept] of stripped) {
      if (syn.length < 3 || syn[0] !== st[0]) continue;
      const dist = levenshtein(st, syn);
      const maxD = st.length <= 4 ? 1 : st.length <= 8 ? 2 : 3;
      const prefix = st.length >= 4 && syn.startsWith(st);
      if (dist <= maxD || prefix) {
        const d = prefix ? Math.min(dist, 1) : dist;
        cands.push({
          concept,
          d,
          conf: Math.max(0.45, 1 - (d / Math.max(st.length, syn.length)) * 1.6)
        });
      }
    }
    cands.sort((a, b) => a.d - b.d || b.conf - a.conf);
    const uniq = [...new Map(cands.map((c) => [c.concept, c])).values()];
    if (uniq.length) {
      const best = uniq[0];
      guesses.push({
        word: w,
        canonical: best.concept,
        method: "gõ sai",
        confidence: Number(best.conf.toFixed(2)),
        alternatives: uniq.slice(1, 3).map((c) => c.concept)
      });
      map[st] = best.concept;
      return;
    }

    if (typeof embedText === "function" && typeof cosineSimilarity === "function") {
      const ev = embedText(w);
      let bestC = null;
      let bestS = 0;
      for (const [syn, concept] of stripped) {
        const s = cosineSimilarity(ev, embedText(syn));
        if (s > bestS) {
          bestS = s;
          bestC = concept;
        }
      }
      if (bestC && bestS >= CONFIG.embedMin) {
        guesses.push({
          word: w,
          canonical: bestC,
          method: "gần nghĩa",
          confidence: Number(Math.min(0.75, bestS).toFixed(2)),
          alternatives: []
        });
        map[st] = bestC;
        return;
      }
    }

    unresolved.push(w);
  });

  const corrected = String(text || "").replace(/[\p{L}\p{N}_+#]+/gu, (w) => map[stripVi(w)] || w);
  const avg = guesses.length
    ? guesses.reduce((s, g) => s + g.confidence, 0) / guesses.length
    : 0;

  return {
    original: text,
    corrected,
    guesses,
    unresolved,
    changed: guesses.length > 0,
    avgConfidence: Number(avg.toFixed(2)),
    map
  };
}

// ======================== TRẠNG THÁI CODE & 3 KIỂU SỬA ========================
const CODE_SESSION = {
  lang: "luau",       // "luau" | "cpp"
  target: null,       // Luau: "button" | "part" | "combat" ; C++: "program" | "vector" | "func" | "combat"
  createNew: false,
  corner: null,
  rainbow: false,
  rainbowSpeed: 0.25,
  spin: false,
  spinDeg: 90,
  damage: null,
  teleport: false,
  click: false,
  loopCount: 5,
  aimbot: false,
  esp: false,
  hitbox: false,
  noclip: false,
  dash: false,
  combo: false,
  cppSort: false,
  cppSum: true,
  cppFuncName: "tinhTong",
  historyStack: []
};

function cloneCodeState() {
  return {
    lang: CODE_SESSION.lang,
    target: CODE_SESSION.target,
    createNew: CODE_SESSION.createNew,
    corner: CODE_SESSION.corner,
    rainbow: CODE_SESSION.rainbow,
    rainbowSpeed: CODE_SESSION.rainbowSpeed,
    spin: CODE_SESSION.spin,
    spinDeg: CODE_SESSION.spinDeg,
    damage: CODE_SESSION.damage,
    teleport: CODE_SESSION.teleport,
    click: CODE_SESSION.click,
    loopCount: CODE_SESSION.loopCount,
    aimbot: CODE_SESSION.aimbot,
    esp: CODE_SESSION.esp,
    hitbox: CODE_SESSION.hitbox,
    noclip: CODE_SESSION.noclip,
    dash: CODE_SESSION.dash,
    combo: CODE_SESSION.combo,
    cppSort: CODE_SESSION.cppSort,
    cppSum: CODE_SESSION.cppSum,
    cppFuncName: CODE_SESSION.cppFuncName
  };
}

function applySnapshot(snap) {
  if (!snap) return;
  CODE_SESSION.lang = snap.lang || "luau";
  CODE_SESSION.target = snap.target ?? null;
  CODE_SESSION.createNew = Boolean(snap.createNew);
  CODE_SESSION.corner = snap.corner ?? null;
  CODE_SESSION.rainbow = Boolean(snap.rainbow);
  CODE_SESSION.rainbowSpeed = snap.rainbowSpeed ?? 0.25;
  CODE_SESSION.spin = Boolean(snap.spin);
  CODE_SESSION.spinDeg = snap.spinDeg ?? 90;
  CODE_SESSION.damage = snap.damage ?? null;
  CODE_SESSION.teleport = Boolean(snap.teleport);
  CODE_SESSION.click = Boolean(snap.click);
  CODE_SESSION.loopCount = snap.loopCount ?? 5;
  CODE_SESSION.aimbot = Boolean(snap.aimbot);
  CODE_SESSION.esp = Boolean(snap.esp);
  CODE_SESSION.hitbox = Boolean(snap.hitbox);
  CODE_SESSION.noclip = Boolean(snap.noclip);
  CODE_SESSION.dash = Boolean(snap.dash);
  CODE_SESSION.combo = Boolean(snap.combo);
  CODE_SESSION.cppSort = Boolean(snap.cppSort);
  CODE_SESSION.cppSum = snap.cppSum !== undefined ? Boolean(snap.cppSum) : true;
  CODE_SESSION.cppFuncName = snap.cppFuncName || "tinhTong";
}

function parseEditAction(rawInput = "") {
  const text = String(rawInput || "").trim();
  const lower = text.toLowerCase();
  const nums = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);

  if (/^(bỏ|xóa|tắt|gỡ)\b/i.test(lower)) {
    return { kind: "remove", lower, nums };
  }

  if (/^(sửa|sửa lại|đổi|chỉnh)\b/i.test(lower) && /\b(thành|sang|là|về)\b/i.test(lower)) {
    return { kind: "modify", lower, nums };
  }

  if (/^(thêm|cho thêm|gắn thêm|kèm)\b/i.test(lower)) {
    return { kind: "add", lower, nums };
  }

  return { kind: "none", lower, nums };
}

function detectFeatureFlags(lower = "", nums = []) {
  const hasRainbow = /\b(rainbow|cầu vồng|hsv|đổi màu)\b/i.test(lower);
  const hasCorner = /\b(bo góc|corner|uicorner|góc tròn)\b/i.test(lower);
  const hasSpin = /\b(xoay|quay|spin|rotate)\b/i.test(lower);
  const hasDamage = /\b(sát thương|damage|kill|lava)\b/i.test(lower);
  const hasTeleport = /\b(dịch chuyển|teleport)\b/i.test(lower);
  const hasClick = /\b(click|bấm|nhấn|kích hoạt|activated)\b/i.test(lower);
  const hasLoop = /\b(lặp|loop|for|while|vòng lặp)\b/i.test(lower);
  const hasAimbot = /\b(aimbot|tự ngắm|khóa mục tiêu|fov)\b/i.test(lower);
  const hasEsp = /\b(esp|wallhack|xuyên tường|box)\b/i.test(lower);
  const hasHitbox = /\b(hitbox|vùng va chạm)\b/i.test(lower);
  const hasNoclip = /\b(noclip|xuyên vật)\b/i.test(lower);
  const hasDash = /\b(dash|lướt|đột phá)\b/i.test(lower);
  const hasCombo = /\b(combo|liên kích|chuỗi đòn)\b/i.test(lower);
  const hasSort = /\b(sắp xếp|sort|tăng dần|giảm dần)\b/i.test(lower);
  const hasSum = /\b(tính tổng|tổng|sum|cộng)\b/i.test(lower);
  const hasFunc = /\b(hàm|function)\b/i.test(lower);
  const hasVector = /\b(mảng|vector|array|danh sách)\b/i.test(lower);

  let target = null;
  if (/\b(button|nút|btn|textbutton|imagebutton)\b/i.test(lower)) target = "button";
  else if (/\b(part|khối|gạch|brick)\b/i.test(lower)) target = "part";
  else if (hasAimbot || hasEsp || hasHitbox || hasNoclip || hasDash || hasCombo) target = "combat";
  else if (hasVector) target = "vector";
  else if (hasFunc) target = "func";

  const createNew = /\b(tự tạo|tạo mới|sinh ra|khởi tạo)\b/i.test(lower);
  const firstNum = nums.length ? Number(nums[0]) : null;

  return {
    target,
    createNew,
    hasRainbow,
    rainbowSpeed: hasRainbow && firstNum && firstNum > 0 && firstNum <= 10
      ? (firstNum > 1 ? Number((firstNum / 10).toFixed(2)) : firstNum)
      : 0.25,
    hasCorner,
    cornerRadius: hasCorner && firstNum && firstNum > 0 ? Math.max(2, Math.min(100, Math.round(firstNum))) : 12,
    hasSpin,
    spinDeg: hasSpin && firstNum && firstNum > 0 ? Math.round(firstNum) : 90,
    hasDamage,
    damageVal: hasDamage && firstNum && firstNum > 0 ? Math.round(firstNum) : 25,
    hasTeleport,
    hasClick,
    hasLoop,
    loopCount: firstNum && firstNum > 0 ? Math.min(Math.floor(firstNum), 500) : 5,
    hasAimbot,
    hasEsp,
    hasHitbox,
    hasNoclip,
    hasDash,
    hasCombo,
    hasSort,
    hasSum,
    hasFunc,
    hasVector
  };
}

function applyEditToSession(action) {
  if (!CODE_SESSION.target) return false;
  const { kind, lower, nums } = action;
  const f = detectFeatureFlags(lower, nums);

  CODE_SESSION.historyStack.push(cloneCodeState());

  if (kind === "remove") {
    const mentionsSpecific =
      f.hasRainbow || f.hasCorner || f.hasSpin || f.hasDamage || f.hasTeleport ||
      f.hasClick || f.hasAimbot || f.hasEsp || f.hasHitbox || f.hasNoclip ||
      f.hasDash || f.hasCombo || f.hasSort || f.hasSum;

    if (!mentionsSpecific || /\b(cái này|cái đó|này|đó)\b/i.test(lower)) {
      const prev = CODE_SESSION.historyStack.pop();
      if (prev) {
        applySnapshot(prev);
        return true;
      }
    }
    if (f.hasRainbow) CODE_SESSION.rainbow = false;
    if (f.hasCorner) CODE_SESSION.corner = null;
    if (f.hasSpin) CODE_SESSION.spin = false;
    if (f.hasDamage) CODE_SESSION.damage = null;
    if (f.hasTeleport) CODE_SESSION.teleport = false;
    if (f.hasClick) CODE_SESSION.click = false;
    if (f.hasAimbot) CODE_SESSION.aimbot = false;
    if (f.hasEsp) CODE_SESSION.esp = false;
    if (f.hasHitbox) CODE_SESSION.hitbox = false;
    if (f.hasNoclip) CODE_SESSION.noclip = false;
    if (f.hasDash) CODE_SESSION.dash = false;
    if (f.hasCombo) CODE_SESSION.combo = false;
    if (f.hasSort) CODE_SESSION.cppSort = false;
    if (f.hasSum) CODE_SESSION.cppSum = false;
    return true;
  }

  if (kind === "modify") {
    const val = nums.length ? Number(nums[nums.length - 1]) : null;
    if (f.hasCorner || /\b(bo góc|corner|góc)\b/i.test(lower)) {
      CODE_SESSION.corner = val && val > 0 ? Math.max(2, Math.min(100, Math.round(val))) : 16;
      if (!CODE_SESSION.target) CODE_SESSION.target = "button";
      return true;
    }
    if (f.hasRainbow || /\b(rainbow|cầu vồng|tốc độ màu|màu)\b/i.test(lower)) {
      CODE_SESSION.rainbow = true;
      if (val && val > 0) {
        CODE_SESSION.rainbowSpeed = val > 1 ? Number((val / 10).toFixed(2)) : val;
      }
      return true;
    }
    if (f.hasSpin || /\b(xoay|quay|góc xoay)\b/i.test(lower)) {
      CODE_SESSION.spin = true;
      if (val && val > 0) CODE_SESSION.spinDeg = Math.round(val);
      return true;
    }
    if (f.hasDamage || /\b(sát thương|damage)\b/i.test(lower)) {
      CODE_SESSION.damage = val && val > 0 ? Math.round(val) : 30;
      return true;
    }
    if (f.hasLoop || /\b(lặp|loop|số lần|phần tử|fov|hitbox)\b/i.test(lower)) {
      CODE_SESSION.loopCount = val && val > 0 ? Math.min(Math.floor(val), 500) : 5;
      return true;
    }
    if (f.hasAimbot) {
      CODE_SESSION.aimbot = true;
      if (val && val > 0) CODE_SESSION.loopCount = Math.round(val);
      return true;
    }
    if (f.hasEsp) {
      CODE_SESSION.esp = true;
      return true;
    }
    if (f.hasHitbox) {
      CODE_SESSION.hitbox = true;
      if (val && val > 0) CODE_SESSION.loopCount = Math.round(val);
      return true;
    }
    if (f.hasSort) {
      CODE_SESSION.cppSort = true;
      return true;
    }
    if (f.hasSum) {
      CODE_SESSION.cppSum = true;
      return true;
    }
    return false;
  }

  if (kind === "add") {
    if (f.target && !CODE_SESSION.target) CODE_SESSION.target = f.target;
    if (f.createNew) CODE_SESSION.createNew = true;
    if (f.hasRainbow) {
      CODE_SESSION.rainbow = true;
      if (nums.length && nums[0] > 0 && nums[0] <= 10) {
        CODE_SESSION.rainbowSpeed = nums[0] > 1 ? Number((nums[0] / 10).toFixed(2)) : nums[0];
      }
    }
    if (f.hasCorner) {
      CODE_SESSION.corner = f.cornerRadius;
      if (!CODE_SESSION.target) CODE_SESSION.target = "button";
    }
    if (f.hasSpin) {
      CODE_SESSION.spin = true;
      CODE_SESSION.spinDeg = f.spinDeg;
      if (!CODE_SESSION.target) CODE_SESSION.target = "part";
    }
    if (f.hasDamage) {
      CODE_SESSION.damage = f.damageVal;
      if (!CODE_SESSION.target) CODE_SESSION.target = "part";
    }
    if (f.hasTeleport) {
      CODE_SESSION.teleport = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "part";
    }
    if (f.hasClick) {
      CODE_SESSION.click = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "button";
    }
    if (f.hasAimbot) {
      CODE_SESSION.aimbot = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "combat";
    }
    if (f.hasEsp) {
      CODE_SESSION.esp = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "combat";
    }
    if (f.hasHitbox) {
      CODE_SESSION.hitbox = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "combat";
    }
    if (f.hasNoclip) {
      CODE_SESSION.noclip = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "combat";
    }
    if (f.hasDash) {
      CODE_SESSION.dash = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "combat";
    }
    if (f.hasCombo) {
      CODE_SESSION.combo = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "combat";
    }
    if (f.hasLoop) {
      CODE_SESSION.loopCount = f.loopCount;
    }
    if (f.hasSort) {
      CODE_SESSION.cppSort = true;
      if (!CODE_SESSION.target) CODE_SESSION.target = "vector";
    }
    if (f.hasSum) {
      CODE_SESSION.cppSum = true;
    }
    return true;
  }

  return false;
}

// ======================== BỘ SINH AST LUAU ========================
function buildLuauASTFromSession() {
  const body = [];
  const features = [];
  const target = CODE_SESSION.target || "button";

  if (target === "combat" || CODE_SESSION.aimbot || CODE_SESSION.esp || CODE_SESSION.hitbox || CODE_SESSION.noclip || CODE_SESSION.dash || CODE_SESSION.combo) {
    body.push(AST.localVar("Players", null, AST.rawExpr('game:GetService("Players")')));
    body.push(AST.localVar("RunService", null, AST.rawExpr('game:GetService("RunService")')));
    body.push(AST.localVar("localPlayer", null, AST.memberExpr(AST.rawExpr("Players"), "LocalPlayer")));

    if (CODE_SESSION.aimbot) {
      const fov = Math.max(10, Math.min(Number(CODE_SESSION.loopCount) || 120, 360));
      body.push(AST.localVar("camera", null, AST.memberExpr(AST.rawExpr("workspace"), "CurrentCamera")));
      body.push(AST.localVar("fovRadius", "number", AST.rawExpr(String(fov))));
      body.push(AST.localVar("aimSmooth", "number", AST.rawExpr("0.2")));
      body.push(
        AST.localVar(
          "getClosestTargetInFov",
          null,
          AST.fnExpr(
            [],
            [
              AST.localVar("center", null, AST.rawExpr("Vector2.new(camera.ViewportSize.X * 0.5, camera.ViewportSize.Y * 0.5)")),
              AST.localVar("bestChar", null, AST.rawExpr("nil")),
              AST.localVar("bestDist", "number", AST.rawExpr("fovRadius")),
              AST.forInStmt(
                ["_", "plr"],
                AST.callExpr(AST.methodCallExpr(AST.rawExpr("Players"), "GetPlayers", []), []),
                [
                  AST.ifStmt(
                    AST.rawExpr("plr ~= localPlayer and plr.Character"),
                    [
                      AST.localVar("head", null, AST.methodCallExpr(AST.memberExpr(AST.rawExpr("plr"), "Character"), "FindFirstChild", [AST.rawExpr('"Head"')])),
                      AST.ifStmt(
                        AST.rawExpr("head"),
                        [
                          AST.localVar("pos, onScreen", null, AST.methodCallExpr(AST.rawExpr("camera"), "WorldToViewportPoint", [AST.memberExpr(AST.rawExpr("head"), "Position")])),
                          AST.ifStmt(
                            AST.rawExpr("onScreen"),
                            [
                              AST.localVar("dist", "number", AST.rawExpr("(Vector2.new(pos.X, pos.Y) - center).Magnitude")),
                              AST.ifStmt(
                                AST.rawExpr("dist < bestDist"),
                                [
                                  AST.assign(AST.rawExpr("bestDist"), AST.rawExpr("dist"), "="),
                                  AST.assign(AST.rawExpr("bestChar"), AST.memberExpr(AST.rawExpr("plr"), "Character"), "=")
                                ],
                                []
                              )
                            ],
                            []
                          )
                        ],
                        []
                      )
                    ],
                    []
                  )
                ]
              ),
              AST.returnStmt(AST.rawExpr("bestChar"))
            ]
          )
        )
      );
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("RunService"), "RenderStepped"), "Connect"),
            [
              AST.fnExpr(
                [],
                [
                  AST.localVar("targetChar", null, AST.callExpr(AST.rawExpr("getClosestTargetInFov"), [])),
                  AST.ifStmt(
                    AST.rawExpr("targetChar and targetChar:FindFirstChild(\"Head\")"),
                    [
                      AST.localVar("desired", null, AST.rawExpr("CFrame.lookAt(camera.CFrame.Position, targetChar.Head.Position)")),
                      AST.assign(AST.memberExpr(AST.rawExpr("camera"), "CFrame"), AST.rawExpr("camera.CFrame:Lerp(desired, aimSmooth)"), "=")
                    ],
                    []
                  )
                ]
              )
            ]
          )
        )
      );
      features.push(`aimbot khóa mục tiêu gần tâm trong FOV ${fov}`);
    }

    if (CODE_SESSION.esp) {
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("RunService"), "RenderStepped"), "Connect"),
            [
              AST.fnExpr(
                [],
                [
                  AST.forInStmt(
                    ["_", "plr"],
                    AST.callExpr(AST.methodCallExpr(AST.rawExpr("Players"), "GetPlayers", []), []),
                    [
                      AST.ifStmt(
                        AST.rawExpr("plr ~= localPlayer and plr.Character and plr.Character:FindFirstChild(\"HumanoidRootPart\")"),
                        [
                          AST.localVar("hl", null, AST.methodCallExpr(AST.memberExpr(AST.rawExpr("plr"), "Character"), "FindFirstChildOfClass", [AST.rawExpr('"Highlight"')])),
                          AST.ifStmt(
                            AST.rawExpr("not hl"),
                            [
                              AST.assign(AST.rawExpr("hl"), AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"Highlight"')]), "="),
                              AST.assign(AST.memberExpr(AST.rawExpr("hl"), "Parent"), AST.memberExpr(AST.rawExpr("plr"), "Character"), "=")
                            ],
                            []
                          )
                        ],
                        []
                      )
                    ]
                  )
                ]
              )
            ]
          )
        )
      );
      features.push("ESP Highlight cho người chơi khác");
    }

    if (CODE_SESSION.hitbox) {
      const sizeVal = Math.max(2, Math.min(Number(CODE_SESSION.loopCount) || 8, 50));
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("RunService"), "Heartbeat"), "Connect"),
            [
              AST.fnExpr(
                [],
                [
                  AST.forInStmt(
                    ["_", "plr"],
                    AST.callExpr(AST.methodCallExpr(AST.rawExpr("Players"), "GetPlayers", []), []),
                    [
                      AST.ifStmt(
                        AST.rawExpr("plr ~= localPlayer and plr.Character and plr.Character:FindFirstChild(\"HumanoidRootPart\")"),
                        [
                          AST.localVar("hrp", null, AST.memberExpr(AST.memberExpr(AST.rawExpr("plr"), "Character"), "HumanoidRootPart")),
                          AST.assign(AST.memberExpr(AST.rawExpr("hrp"), "Size"), AST.rawExpr(`Vector3.new(${sizeVal}, ${sizeVal}, ${sizeVal})`), "="),
                          AST.assign(AST.memberExpr(AST.rawExpr("hrp"), "Transparency"), AST.rawExpr("0.7"), "=")
                        ],
                        []
                      )
                    ]
                  )
                ]
              )
            ]
          )
        )
      );
      features.push(`mở rộng hitbox ${sizeVal}x${sizeVal}x${sizeVal}`);
    }

    if (CODE_SESSION.noclip) {
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("RunService"), "Stepped"), "Connect"),
            [
              AST.fnExpr(
                [],
                [
                  AST.ifStmt(
                    AST.rawExpr("localPlayer.Character"),
                    [
                      AST.forInStmt(
                        ["_", "part"],
                        AST.callExpr(AST.methodCallExpr(AST.memberExpr(AST.rawExpr("localPlayer"), "Character"), "GetDescendants", []), []),
                        [
                          AST.ifStmt(
                            AST.rawExpr('part:IsA("BasePart")'),
                            [AST.assign(AST.memberExpr(AST.rawExpr("part"), "CanCollide"), AST.rawExpr("false"), "=")],
                            []
                          )
                        ]
                      )
                    ],
                    []
                  )
                ]
              )
            ]
          )
        )
      );
      features.push("noclip xuyên vật cho nhân vật");
    }

    if (CODE_SESSION.dash) {
      body.push(AST.localVar("UserInputService", null, AST.rawExpr('game:GetService("UserInputService")')));
      body.push(AST.localVar("dashCooldown", "boolean", AST.rawExpr("false")));
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("UserInputService"), "InputBegan"), "Connect"),
            [
              AST.fnExpr(
                ["input", "gp"],
                [
                  AST.ifStmt(
                    AST.rawExpr("not gp and input.KeyCode == Enum.KeyCode.Q and not dashCooldown and localPlayer.Character"),
                    [
                      AST.assign(AST.rawExpr("dashCooldown"), AST.rawExpr("true"), "="),
                      AST.localVar("hrp", null, AST.methodCallExpr(AST.memberExpr(AST.rawExpr("localPlayer"), "Character"), "FindFirstChild", [AST.rawExpr('"HumanoidRootPart"')])),
                      AST.ifStmt(
                        AST.rawExpr("hrp"),
                        [AST.assign(AST.memberExpr(AST.rawExpr("hrp"), "AssemblyLinearVelocity"), AST.rawExpr("hrp.CFrame.LookVector * 85"), "=")],
                        []
                      ),
                      AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.8")])),
                      AST.assign(AST.rawExpr("dashCooldown"), AST.rawExpr("false"), "=")
                    ],
                    []
                  )
                ]
              )
            ]
          )
        )
      );
      features.push("dash lướt phím Q có hồi chiêu");
    }

    if (CODE_SESSION.combo) {
      body.push(AST.localVar("comboStep", "number", AST.rawExpr("0")));
      body.push(AST.localVar("lastHit", "number", AST.rawExpr("0")));
      body.push(
        AST.localVar(
          "triggerComboHit",
          null,
          AST.fnExpr(
            [],
            [
              AST.localVar("now", "number", AST.callExpr(AST.rawExpr("os.clock"), [])),
              AST.ifStmt(
                AST.rawExpr("now - lastHit > 1.2"),
                [AST.assign(AST.rawExpr("comboStep"), AST.rawExpr("0"), "=")],
                []
              ),
              AST.assign(AST.rawExpr("comboStep"), AST.rawExpr("(comboStep % 4) + 1"), "="),
              AST.assign(AST.rawExpr("lastHit"), AST.rawExpr("now"), "="),
              AST.exprStmt(AST.callExpr(AST.rawExpr("print"), [AST.rawExpr('"Combo hit #" .. tostring(comboStep)')]))
            ]
          )
        )
      );
      features.push("chuỗi combo 4 đòn reset sau 1.2s");
    }

    return {
      ast: AST.program(body),
      features,
      suggestedType: "LocalScript",
      suggestedPlace: "StarterPlayerScripts"
    };
  }

  if (target === "button") {
    const btnVar = "button";
    if (CODE_SESSION.createNew) {
      body.push(AST.localVar("Players", null, AST.rawExpr('game:GetService("Players")')));
      body.push(AST.localVar("player", null, AST.memberExpr(AST.rawExpr("Players"), "LocalPlayer")));
      body.push(AST.localVar("playerGui", null, AST.methodCallExpr(AST.rawExpr("player"), "WaitForChild", [AST.rawExpr('"PlayerGui"')])));
      body.push(AST.localVar("screenGui", null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"ScreenGui"')])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr("screenGui"), "Name"), AST.rawExpr('"DynamicGui"'), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr("screenGui"), "Parent"), AST.rawExpr("playerGui"), "="));

      body.push(AST.localVar(btnVar, null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"TextButton"')])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Size"), AST.rawExpr("UDim2.fromOffset(180, 48)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Position"), AST.rawExpr("UDim2.fromScale(0.5, 0.5)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "AnchorPoint"), AST.rawExpr("Vector2.new(0.5, 0.5)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Text"), AST.rawExpr('"Action Button"'), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Parent"), AST.rawExpr("screenGui"), "="));
      features.push("tạo TextButton mới trong ScreenGui");
    } else {
      body.push(AST.localVar(btnVar, null, AST.rawExpr("script.Parent")));
      features.push("lấy nút từ script.Parent");
    }

    if (CODE_SESSION.corner !== null) {
      body.push(AST.localVar("corner", null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"UICorner"')])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr("corner"), "CornerRadius"), AST.rawExpr(`UDim.new(0, ${CODE_SESSION.corner})`), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr("corner"), "Parent"), AST.rawExpr(btnVar), "="));
      features.push(`bo góc UICorner ${CODE_SESSION.corner}px`);
    }

    if (CODE_SESSION.rainbow) {
      body.push(
        AST.exprStmt(
          AST.callExpr(AST.rawExpr("task.spawn"), [
            AST.fnExpr([], [
              AST.localVar("hue", "number", AST.rawExpr("0")),
              AST.localVar("speed", "number", AST.rawExpr(String(CODE_SESSION.rainbowSpeed))),
              AST.whileStmt(AST.rawExpr("true"), [
                AST.localVar("dt", "number", AST.callExpr(AST.rawExpr("task.wait"), [])),
                AST.assign(
                  AST.rawExpr("hue"),
                  AST.binaryExpr("%", AST.binaryExpr("+", AST.rawExpr("hue"), AST.binaryExpr("*", AST.rawExpr("dt"), AST.rawExpr("speed"))), AST.rawExpr("1")),
                  "="
                ),
                AST.assign(
                  AST.memberExpr(AST.rawExpr(btnVar), "BackgroundColor3"),
                  AST.callExpr(AST.rawExpr("Color3.fromHSV"), [AST.rawExpr("hue"), AST.rawExpr("1"), AST.rawExpr("1")]),
                  "="
                )
              ])
            ])
          ])
        )
      );
      features.push(`đổi màu cầu vồng tốc độ ${CODE_SESSION.rainbowSpeed}`);
    }

    if (CODE_SESSION.click || features.length === 1) {
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(btnVar), "Activated"), "Connect"),
            [AST.fnExpr([], [AST.exprStmt(AST.callExpr(AST.rawExpr("print"), [AST.rawExpr(`"Clicked " .. ${btnVar}.Name`)]))])]
          )
        )
      );
      features.push("bắt sự kiện Activated khi bấm");
    }

    return {
      ast: AST.program(body),
      features,
      suggestedType: "LocalScript",
      suggestedPlace: CODE_SESSION.createNew ? "StarterPlayerScripts" : "bên trong GuiButton (StarterGui)"
    };
  }

  if (target === "part") {
    const partVar = "part";
    if (CODE_SESSION.createNew) {
      body.push(AST.localVar(partVar, null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"Part"')])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Size"), AST.rawExpr("Vector3.new(4, 4, 4)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Position"), AST.rawExpr("Vector3.new(0, 6, 0)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Anchored"), AST.rawExpr("true"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Parent"), AST.rawExpr("workspace"), "="));
      features.push("tạo Part mới trong Workspace");
    } else {
      body.push(AST.localVar(partVar, null, AST.rawExpr("script.Parent")));
      features.push("lấy Part từ script.Parent");
    }

    if (CODE_SESSION.rainbow) {
      body.push(
        AST.exprStmt(
          AST.callExpr(AST.rawExpr("task.spawn"), [
            AST.fnExpr([], [
              AST.localVar("hue", "number", AST.rawExpr("0")),
              AST.localVar("speed", "number", AST.rawExpr(String(CODE_SESSION.rainbowSpeed))),
              AST.whileStmt(AST.rawExpr("true"), [
                AST.localVar("dt", "number", AST.callExpr(AST.rawExpr("task.wait"), [])),
                AST.assign(
                  AST.rawExpr("hue"),
                  AST.binaryExpr("%", AST.binaryExpr("+", AST.rawExpr("hue"), AST.binaryExpr("*", AST.rawExpr("dt"), AST.rawExpr("speed"))), AST.rawExpr("1")),
                  "="
                ),
                AST.assign(
                  AST.memberExpr(AST.rawExpr(partVar), "Color"),
                  AST.callExpr(AST.rawExpr("Color3.fromHSV"), [AST.rawExpr("hue"), AST.rawExpr("1"), AST.rawExpr("1")]),
                  "="
                )
              ])
            ])
          ])
        )
      );
      features.push(`đổi màu cầu vồng tốc độ ${CODE_SESSION.rainbowSpeed}`);
    }

    if (CODE_SESSION.spin) {
      body.push(AST.localVar("RunService", null, AST.rawExpr('game:GetService("RunService")')));
      body.push(AST.localVar("spinSpeed", "number", AST.rawExpr(`math.rad(${CODE_SESSION.spinDeg})`)));
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("RunService"), "Heartbeat"), "Connect"),
            [
              AST.fnExpr(["dt"], [
                AST.assign(
                  AST.memberExpr(AST.rawExpr(partVar), "CFrame"),
                  AST.binaryExpr("*", AST.memberExpr(AST.rawExpr(partVar), "CFrame"), AST.rawExpr("CFrame.Angles(0, spinSpeed * dt, 0)")),
                  "="
                )
              ])
            ]
          )
        )
      );
      features.push(`xoay ${CODE_SESSION.spinDeg} độ/giây`);
    }

    if (CODE_SESSION.damage !== null) {
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(partVar), "Touched"), "Connect"),
            [
              AST.fnExpr(["hit"], [
                AST.localVar("hum", null, AST.methodCallExpr(AST.rawExpr("hit.Parent"), "FindFirstChildOfClass", [AST.rawExpr('"Humanoid"')])),
                AST.ifStmt(AST.rawExpr("hum"), [AST.exprStmt(AST.methodCallExpr(AST.rawExpr("hum"), "TakeDamage", [AST.rawExpr(String(CODE_SESSION.damage))]))], [])
              ])
            ]
          )
        )
      );
      features.push(`gây ${CODE_SESSION.damage} sát thương khi chạm`);
    }

    if (CODE_SESSION.teleport) {
      body.push(AST.localVar("dest", null, AST.rawExpr('workspace:WaitForChild("TeleportTarget")')));
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(partVar), "Touched"), "Connect"),
            [
              AST.fnExpr(["hit"], [
                AST.localVar("char", null, AST.rawExpr("hit.Parent")),
                AST.localVar("root", null, AST.methodCallExpr(AST.rawExpr("char"), "FindFirstChild", [AST.rawExpr('"HumanoidRootPart"')])),
                AST.ifStmt(AST.rawExpr("root"), [AST.exprStmt(AST.methodCallExpr(AST.rawExpr("char"), "PivotTo", [AST.rawExpr("dest.CFrame + Vector3.new(0, 4, 0)")]))], [])
              ])
            ]
          )
        )
      );
      features.push("dịch chuyển nhân vật tới TeleportTarget khi chạm");
    }

    if (features.length === 1 && !CODE_SESSION.createNew) {
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Anchored"), AST.rawExpr("true"), "="));
      features.push("cố định Anchored = true");
    }

    return {
      ast: AST.program(body),
      features,
      suggestedType: CODE_SESSION.createNew ? "LocalScript" : "Script",
      suggestedPlace: CODE_SESSION.createNew ? "StarterPlayerScripts" : "bên trong Part trong Workspace"
    };
  }

  return null;
}

function renderActiveSession(modeLabel = "code-ast", confidence = 0.9) {
  if (CODE_SESSION.lang === "cpp") {
    const builtCpp = CppLang.synthesizeCppCode({
      target: CODE_SESSION.target || "program",
      loopCount: CODE_SESSION.loopCount,
      cppSort: CODE_SESSION.cppSort,
      cppSum: CODE_SESSION.cppSum,
      hasAimbot: CODE_SESSION.aimbot,
      hasEsp: CODE_SESSION.esp,
      hasHitbox: CODE_SESSION.hitbox,
      cppFuncName: CODE_SESSION.cppFuncName
    });
    const check = typeof CppLang.verifyCppCode === "function"
      ? CppLang.verifyCppCode(builtCpp.code)
      : { valid: builtCpp.valid, lineCount: builtCpp.lineCount };

    const featText = builtCpp.features.length ? builtCpp.features.join(", ") : "xử lý logic C++";
    const desc = `Đoạn C++ này sẽ ${featText}. Dùng **${builtCpp.suggestedType}** và đặt ở **${builtCpp.suggestedPlace}**.`;
    return result(`${desc}\n` + wrapCodeFence(builtCpp.code, "cpp"), {
      confidence,
      mode: modeLabel,
      associatedWords: ["cpp", "c++", CODE_SESSION.target || "program"],
      selfCheck: `Code C++ | ${check.lineCount} dòng | hợp lệ:${check.valid}`
    });
  }

  const builtLuau = buildLuauASTFromSession();
  if (!builtLuau) return null;
  const { ast, fixes } = validateAndRepairAST(builtLuau.ast);
  const code = sanitizeCodeOutput(emitBlock(ast.body, 0), "luau");
  const check = typeof verifyEmittedCode === "function"
    ? verifyEmittedCode(code)
    : { valid: Boolean(code.trim()), lineCount: code.split("\n").length };

  const featText = builtLuau.features.length ? builtLuau.features.join(", ") : "xử lý logic Luau";
  const desc = `Đoạn này sẽ ${featText}. Dùng **${builtLuau.suggestedType}** và đặt ở **${builtLuau.suggestedPlace}**.`;
  return result(`${desc}\n` + wrapCodeFence(code, "luau"), {
    confidence,
    mode: modeLabel,
    associatedWords: ["luau", "ast", CODE_SESSION.target || "button"],
    selfCheck: `Code dựng AST | ${check.lineCount} dòng | sửa AST:${fixes.length}`
  });
}

function isAnyCodeRequest(rawInput = "", tokens = []) {
  if (typeof isLuauCodeRequest === "function" && isLuauCodeRequest(rawInput, tokens)) {
    return true;
  }
  if (typeof CppLang.isCppRequest === "function" && CppLang.isCppRequest(rawInput, tokens)) {
    return true;
  }
  const nums = extractNumbers(rawInput).map(Number);
  const f = detectFeatureFlags(String(rawInput || "").toLowerCase(), nums);
  if (f.hasAimbot || f.hasEsp || f.hasHitbox || f.hasNoclip || f.hasDash || f.hasCombo) {
    return true;
  }
  return Boolean(CODE_SESSION.target) && parseEditAction(rawInput).kind !== "none";
}

function handleCode(rawInput, tokens, effectiveMemory = {}) {
  const edit = parseEditAction(rawInput);

  if (edit.kind !== "none" && CODE_SESSION.target) {
    const updated = applyEditToSession(edit);
    if (updated) {
      const rendered = renderActiveSession(`code-sửa-${edit.kind}`, 0.92);
      if (rendered) return rendered;
    }
  }

  const nums = extractNumbers(rawInput).map(Number);
  const lower = String(rawInput || "").toLowerCase();
  const f = detectFeatureFlags(lower, nums);
  const isCpp = typeof CppLang.isCppRequest === "function" && CppLang.isCppRequest(rawInput, tokens);

  if (isCpp || ((f.hasVector || f.hasFunc || f.hasSort) && CODE_SESSION.lang === "cpp")) {
    CODE_SESSION.historyStack = [];
    CODE_SESSION.lang = "cpp";
    CODE_SESSION.target = f.hasAimbot || f.hasEsp || f.hasHitbox
      ? "combat"
      : f.hasVector || f.hasSort
        ? "vector"
        : f.hasFunc
          ? "func"
          : "program";
    CODE_SESSION.loopCount = f.loopCount;
    CODE_SESSION.aimbot = f.hasAimbot;
    CODE_SESSION.esp = f.hasEsp;
    CODE_SESSION.hitbox = f.hasHitbox;
    CODE_SESSION.cppSort = f.hasSort;
    CODE_SESSION.cppSum = f.hasSum || !f.hasSort;
    CODE_SESSION.cppFuncName = toIdentifier(normText(rawInput).split(" ").slice(-1)[0] || "tinhTong", "tinhTong");
    return renderActiveSession("code-cpp", 0.9);
  }

  if (
    f.target || f.hasCorner || f.hasRainbow || f.hasSpin || f.hasDamage || f.hasTeleport ||
    f.hasAimbot || f.hasEsp || f.hasHitbox || f.hasNoclip || f.hasDash || f.hasCombo
  ) {
    CODE_SESSION.historyStack = [];
    CODE_SESSION.lang = "luau";
    CODE_SESSION.target = f.target || (f.hasCorner ? "button" : "part");
    CODE_SESSION.createNew = f.createNew;
    CODE_SESSION.corner = f.hasCorner ? f.cornerRadius : null;
    CODE_SESSION.rainbow = f.hasRainbow;
    CODE_SESSION.rainbowSpeed = f.rainbowSpeed;
    CODE_SESSION.spin = f.hasSpin;
    CODE_SESSION.spinDeg = f.spinDeg;
    CODE_SESSION.damage = f.hasDamage ? f.damageVal : null;
    CODE_SESSION.teleport = f.hasTeleport;
    CODE_SESSION.click = f.hasClick;
    CODE_SESSION.loopCount = f.loopCount;
    CODE_SESSION.aimbot = f.hasAimbot;
    CODE_SESSION.esp = f.hasEsp;
    CODE_SESSION.hitbox = f.hasHitbox;
    CODE_SESSION.noclip = f.hasNoclip;
    CODE_SESSION.dash = f.hasDash;
    CODE_SESSION.combo = f.hasCombo;

    const rendered = renderActiveSession("code-ast", 0.9);
    if (rendered) return rendered;
  }

  if (typeof synthesizeLuauCode === "function") {
    const synth = synthesizeLuauCode(rawInput);
    if (synth && synth.valid && synth.code && synth.code.trim()) {
      const featText = (synth.features && synth.features.length)
        ? synth.features.join(", ")
        : "xử lý logic theo yêu cầu";
      const desc = `Đoạn này sẽ ${featText}. Dùng **${synth.suggestedType || "Script"}** và đặt ở **${synth.suggestedPlace || "ServerScriptService"}**.`;
      return result(`${desc}\n` + wrapCodeFence(synth.code, "luau"), {
        confidence: 0.8,
        mode: "code-ast",
        associatedWords: ["luau", (synth.intent && synth.intent.fnName) || "ast"],
        selfCheck: `Code dựng AST | ${synth.lineCount} dòng`
      });
    }
  }

  return result(CONFIG.defaultReply, {
    confidence: 0.6,
    mode: "chờ-hỗ-trợ",
    needsHelp: false,
    selfCheck: "Không có yêu cầu cụ thể -> trả lời mặc định"
  });
}

function thinkCore(vocabResult, memory = {}) {
  const rawInput = (vocabResult && vocabResult.input) || "";
  const tokens = (vocabResult && vocabResult.tokens) || [];

  if (isAnyCodeRequest(rawInput, tokens)) {
    return handleCode(rawInput, tokens, memory);
  }

  return result(CONFIG.defaultReply, {
    confidence: 0.9,
    mode: "chờ-hỗ-trợ",
    needsHelp: false,
    selfCheck: "Không có yêu cầu cụ thể -> trả lời mặc định"
  });
}

function isWeakResponse(r) {
  return (
    !r ||
    r.needsHelp ||
    /không-rõ|hỏi-lại|linh-hoạt/.test(String(r.mode || "")) ||
    (r.confidence ?? 1) < CONFIG.guessBelow
  );
}

function annotateGuess(retry, g) {
  const list = g.guesses.map((x) => `"${x.word}" là "${x.canonical}"`).join(", ");
  const unsure = g.avgConfidence < 0.7 ? " (mình không chắc lắm, sai thì bạn nói lại nhé)" : "";
  const conf = Number(Math.min(retry.confidence ?? 0.8, 0.5 + g.avgConfidence * 0.45).toFixed(2));
  return {
    ...retry,
    chosenSentence: `Mình đoán ${list}${unsure}.\n${retry.chosenSentence}`,
    confidence: conf,
    mode: `${retry.mode}-đoán`,
    selfCheck: `${retry.selfCheck} | Đoán từ lạ: ${g.guesses.map((x) => `${x.word}→${x.canonical} (${x.method})`).join(", ")}`,
    guesses: g.guesses
  };
}

function thinkAndRespond(vocabResult, memory = {}) {
  const raw = (vocabResult && vocabResult.input) || "";

  const taught = tryTeach(raw);
  if (taught) {
    return result(
      `Mình nhớ rồi: "${taught.word}" nghĩa là "${taught.meaning}". Bạn thử dùng từ đó xem.`,
      {
        confidence: 0.95,
        mode: "học-từ",
        selfCheck: `Đã học ${taught.word} = ${taught.meaning}`
      }
    );
  }

  const first = thinkCore(vocabResult, memory);
  if (!isWeakResponse(first)) return first;

  const g = guessUnknownWords(raw, vocabResult && vocabResult.tokens);

  if (g.changed) {
    const tokens = ((vocabResult && vocabResult.tokens) || []).map((t) => {
      const hit = t && t.word && g.map[stripVi(t.word)];
      return hit ? { ...t, word: hit } : t;
    });
    const retry = thinkCore({ ...vocabResult, input: g.corrected, tokens }, memory);
    if (!isWeakResponse(retry) || (retry.confidence ?? 0) > (first.confidence ?? 0) + 0.1) {
      return annotateGuess(retry, g);
    }
  }

  const askOk = /^code/.test(String(first.mode || "")) || splitWords(raw).length <= 4;
  if (g.unresolved.length && askOk) {
    const shown = [...g.unresolved].sort((a, b) => b.length - a.length).slice(0, 2);
    const names = shown.map((w) => `"${w}"`).join(" và ");
    return result(
      `Mình chưa biết ${names} nghĩa là gì nên chưa làm đúng được. Bạn giải thích giúp mình bằng cách nhắn: ${shown[0]} nghĩa là (một từ quen thuộc, ví dụ part, nút, cửa).`,
      {
        confidence: 0.3,
        mode: "hỏi-từ-lạ",
        needsHelp: true,
        selfCheck: `Từ lạ chưa hiểu: ${g.unresolved.join(", ")}`
      }
    );
  }

  return first;
}

async function thinkAndRespondAsync(vocabResult, memory = {}, options = {}) {
  const base = thinkAndRespond(vocabResult, memory);
  if (!base.needsHelp || typeof options.callAPI !== "function") return base;

  try {
    const rawInput = (vocabResult && vocabResult.input) || "";
    const reply = String((await options.callAPI(rawInput, memory)) || "").trim();
    if (!reply || RUDE.test(reply)) return base;
    return result(reply, {
      confidence: 0.85,
      mode: "api",
      selfCheck: "Trả lời từ API (bot nội bộ không chắc)"
    });
  } catch (e) {
    return base;
  }
}

module.exports = {
  thinkAndRespond,
  thinkAndRespondAsync,
  CONFIG,
  CONCEPTS,
  CODE_SESSION,
  learnWord,
  exportLearned,
  importLearned,
  addConcept,
  tryTeach,
  guessUnknownWords
};
