const { speakCandidates } = require("./mouthGenerator");
const {
  retrieveSemanticContext,
  embedText,
  cosineSimilarity
} = require("./DataKnowledge");
const {
  isCodeRequest,
  toLuauIdentifier,
  verifyLuauSyntax,
  repairLuauSyntax,
  searchLuauSnippets
} = require("./LuauLang");

function tokenizeWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function extractNumbers(text) {
  return String(text || "").match(/\d+(?:[.,]\d+)?/g) || [];
}

function translateIntentToLuau(rawInput = "") {
  const lower = String(rawInput || "").toLowerCase();

  const wantsButton = /\b(button|nút|textbutton|imagebutton)\b/i.test(lower);
  const wantsRainbow = /\b(rainbow|cầu vồng|đổi màu|màu)\b/i.test(lower);
  const wantsLoop = /\b(lặp|loop|for|while|liên tục|mãi)\b/i.test(lower);

  const lines = [];

  if (wantsButton) {
    const btnVar = toLuauIdentifier("button", "button");
    lines.push(`local ${btnVar} = script.Parent`);
    lines.push(`if ${btnVar} and ${btnVar}:IsA("GuiButton") then`);

    if (wantsRainbow) {
      lines.push("\ttask.spawn(function()");
      lines.push("\t\tlocal hue = 0");
      lines.push("\t\twhile true do");
      lines.push("\t\t\tlocal dt = task.wait()");
      lines.push("\t\t\thue = (hue + dt * 0.25) % 1");
      lines.push(`\t\t\t${btnVar}.BackgroundColor3 = Color3.fromHSV(hue, 1, 1)`);
      lines.push("\t\tend");
      lines.push("\tend)");
    } else if (wantsLoop) {
      lines.push("\tfor i = 1, 10 do");
      lines.push(`\t\t${btnVar}.Text = tostring(i)`);
      lines.push("\t\ttask.wait(0.1)");
      lines.push("\tend");
    } else {
      lines.push(`\t${btnVar}.Activated:Connect(function()`);
      lines.push("\t\treturn true");
      lines.push("\tend)");
    }

    lines.push("end");
  } else if (wantsRainbow) {
    lines.push("local function stepRainbow(hue: number, dt: number): number");
    lines.push("\treturn (hue + dt * 0.25) % 1");
    lines.push("end");
    lines.push("local currentHue = stepRainbow(0, 0.016)");
    lines.push("return Color3.fromHSV(currentHue, 1, 1)");
  } else {
    const fnName = toLuauIdentifier(
      rawInput.replace(/^(viết|tạo|làm|code)\s+/i, ""),
      "compute"
    );
    lines.push(`local function ${fnName}(x: number): number`);
    if (wantsLoop) {
      lines.push("\tlocal total = 0");
      lines.push("\tfor i = 1, x do");
      lines.push("\t\ttotal += i");
      lines.push("\tend");
      lines.push("\treturn total");
    } else {
      lines.push("\treturn x");
    }
    lines.push("end");
    lines.push(`return ${fnName}(1)`);
  }

  return lines.join("\n");
}

function buildLuauResponse(rawInput = "") {
  const matchedSnippets = searchLuauSnippets(rawInput, 1);
  const topSnippet = matchedSnippets[0] || null;

  let code = topSnippet ? topSnippet.code : translateIntentToLuau(rawInput);
  let check = verifyLuauSyntax(code);
  let repaired = false;

  if (!check.valid) {
    code = repairLuauSyntax(code);
    check = verifyLuauSyntax(code);
    repaired = true;
  }

  const status = check.valid
    ? repaired
      ? `Hợp lệ sau sửa (${check.lineCount} dòng)`
      : `Hợp lệ (${check.lineCount} dòng)`
    : `Lỗi: ${check.errors.join(", ")}`;

  const sourceLabel = topSnippet
    ? `Mẫu:${topSnippet.id} (${topSnippet.kind})`
    : "Tự dịch từ luật";

  return {
    code,
    valid: check.valid,
    repaired,
    errors: check.errors,
    lineCount: check.lineCount,
    sourceLabel,
    status
  };
}

