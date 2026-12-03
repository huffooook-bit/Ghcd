// Brain.js - chuyên code Luau qua AST, có ngữ cảnh nối tiếp, 3 kiểu sửa, đoán/học từ lạ

const { speakCandidates } = require("./mouthGenerator");
const { retrieveSemanticContext, embedText, cosineSimilarity } = require("./DataKnowledge");
const LuauLang = require("./LuauLang");
const {
  AST,
  isCodeRequest,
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
  embedMin: 0.8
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

function sanitizeLuauOutput(code) {
  return String(code || "")
    .replace(/^```[a-zA-Z0-9_-]*\n?|\n?```$/g, "")
    .replace(/(^|\n)(\s*)Local\b/g, "$1$2local")
    .trim();
}

function wrapCodeFence(code, lang = "luau") {
  const clean = sanitizeLuauOutput(code);
  return "```" + lang + "\n" + clean + "\n```";
}

function result(sentence, extra = {}) {
  const confidence = extra.confidence ?? 0.9;
  const score = extra.score ?? Math.round(confidence * 100);
  return {
    chosenSentence: sentence,
    bestScore: score,
    confidence,
    associatedWords: extra.associatedWords || [],
    candidatesRanked: extra.candidatesRanked || [
      { candidate: sentence, score, confidence, signals: [extra.mode || "luật"] }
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
  module: ["module", "modulescript"]
};

const COMMON = new Set((
  "tạo viết cho mình bạn một cái nhé với và thì là của này đó khi nếu để code script luau giúp hãy như sao gì " +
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

const TEACH_RE = /^\s*(?:từ\s+)?["“'`]?([\p{L}\p{N}_]+)["”'`]?\s+(?:nghĩa là|có nghĩa là|tức là|=)\s+["“'`]?([\p{L}\p{N}_ ]+?)["”'`]?\s*[.!]?\s*$/iu;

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
  return String(text || "").match(/[\p{L}\p{N}_]+/gu) || [];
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
    if (known[i] || /^\d/.test(w) || w.length < 3 || COMMON.has(low) || tokenKnown.has(st) || exact.has(low)) {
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

  const corrected = String(text || "").replace(/[\p{L}\p{N}_]+/gu, (w) => map[stripVi(w)] || w);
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

// ======================== PHÂN LOẠI NGOÀI LỀ VS XÀM XÀM ========================
function isOffTopicNonCode(rawInput = "") {
  const text = String(rawInput || "").trim();
  if (!text) return false;
  return (
    hasWord(text, "chào|xin chào|hello|hi|hey|alo|chao|khỏe không|khoẻ không|dạo này sao|bạn ổn không|bạn là ai|bạn tên gì|tên bạn là gì|bạn làm được gì|giúp được gì|tạm biệt|bye|hẹn gặp lại|goodbye|cảm ơn|cám ơn|thanks|xin lỗi|sorry") ||
    hasWord(text, "ăn gì|ngủ mấy giờ|thức khuya|trời nóng|trời mưa|trời lạnh|đi học|đi làm|cuối tuần|thể thao|bóng đá|nghe nhạc|xem phim|du lịch|mua sắm|tiền bạc|sức khỏe|gia đình|bạn bè")
  );
}

function isNonsenseInput(rawInput = "") {
  const clean = String(rawInput || "").trim();
  const words = tokenizeWords(clean);
  if (!clean) return true;

  // Từ lặp kéo dài kiểu "aaaa", "hahaha", "xàm xàm", "blabla", hoặc từ vô nghĩa ngắn không dấu/không có nguyên âm
  if (/^(.)\1{2,}$/iu.test(clean)) return true;
  if (hasWord(clean, "xàm|xàm xàm|nhảm|nhảm nhí|bla|blabla|linh tinh|tào lao|vớ vẩn|luyên thuyên")) return true;

  const noVowelWords = words.filter((w) => {
    const low = stripVi(w);
    return low.length >= 4 && !/[aeiouy]/i.test(low);
  });
  if (words.length >= 1 && noVowelWords.length === words.length) return true;

  return false;
}

// ======================== TRẠNG THÁI CODE & 3 KIỂU SỬA ========================
const STOP = new Set([
  "viết", "tạo", "làm", "sinh", "code", "luau", "script", "cho", "mình", "tôi",
  "một", "1", "giúp", "hãy", "cái", "đoạn", "về", "bằng", "nó", "của", "vào", "ra", "nx", "nhé", "đi"
]);

const CODE_SESSION = {
  target: null,
  createNew: false,
  corner: null,
  rainbow: false,
  rainbowSpeed: 0.25,
  spin: false,
  spinDeg: 90,
  damage: null,
  teleport: false,
  click: false,
  loopCount: null,
  historyStack: []
};

function cloneCodeState() {
  return {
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
    loopCount: CODE_SESSION.loopCount
  };
}

function applySnapshot(snap) {
  if (!snap) return;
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
  CODE_SESSION.loopCount = snap.loopCount ?? null;
}

function codeKeywords(raw) {
  return normText(raw).split(" ").filter((w) => w && !STOP.has(w));
}

function detectFeatureFlags(lower = "", nums = []) {
  const hasRainbow = /\b(rainbow|cầu vồng|hsv|đổi màu)\b/i.test(lower);
  const hasCorner = /\b(bo góc|corner|uicorner|góc tròn)\b/i.test(lower);
  const hasSpin = /\b(xoay|quay|spin|rotate)\b/i.test(lower);
  const hasDamage = /\b(sát thương|damage|kill|lava)\b/i.test(lower);
  const hasTeleport = /\b(dịch chuyển|teleport)\b/i.test(lower);
  const hasClick = /\b(click|bấm|nhấn|kích hoạt|activated)\b/i.test(lower);
  const hasLoop = /\b(lặp|loop|for|while)\b/i.test(lower);

  let target = null;
  if (/\b(button|nút|btn|textbutton|imagebutton)\b/i.test(lower)) target = "button";
  else if (/\b(part|khối|gạch|brick)\b/i.test(lower)) target = "part";
  else if (/\b(gui|frame|menu)\b/i.test(lower)) target = "gui";
  else if (/\b(leaderstats|tiền|xu|coin|điểm)\b/i.test(lower)) target = "leaderstats";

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
    loopCount: hasLoop && firstNum && firstNum > 0 ? Math.min(Math.floor(firstNum), 1000) : 10
  };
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

function applyEditToSession(action) {
  if (!CODE_SESSION.target) return false;
  const { kind, lower, nums } = action;
  const f = detectFeatureFlags(lower, nums);

  CODE_SESSION.historyStack.push(cloneCodeState());

  if (kind === "remove") {
    const mentionsSpecific = f.hasRainbow || f.hasCorner || f.hasSpin || f.hasDamage || f.hasTeleport || f.hasClick || f.hasLoop;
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
    if (f.hasLoop) CODE_SESSION.loopCount = null;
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
    if (f.hasLoop || /\b(lặp|loop|số lần)\b/i.test(lower)) {
      CODE_SESSION.loopCount = val && val > 0 ? Math.min(Math.floor(val), 1000) : 10;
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
    if (f.hasLoop) {
      CODE_SESSION.loopCount = f.loopCount;
    }
    return true;
  }

  return false;
}

function buildASTFromSession() {
  const body = [];
  const features = [];
  const target = CODE_SESSION.target || "button";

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

    if (CODE_SESSION.loopCount !== null) {
      body.push(
        AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr(String(CODE_SESSION.loopCount)), null, [
          AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Text"), AST.callExpr(AST.rawExpr("tostring"), [AST.rawExpr("i")]), "="),
          AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.1")]))
        ])
      );
      features.push(`lặp cập nhật chữ ${CODE_SESSION.loopCount} lần`);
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

function handleCode(rawInput, tokens, effectiveMemory = {}) {
  const edit = parseEditAction(rawInput);

  if (edit.kind !== "none" && CODE_SESSION.target) {
    const updated = applyEditToSession(edit);
    if (updated) {
      const built = buildASTFromSession();
      if (built) {
        const { ast, fixes } = validateAndRepairAST(built.ast);
        const code = sanitizeLuauOutput(emitBlock(ast.body, 0));
        const check = typeof verifyEmittedCode === "function"
          ? verifyEmittedCode(code)
          : { valid: Boolean(code.trim()), lineCount: code.split("\n").length };

        const featText = built.features.join(", ");
        const desc = `Đã cập nhật code: ${featText}. Dùng **${built.suggestedType}** và đặt ở **${built.suggestedPlace}**.`;
        return result(`${desc}\n` + wrapCodeFence(code), {
          confidence: 0.92,
          mode: `code-sửa-${edit.kind}`,
          associatedWords: ["luau", "ast", CODE_SESSION.target],
          selfCheck: `Cập nhật trạng thái AST (${edit.kind}) | ${check.lineCount} dòng | sửa AST:${fixes.length}`
        });
      }
    }
  }

  const nums = extractNumbers(rawInput).map(Number);
  const f = detectFeatureFlags(String(rawInput || "").toLowerCase(), nums);
  if (f.target || f.hasCorner || f.hasRainbow || f.hasSpin || f.hasDamage || f.hasTeleport) {
    CODE_SESSION.historyStack = [];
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
    CODE_SESSION.loopCount = f.hasLoop ? f.loopCount : null;

    const built = buildASTFromSession();
    if (built) {
      const { ast, fixes } = validateAndRepairAST(built.ast);
      const code = sanitizeLuauOutput(emitBlock(ast.body, 0));
      const check = typeof verifyEmittedCode === "function"
        ? verifyEmittedCode(code)
        : { valid: Boolean(code.trim()), lineCount: code.split("\n").length };

      const featText = built.features.join(", ");
      const desc = `Đoạn này sẽ ${featText}. Dùng **${built.suggestedType}** và đặt ở **${built.suggestedPlace}**.`;
      return result(`${desc}\n` + wrapCodeFence(code), {
        confidence: 0.9,
        mode: "code-ast",
        associatedWords: ["luau", "ast", CODE_SESSION.target],
        selfCheck: `Code dựng AST | ${check.lineCount} dòng | sửa AST:${fixes.length}`
      });
    }
  }

  const synth = synthesizeLuauCode(rawInput);
  if (synth && synth.valid && synth.code && synth.code.trim()) {
    const featText = (synth.features && synth.features.length)
      ? synth.features.join(", ")
      : "xử lý logic theo yêu cầu";
    const desc = `Đoạn này sẽ ${featText}. Dùng **${synth.suggestedType || "Script"}** và đặt ở **${synth.suggestedPlace || "ServerScriptService"}**.`;
    return result(`${desc}\n` + wrapCodeFence(synth.code), {
      confidence: 0.8,
      mode: "code-ast",
      associatedWords: ["luau", (synth.intent && synth.intent.fnName) || "ast"],
      selfCheck: `Code dựng AST | ${synth.lineCount} dòng`
    });
  }

  return result("tôi chỉ bt code ko bt chat", {
    confidence: 0.6,
    mode: "chỉ-biết-code",
    needsHelp: false,
    selfCheck: "Yêu cầu không rõ -> trả lời chỉ biết code"
  });
}

function isEditOrCodeTrigger(rawInput, tokens) {
  if (isCodeRequest(rawInput, tokens)) return true;
  if (!CODE_SESSION.target) return false;
  const edit = parseEditAction(rawInput);
  return edit.kind !== "none";
}

function thinkCore(vocabResult, memory = {}) {
  const rawInput = (vocabResult && vocabResult.input) || "";
  const tokens = (vocabResult && vocabResult.tokens) || [];

  if (isEditOrCodeTrigger(rawInput, tokens)) {
    return handleCode(rawInput, tokens, memory);
  }

  if (isOffTopicNonCode(rawInput)) {
    return result("Xin chào bạn cần code gì ko", {
      confidence: 0.95,
      mode: "ngoài-lề-code",
      selfCheck: "Chủ đề không liên quan tới code"
    });
  }

  if (isNonsenseInput(rawInput)) {
    return result("tôi chỉ bt code ko bt chat", {
      confidence: 0.95,
      mode: "nói-xàm",
      selfCheck: "Người dùng nói xàm xàm"
    });
  }

  return result("tôi chỉ bt code ko bt chat", {
    confidence: 0.75,
    mode: "chỉ-biết-code",
    selfCheck: "Không phải yêu cầu code -> trả lời chỉ biết code"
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
