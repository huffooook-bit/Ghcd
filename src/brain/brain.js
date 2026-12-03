// Brain.js - bản nâng cấp có nhận diện ý định, lọc từ thô, ngữ cảnh nối tiếp,
// tổng hợp AST Luau, đoán/học từ lạ, và bản async để gọi API khi bot không chắc.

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

function pick(list, avoid = []) {
  const fresh = list.filter((x) => !avoid.includes(normText(x)));
  const pool = fresh.length ? fresh : list;
  return pool[Math.floor(Math.random() * pool.length)];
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
  "chào": ["chào", "xin chào", "hello", "alo", "hey"],
  "cảm ơn": ["cảm ơn", "cám ơn", "thanks", "camon"],
  "tạm biệt": ["tạm biệt", "bye", "goodbye"],
  "xin lỗi": ["xin lỗi", "sorry"]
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

// ======================== Ý ĐỊNH (xưng "mình", gọi "bạn") ========================
const INTENTS = [
  { name: "chao", test: (t) => hasWord(t, "chào|xin chào|hello|hi|hey|alo|chao"),
    replies: ["Chào bạn! Mình giúp gì được cho bạn nào?", "Xin chào! Hôm nay bạn cần mình hỗ trợ gì?", "Chào bạn, mình đang nghe đây."] },
  { name: "camOn", test: (t) => hasWord(t, "cảm ơn|cám ơn|thanks|thank you|thank"),
    replies: ["Không có gì đâu bạn!", "Rất vui được giúp bạn.", "Bạn cần gì cứ nói mình nhé."] },
  { name: "tamBiet", test: (t) => hasWord(t, "tạm biệt|bye|hẹn gặp lại|goodbye"),
    replies: ["Tạm biệt bạn, hẹn gặp lại nhé!", "Bye bạn, khi nào cần cứ quay lại."] },
  { name: "khoe", test: (t) => hasWord(t, "khỏe không|khoẻ không|dạo này sao|bạn ổn không|how are you"),
    replies: ["Mình ổn, cảm ơn bạn đã hỏi. Còn bạn thì sao?", "Mình vẫn tốt. Bạn cần mình giúp gì không?"] },
  { name: "ten", test: (t) => hasWord(t, "bạn là ai|bạn tên gì|tên bạn là gì|ai tạo ra bạn|who are you"),
    replies: ["Mình là một chatbot nhỏ, biết trò chuyện và viết code Luau cho Roblox.", "Mình là chatbot hỗ trợ trò chuyện và viết code Luau."] },
  { name: "lamDuoc", test: (t) => hasWord(t, "bạn làm được gì|bạn biết làm gì|giúp được gì|what can you do"),
    replies: ["Mình trò chuyện và viết code Luau như nút đổi màu, part, cửa tự mở, lưu dữ liệu. Bạn thử bảo mình viết một cái xem."] },
  { name: "xinLoi", test: (t) => hasWord(t, "xin lỗi|sorry"),
    replies: ["Không sao đâu bạn.", "Bạn đừng bận tâm, tiếp tục nhé."] },
  { name: "khen", test: (t) => hasWord(t, "giỏi quá|hay quá|tuyệt vời|đỉnh quá|good bot"),
    replies: ["Cảm ơn bạn, mình sẽ cố gắng hơn nữa!", "Bạn khen làm mình vui quá."] }
];

function matchIntent(rawInput, recentSeen) {
  const words = tokenizeWords(rawInput);
  if (words.length > 11) return null;
  for (const it of INTENTS) {
    if (it.test(rawInput)) {
      return { name: it.name, reply: pick(it.replies, recentSeen) };
    }
  }
  return null;
}

// ======================== NGỮ CẢNH & CODE LUAU ========================
const STOP = new Set([
  "viết", "tạo", "làm", "sinh", "code", "luau", "script", "cho", "mình", "tôi",
  "một", "1", "giúp", "hãy", "cái", "đoạn", "về", "bằng", "nó", "của", "vào", "ra"
]);

function codeKeywords(raw) {
  return normText(raw).split(" ").filter((w) => w && !STOP.has(w));
}

function isFollowUpCodeEdit(rawInput = "") {
  const lower = String(rawInput || "").trim().toLowerCase();
  const words = tokenizeWords(lower);
  if (words.length === 0 || words.length > 8) return false;
  return (
    /^(thêm|cho thêm|gắn thêm|đổi|sửa|chỉnh|làm|cho)\b/i.test(lower) ||
    /\b(rainbow|cầu vồng|bo góc|corner|xoay|quay|sát thương|damage|click|nháy|tốc độ|speed)\b/i.test(lower)
  );
}

function resolveCodeContext(rawInput, memory = {}) {
  const history = Array.isArray(memory.history) ? memory.history : [];
  const userTurns = history.filter((m) => m && m.role === "user" && textOf(m).trim());
  const lastUserTurn = userTurns[userTurns.length - 1];
  const prevText = lastUserTurn ? textOf(lastUserTurn).trim() : "";

  const refersPrevious =
    /\b(nó|cái đó|cái này|như trên|tiếp|sửa lại|thêm vào)\b/i.test(String(rawInput || "")) ||
    isFollowUpCodeEdit(rawInput);

  const combinedInput = refersPrevious && prevText ? `${prevText}, ${rawInput}` : rawInput;
  const nums = extractNumbers(combinedInput);

  return {
    combinedInput,
    prevText,
    nums,
    isFollowUp: Boolean(refersPrevious && prevText)
  };
}

function codeFromLibrary(rawInput) {
  if (typeof LuauLang.searchLuauSnippets !== "function") return null;
  const kw = codeKeywords(rawInput).join(" ");
  if (!kw) return null;
  const found = LuauLang.searchLuauSnippets(kw, 1 + CONFIG.maxAlternatives);
  if (!found.length) return null;
  const top = found[0];
  const topScore = typeof top.score === "number" ? top.score : CONFIG.minSnippetScore;
  if (topScore < CONFIG.minSnippetScore) return null;
  const kwSet = new Set(kw.split(" ").map(stripVi));
  if (!(top.tags || []).some((t) => kwSet.has(stripVi(t)))) return null;
  return { top, others: found.slice(1) };
}

function synthesizeFlexibleAST(rawInput, nums = []) {
  const lower = String(rawInput || "").toLowerCase();
  const nVal = nums.length ? String(Number(nums[0]) || 10) : "10";

  if (AST && typeof validateAndRepairAST === "function" && typeof emitBlock === "function") {
    const body = [];
    const features = [];
    const hasSpeed = /\b(speed|tốc độ|chạy nhanh|walkspeed)\b/i.test(lower);
    const hasPart = /\b(part|khối|gạch|brick)\b/i.test(lower);
    const hasLoop = /\b(lặp|loop|for|while|nhiều lần|mãi)\b/i.test(lower);
    const hasPrint = /\b(in|print|báo|log)\b/i.test(lower);

    if (hasSpeed) {
      const speedNum = nums.length ? String(Number(nums[0]) || 28) : "28";
      body.push(AST.localVar("Players", null, AST.rawExpr('game:GetService("Players")')));
      body.push(
        AST.fnDecl(
          "setWalkSpeed",
          ["player", "speedVal: number"],
          null,
          [
            AST.localVar("char", null, AST.rawExpr("player.Character")),
            AST.localVar(
              "hum",
              null,
              AST.logicalExpr(
                "and",
                AST.rawExpr("char"),
                AST.methodCallExpr(AST.rawExpr("char"), "FindFirstChildOfClass", [AST.rawExpr('"Humanoid"')])
              )
            ),
            AST.ifStmt(
              AST.rawExpr("hum"),
              [AST.assign(AST.memberExpr(AST.rawExpr("hum"), "WalkSpeed"), AST.rawExpr(speedNum), "=")],
              []
            ),
            AST.returnStmt([])
          ],
          true
        )
      );
      body.push(AST.returnStmt([AST.rawExpr("setWalkSpeed")]));
      features.push(`cập nhật WalkSpeed thành ${speedNum} cho nhân vật`);
    } else if (hasPart) {
      const partVar = toIdentifier("part", "part");
      body.push(AST.localVar(partVar, null, AST.rawExpr("script.Parent")));
      if (hasLoop) {
        body.push(
          AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr(nVal), null, [
            AST.assign(
              AST.memberExpr(AST.rawExpr(partVar), "Transparency"),
              AST.binaryExpr("*", AST.binaryExpr("/", AST.rawExpr("i"), AST.rawExpr(nVal)), AST.rawExpr("0.8")),
              "="
            ),
            AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.1")]))
          ])
        );
        features.push(`đổi độ trong suốt của Part qua ${nVal} bước`);
      } else {
        body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Anchored"), AST.rawExpr("true"), "="));
        features.push("cố định Anchored = true cho Part");
      }
      if (hasPrint) {
        body.push(AST.exprStmt(AST.callExpr(AST.rawExpr("print"), [AST.rawExpr(`"Đã xử lý " .. ${partVar}.Name`)])));
        features.push("in tên Part sau khi xử lý");
      }
    } else {
      const fnName = toIdentifier(codeKeywords(rawInput).slice(0, 2).join(" ") || "runTask", "runTask");
      const loopBody = hasPrint
        ? [AST.exprStmt(AST.callExpr(AST.rawExpr("print"), [AST.rawExpr('"Bước " .. tostring(i)')]))]
        : [AST.assign(AST.rawExpr("total"), AST.rawExpr("i"), "+=")];

      body.push(
        AST.fnDecl(
          fnName,
          ["count: number"],
          "number",
          [
            AST.localVar("total", "number", AST.rawExpr("0")),
            AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr("count"), null, loopBody),
            AST.returnStmt([AST.rawExpr("total")])
          ],
          true
        )
      );
      body.push(AST.returnStmt([AST.callExpr(AST.rawExpr(fnName), [AST.rawExpr(nVal)])]));
      features.push(`chạy vòng lặp ${nVal} bước trong hàm ${fnName}`);
    }

    const { ast, fixes } = validateAndRepairAST(AST.program(body));
    const code = sanitizeLuauOutput(emitBlock(ast.body, 0));
    const check = typeof verifyEmittedCode === "function"
      ? verifyEmittedCode(code)
      : { valid: Boolean(code.trim()), lineCount: code.split("\n").length };

    return {
      code,
      valid: check.valid,
      fixes,
      lineCount: check.lineCount || code.split("\n").length,
      fnName: "ast",
      intent: {
        entities: { hasSpeed, hasPart, hasLoop },
        fnName: "ast",
        repeatCount: Number(nVal) || 10,
        features
      }
    };
  }

  return synthesizeLuauCode(rawInput);
}