function buildThoughtState(rawInput, memory = {}) {
  const clean = String(rawInput || "").trim();
  const inputWords = tokenizeWords(clean);
  const recent5 = (Array.isArray(memory.history) ? memory.history : []).slice(-5);
  const anchors = Array.isArray(memory.anchors) ? memory.anchors : [];

  const anchorText = anchors
    .map((a) => (typeof a === "string" ? a : a && a.text ? a.text : ""))
    .filter(Boolean)
    .join(" ");

  const recentText = recent5
    .map((m) => (typeof m === "string" ? m : m && m.text ? m.text : ""))
    .filter(Boolean)
    .join(" ");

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
    targetMinLen: inputWords.length <= 3 ? 4 : 6,
    targetMaxLen: inputWords.length <= 3 ? 12 : 16
  };

  const semCtx = retrieveSemanticContext(baseThought, 8);

  return {
    ...baseThought,
    semCtx
  };
}

function evaluateDraft(candidate, thought) {
  const candClean = String(candidate || "").trim();
  const candLower = candClean.toLowerCase();
  const candWords = tokenizeWords(candClean);

  if (!candClean) {
    return { candidate: candClean, score: -999, confidence: 0, signals: ["rỗng"] };
  }

  const candEmb = embedText(candClean);
  const simCurrent = cosineSimilarity(thought.semCtx.currentEmb, candEmb);
  const simExpanded = cosineSimilarity(thought.semCtx.expandedEmb, candEmb);
  const simAnchor = thought.anchorText
    ? cosineSimilarity(embedText(thought.anchorText), candEmb)
    : 0;

  let score = simCurrent * 55 + simExpanded * 30 + simAnchor * 15;
  const signals = [`ngữ nghĩa:${((simCurrent * 0.7 + simExpanded * 0.3) * 100).toFixed(0)}%`];

  if (candLower === thought.rawInput.toLowerCase()) {
    score -= 25;
    signals.push("nhại câu nhập");
  }

  const recentBotTexts = thought.recent5
    .filter((m) => m && m.role === "bot" && m.text)
    .map((m) => String(m.text).trim().toLowerCase());

  if (recentBotTexts.includes(candLower)) {
    score -= 40;
    signals.push("lặp câu trước");
  }

  const candNums = extractNumbers(candClean);
  if (thought.expectedNums.length > 0 && candNums.length > 0) {
    const mismatch = thought.expectedNums.some((n) => !candNums.includes(n));
    if (mismatch) {
      score -= 25;
      signals.push("lệch số");
    } else {
      score += 12;
      signals.push("khớp số");
    }
  }

  if (candWords.length < 3) {
    score -= 14;
    signals.push("quá ngắn");
  } else if (candWords.length >= 4 && candWords.length <= 14) {
    score += 6;
  }

  const hasAdjacentRepeat = candWords.some(
    (w, idx) => idx > 0 && w.toLowerCase() === candWords[idx - 1].toLowerCase()
  );
  if (hasAdjacentRepeat) {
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

function thinkAndRespond(vocabResult, memory = {}) {
  const rawInput = vocabResult.input || "";
  const tokens = vocabResult.tokens || [];

  if (isCodeRequest(rawInput, tokens)) {
    const luauRes = buildLuauResponse(rawInput);
    return {
      chosenSentence: luauRes.code,
      bestScore: luauRes.valid ? 100 : 50,
      confidence: luauRes.valid ? 0.96 : 0.65,
      associatedWords: ["luau", luauRes.sourceLabel],
      candidatesRanked: [
        {
          candidate: luauRes.code,
          score: luauRes.valid ? 100 : 50,
          confidence: luauRes.valid ? 0.96 : 0.65,
          signals: [luauRes.status]
        }
      ],
      selfCheck: `${luauRes.sourceLabel} | ${luauRes.status}`,
      dailyLinesCount: 0
    };
  }

  const effectiveMemory =
    memory && (memory.history || memory.anchors)
      ? memory
      : vocabResult.memory || {};

  const thought = buildThoughtState(rawInput, effectiveMemory);
  const { candidates, dailyLinesCount, semCtx } = speakCandidates(thought, 5);

  const ranked = candidates
    .map((c) => evaluateDraft(c, thought))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0] || {
    candidate: rawInput,
    score: 0,
    confidence: 0.2,
    signals: ["dự phòng"]
  };

  const topAssoc = semCtx.associatedWords.slice(0, 3).join(", ") || "chưa rõ";
  const selfCheck = `Tự tin:${Math.round(best.confidence * 100)}% | Điểm:${best.score} | Liên tưởng:[${topAssoc}] | ${best.signals.slice(0, 2).join(", ")}`;

  return {
    chosenSentence: best.candidate,
    bestScore: best.score,
    confidence: best.confidence,
    associatedWords: semCtx.associatedWords,
    candidatesRanked: ranked,
    selfCheck,
    dailyLinesCount
  };
}

module.exports = { thinkAndRespond };
