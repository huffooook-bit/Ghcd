// Brain.js - tổng hợp code Luau qua AST, kèm mô tả, loại script và vị trí đặt trong Roblox Studio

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
  rudePenalty: 100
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

function describeCodePlacement(intent = {}, queryText = "") {
  const entities = intent.entities || {};
  const lower = String(queryText || "").toLowerCase();

  let scriptType = "Script";
  let placement = "bên trong đối tượng mục tiêu (Part/NPC) hoặc ServerScriptService";
  const partsDesc = [];

  if (entities.hasLeaderstats) {
    scriptType = "Script";
    placement = "ServerScriptService";
    partsDesc.push("tạo thư mục leaderstats và chỉ số cho người chơi khi vào game");
  }
  if (entities.hasRemote) {
    const isClient = /\b(client|fireserver|nút|button)\b/i.test(lower);
    scriptType = isClient ? "LocalScript" : "Script";
    placement = isClient ? "bên trong nút/UI ở StarterGui" : "ServerScriptService";
    partsDesc.push(isClient ? "gửi tín hiệu từ client lên server qua RemoteEvent" : "lắng nghe sự kiện từ client trên server qua RemoteEvent");
  }
  if (entities.hasNpc) {
    scriptType = "Script";
    placement = "bên trong model NPC (có Humanoid và HumanoidRootPart)";
    partsDesc.push("điều khiển NPC di chuyển theo hướng mục tiêu khi còn máu");
  }
  if (entities.hasButton) {
    scriptType = "LocalScript";
    placement = "bên trong GuiButton (TextButton hoặc ImageButton) dưới StarterGui";
    if (entities.hasRainbow) partsDesc.push("đổi màu cầu vồng liên tục cho nút bằng Color3.fromHSV");
    else if (entities.hasLoop) partsDesc.push(`cập nhật nội dung nút theo vòng lặp ${intent.repeatCount || 10} bước`);
    else partsDesc.push("bắt sự kiện kích hoạt của nút");
  }
  if (entities.hasGui) {
    scriptType = "LocalScript";
    placement = "bên trong nút điều khiển (cùng cấp với MainFrame bên trong ScreenGui)";
    partsDesc.push("bật/tắt trạng thái hiển thị của khung giao diện khi bấm");
  }
  if (entities.hasPart) {
    scriptType = "Script";
    placement = "bên trong Part mục tiêu trong Workspace";
    if (entities.hasRainbow) partsDesc.push("đổi màu cầu vồng liên tục cho Part bằng Color3.fromHSV");
    if (entities.hasSpin) partsDesc.push("xoay Part liên tục theo trục dọc mỗi khung hình");
    if (entities.hasDamage) partsDesc.push("gây sát thương cho Humanoid khi chạm vào Part");
    if (entities.hasTeleport) partsDesc.push("dịch chuyển nhân vật tới vị trí đích khi chạm vào Part");
    if (!partsDesc.length) {
      partsDesc.push(entities.hasLoop ? `thay đổi độ trong suốt của Part qua ${intent.repeatCount || 10} bước` : "cố định Part (Anchored)");
    }
  }
  if (entities.hasSpeed || entities.hasJump) {
    scriptType = entities.hasSpeed && /\b(shift|chạy nhanh|input)\b/i.test(lower) ? "LocalScript" : "Script";
    placement = scriptType === "LocalScript" ? "StarterPlayerScripts" : "ServerScriptService";
    partsDesc.push(entities.hasSpeed ? "cập nhật chỉ số WalkSpeed cho nhân vật" : "cập nhật chỉ số JumpPower cho nhân vật");
  }

  if (!partsDesc.length) {
    scriptType = "Script";
    placement = "ServerScriptService hoặc test trong Command Bar / Script";
    if (entities.hasTable) partsDesc.push("duyệt các phần tử trong bảng và in ra");
    else if (entities.hasRainbow) partsDesc.push("tính giá trị màu cầu vồng theo bước bằng Color3.fromHSV");
    else if (entities.hasLoop) partsDesc.push("tính tổng dãy số theo vòng lặp");
    else partsDesc.push(`thực thi hàm ${intent.fnName || "computeResult"} và trả về kết quả`);
  }

  const summary = partsDesc.join("; ");
  const capitalized = summary.charAt(0).toUpperCase() + summary.slice(1);
  return `${capitalized}. Dùng **${scriptType}** và đặt tại **${placement}**.`;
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
    needsHelp: Boolean(extra.needsHelp)
  };
}

// ======================== Ý ĐỊNH ========================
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

// ======================== NGỮ CẢNH & TỔNG HỢP AST ========================
const STOP = new Set([
  "viết", "tạo", "làm", "sinh", "code", "luau", "script", "cho", "mình", "tôi",
  "một", "1", "giúp", "hãy", "cái", "đoạn", "về", "bằng", "nó", "của", "vào", "ra"
]);

function stripVi(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
}

function codeKeywords(raw) {
  return normText(raw).split(" ").filter((w) => w && !STOP.has(w));
}