function handleCode(rawInput, tokens, effectiveMemory = {}) {
  const ctx = resolveCodeContext(rawInput, effectiveMemory);
  const queryText = ctx.combinedInput || rawInput;

  if (!ctx.isFollowUp) {
    const lib = codeFromLibrary(queryText) || (queryText !== rawInput ? codeFromLibrary(rawInput) : null);
    if (lib) {
      const desc = `${lib.top.title}. Dùng **${lib.top.kind}** và đặt theo cấu trúc của đối tượng/hệ thống tương ứng.`;
      let text = `${desc}\n` + wrapCodeFence(lib.top.code);
      if (lib.others.length) {
        text += "\nGợi ý liên quan: " + lib.others.map((o) => o.title).join("; ") + ".";
      }
      return result(text, {
        confidence: 0.95,
        mode: "code-mẫu",
        associatedWords: ["luau", lib.top.id || ""],
        selfCheck: "Code mẫu đã kiểm tra | " + lib.top.title
      });
    }
  }

  const synth = synthesizeLuauCode(queryText);
  const flags = synth.intent && synth.intent.entities ? Object.values(synth.intent.entities) : [];
  const understood = flags.some(Boolean);

  if (understood && synth.valid) {
    const featText = (synth.features && synth.features.length)
      ? synth.features.join(", ")
      : "xử lý logic theo yêu cầu";
    const desc = `Đoạn này sẽ ${featText}. Dùng **${synth.suggestedType}** và đặt ở **${synth.suggestedPlace}**.`;
    const status = synth.fixes.length
      ? `Hợp lệ (đã sửa ${synth.fixes.length} điểm, ${synth.lineCount} dòng)`
      : `Hợp lệ (${synth.lineCount} dòng)`;
    return result(`${desc}\n` + wrapCodeFence(synth.code), {
      confidence: 0.88,
      mode: "code-ast",
      associatedWords: ["luau", (synth.intent && synth.intent.fnName) || "ast"],
      selfCheck: "Code dựng AST | " + status
    });
  }

  const flex = synthesizeFlexibleAST(queryText, ctx.nums);
  if (flex && flex.valid && flex.code && flex.code.trim()) {
    const featText = (flex.intent && flex.intent.features && flex.intent.features.length)
      ? flex.intent.features.join(", ")
      : "thực thi logic theo ngữ cảnh";
    const desc = `Đoạn này sẽ ${featText}. Dùng **Script** và đặt ở **ServerScriptService**.`;
    return result(`${desc}\n` + wrapCodeFence(flex.code), {
      confidence: 0.78,
      mode: "code-ast-linh-hoạt",
      associatedWords: ["luau", "ast", flex.fnName || "flex"],
      selfCheck: `Code AST linh hoạt | ${flex.lineCount} dòng`
    });
  }

  return result(
    "Mình chưa rõ bạn muốn đoạn code này làm gì. Bạn thử nói rõ đối tượng hoặc hành động (ví dụ: nút đổi màu, part, vòng lặp, tốc độ chạy) nhé?",
    { confidence: 0.3, mode: "code-không-rõ", needsHelp: true, selfCheck: "Chưa đủ tín hiệu để dựng AST" }
  );
}

