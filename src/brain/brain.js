const { speakCandidates } = require("./mouthGenerator");
const {
  retrieveSemanticContext,
  embedText,
  cosineSimilarity
} = require("./DataKnowledge");

function tokenizeWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function extractNumbers(text) {
  return String(text || "").match(/\d+(?:[.,]\d+)?/g) || [];
}

// Bước 1: Xây dựng trạng thái "nghĩ" từ câu hiện tại + 5 câu gần nhất + câu mở đầu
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

// Bước 2: Tự đánh giá từng câu nháp theo ngữ nghĩa cosine + mạch hội thoại + độ tự nhiên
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

  // Quy đổi điểm thô thành độ tự tin (0 -> 1)
  const confidence = Math.max(0.05, Math.min(0.99, (score + 10) / 55));

  return {
    candidate: candClean,
    score: Number(score.toFixed(1)),
    confidence: Number(confidence.toFixed(2)),
    signals
  };
}

// Bước 3: Nghĩ -> bảo Cái mồm nháp 5 câu -> tự đánh giá -> chốt câu tốt nhất
function thinkAndRespond(vocabResult, memory = {}) {
  const rawInput = vocabResult.input || "";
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