function resolveCodeContext(rawInput, memory = {}) {
  const history = Array.isArray(memory.history) ? memory.history : [];
  const lastUserTurn = [...history].reverse().find((m) => m && m.role === "user" && textOf(m).trim());
  const prevText = lastUserTurn ? textOf(lastUserTurn) : "";

  const refersPrevious = /\b(nó|cái đó|cái này|như trên|tiếp|sửa lại|thêm vào)\b/i.test(String(rawInput || ""));
  const combinedInput = refersPrevious && prevText ? `${prevText} ${rawInput}` : rawInput;

  const nums = extractNumbers(combinedInput);
  return {
    combinedInput,
    prevText,
    nums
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
              AST.logicalExpr("and", AST.rawExpr("char"), AST.methodCallExpr(AST.rawExpr("char"), "FindFirstChildOfClass", [AST.rawExpr('"Humanoid"')]))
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
    } else if (hasPart) {
      const partVar = toIdentifier("part", "part");
      body.push(AST.localVar(partVar, null, AST.rawExpr("script.Parent")));
      if (hasLoop) {
        body.push(
          AST.numericFor(
            "i",
            AST.rawExpr("1"),
            AST.rawExpr(nVal),
            null,
            [
              AST.assign(
                AST.memberExpr(AST.rawExpr(partVar), "Transparency"),
                AST.binaryExpr("*", AST.binaryExpr("/", AST.rawExpr("i"), AST.rawExpr(nVal)), AST.rawExpr("0.8")),
                "="
              ),
              AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.1")]))
            ]
          )
        );
      } else {
        body.push(
          AST.assign(
            AST.memberExpr(AST.rawExpr(partVar), "Anchored"),
            AST.rawExpr("true"),
            "="
          )
        );
      }
      if (hasPrint) {
        body.push(AST.exprStmt(AST.callExpr(AST.rawExpr("print"), [AST.rawExpr(`"Đã xử lý " .. ${partVar}.Name`)])));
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
    }

    const { ast, fixes } = validateAndRepairAST(AST.program(body));
    const code = sanitizeLuauOutput(emitBlock(ast.body, 0));
    const check = typeof verifyEmittedCode === "function" ? verifyEmittedCode(code) : { valid: Boolean(code.trim()), lineCount: code.split("\n").length };
    return {
      code,
      valid: check.valid,
      fixes,
      lineCount: check.lineCount || code.split("\n").length,
      fnName: "ast",
      intent: { entities: { hasSpeed, hasPart, hasLoop }, fnName: "ast", repeatCount: Number(nVal) || 10 }
    };
  }

  return synthesizeLuauCode(rawInput);
}

function handleCode(rawInput, tokens, effectiveMemory = {}) {
  const ctx = resolveCodeContext(rawInput, effectiveMemory);
  const queryText = ctx.combinedInput || rawInput;

  // 1) Thư viện code mẫu đã kiểm tra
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

  // 2) Tổng hợp qua AST chính
  const synth = synthesizeLuauCode(queryText);
  const flags = synth.intent && synth.intent.entities ? Object.values(synth.intent.entities) : [];
  const understood = flags.some(Boolean);

  if (understood && synth.valid) {
    const desc = describeCodePlacement(synth.intent, queryText);
    const status = synth.fixes.length
      ? `Hợp lệ (đã sửa ${synth.fixes.length} điểm, ${synth.lineCount} dòng)`
      : `Hợp lệ (${synth.lineCount} dòng)`;
    return result(`${desc}\n` + wrapCodeFence(synth.code), {
      confidence: 0.85,
      mode: "code-ast",
      associatedWords: ["luau", (synth.intent && synth.intent.fnName) || "ast"],
      selfCheck: "Code dựng AST | " + status
    });
  }

  // 3) AST linh hoạt cho yêu cầu lạ vẫn có từ khóa hành động/số
  const flex = synthesizeFlexibleAST(queryText, ctx.nums);
  if (flex && flex.valid && flex.code && flex.code.trim()) {
    const desc = describeCodePlacement(flex.intent, queryText);
    return result(`${desc}\n` + wrapCodeFence(flex.code), {
      confidence: 0.75,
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

// ======================== HÀM CHÍNH ========================
function thinkAndRespond(vocabResult, memory = {}) {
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
    return result(intent.reply, { confidence: 0.93, mode: "ý-định:" + intent.name,
      selfCheck: "Ý định: " + intent.name });
  }

  return chat(rawInput, effectiveMemory);
}

async function thinkAndRespondAsync(vocabResult, memory = {}, options = {}) {
  const base = thinkAndRespond(vocabResult, memory);
  if (!base.needsHelp || typeof options.callAPI !== "function") return base;

  try {
    const rawInput = (vocabResult && vocabResult.input) || "";
    const reply = String(await options.callAPI(rawInput, memory) || "").trim();
    if (!reply || RUDE.test(reply)) return base;
    return result(reply, { confidence: 0.85, mode: "api", selfCheck: "Trả lời từ API (bot nội bộ không chắc)" });
  } catch (e) {
    return base;
  }
}

module.exports = { thinkAndRespond, thinkAndRespondAsync, CONFIG, INTENTS };