// ======================== TRÒ CHUYỆN ========================
function buildThoughtState(rawInput, memory = {}) {
  const clean = String(rawInput || "").trim();
  const inputWords = tokenizeWords(clean);
  const recent5 = (Array.isArray(memory.history) ? memory.history : []).slice(-5);
  const anchors = Array.isArray(memory.anchors) ? memory.anchors : [];

  const anchorText = anchors.map(textOf).filter(Boolean).join(" ");
  const recentText = recent5.map(textOf).filter(Boolean).join(" ");
  const contextSummary = [anchorText, recentText, clean].filter(Boolean).join(" | ");

  const inputNums = extractNumbers(clean);
  const anchorNums = extractNumbers(anchorText);

  const baseThought = {
    rawInput: clean,
    inputWords,
    recent5,
    anchorText,
    recentText,
    contextSummary,
    expectedNums: inputNums.length ? inputNums : anchorNums,
    targetMinLen: inputWords.length <= 3 ? 3 : 5,
    targetMaxLen: inputWords.length <= 3 ? 14 : 18
  };

  const semCtx = retrieveSemanticContext(baseThought, 8);
  const anchorEmb = anchorText ? embedText(anchorText) : null;
  return { ...baseThought, semCtx, anchorEmb };
}

function evaluateDraft(candidate, thought) {
  const candClean = String(candidate || "").trim();
  const candNorm = normText(candClean);
  const candWords = tokenizeWords(candClean);

  if (!candClean) {
    return { candidate: candClean, score: -999, confidence: 0, signals: ["rỗng"] };
  }

  const candEmb = embedText(candClean);
  const simCurrent = cosineSimilarity(thought.semCtx.currentEmb, candEmb);
  const simExpanded = cosineSimilarity(thought.semCtx.expandedEmb, candEmb);
  const simAnchor = thought.anchorEmb ? cosineSimilarity(thought.anchorEmb, candEmb) : 0;

  let score = simCurrent * 55 + simExpanded * 30 + simAnchor * 15;
  const signals = [`ngữ nghĩa:${((simCurrent * 0.7 + simExpanded * 0.3) * 100).toFixed(0)}%`];

  if (RUDE.test(candClean)) {
    score -= CONFIG.rudePenalty;
    signals.push("thô tục");
  }

  if (candNorm === normText(thought.rawInput)) {
    score -= 25;
    signals.push("nhại câu nhập");
  }

  const seen = thought.recent5.map((m) => normText(textOf(m)));
  if (seen.includes(candNorm)) {
    score -= 40;
    signals.push("lặp câu trước");
  }

  const candNums = extractNumbers(candClean);
  if (thought.expectedNums.length > 0 && candNums.length > 0) {
    const stray = candNums.some((n) => !thought.expectedNums.includes(n));
    if (stray) {
      score -= 25;
      signals.push("số lạ");
    } else {
      score += 12;
      signals.push("khớp số");
    }
  }

  const len = candWords.length;
  if (len < 3) {
    score -= 14;
    signals.push("quá ngắn");
  } else if (len >= thought.targetMinLen && len <= thought.targetMaxLen) {
    score += 6;
  } else if (len > thought.targetMaxLen + 10) {
    score -= 6;
    signals.push("quá dài");
  }

  if (candWords.some((w, i) => i > 0 && w.toLowerCase() === candWords[i - 1].toLowerCase())) {
    score -= 12;
    signals.push("lặp từ liền nhau");
  }

  const confidence = Math.max(0.05, Math.min(0.99, (score + 10) / 55));
  return {
    candidate: candClean,
    score: Number(score.toFixed(1)),
    confidence: Number(confidence.toFixed(2)),
    signals
  };
}

function chat(rawInput, effectiveMemory) {
  const thought = buildThoughtState(rawInput, effectiveMemory);
  const { candidates, dailyLinesCount, semCtx } = speakCandidates(thought, 8);

  const ranked = (candidates || [])
    .map((c) => evaluateDraft(c, thought))
    .filter((r) => r.score > -900)
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  const assoc = (semCtx && semCtx.associatedWords) || [];
  const topAssoc = assoc.slice(0, 3).join(", ") || "chưa rõ";

  if (!best || best.confidence < CONFIG.minConfidence || best.signals.includes("thô tục")) {
    return result("Mình chưa hiểu ý bạn lắm, bạn nói rõ hơn một chút được không?", {
      confidence: best ? best.confidence : 0.1,
      score: best ? best.score : 0,
      mode: "hỏi-lại",
      needsHelp: true,
      associatedWords: assoc,
      candidatesRanked: ranked,
      dailyLinesCount,
      selfCheck: `Không đủ tự tin (${best ? Math.round(best.confidence * 100) : 0}%) | Liên tưởng:[${topAssoc}]`
    });
  }

  return result(best.candidate, {
    confidence: best.confidence,
    score: best.score,
    mode: "chọn-câu",
    associatedWords: assoc,
    candidatesRanked: ranked,
    dailyLinesCount,
    selfCheck: `Tự tin:${Math.round(best.confidence * 100)}% | Điểm:${best.score} | Liên tưởng:[${topAssoc}] | ${best.signals.slice(0, 2).join(", ")}`
  });
}

// ======================== LÕI TRẢ LỜI NỘI BỘ ========================
function thinkCore(vocabResult, memory = {}) {
  const rawInput = (vocabResult && vocabResult.input) || "";
  const tokens = (vocabResult && vocabResult.tokens) || [];

  const effectiveMemory =
    memory && (memory.history || memory.anchors) ? memory : (vocabResult && vocabResult.memory) || {};
  const recentSeen = (Array.isArray(effectiveMemory.history) ? effectiveMemory.history : [])
    .slice(-5).map((m) => normText(textOf(m)));

  if (isCodeRequest(rawInput, tokens)) {
    return handleCode(rawInput, tokens, effectiveMemory);
  }

  const intent = matchIntent(rawInput, recentSeen);
  if (intent) {
    return result(intent.reply, {
      confidence: 0.93,
      mode: "ý-định:" + intent.name,
      selfCheck: "Ý định: " + intent.name
    });
  }

  return chat(rawInput, effectiveMemory);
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

// ======================== HÀM CHÍNH ========================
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
  INTENTS,
  CONCEPTS,
  learnWord,
  exportLearned,
  importLearned,
  addConcept,
  tryTeach,
  guessUnknownWords
};
