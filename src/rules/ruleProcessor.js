const fs = require("fs");
const path = require("path");
const ruleConfig = require("./ruleConfig.json");

const DAILY_STORY_PATH = path.resolve(__dirname, "../../ChuyenHangNgayCuaHung.txt");

let cachedMtime = 0;
let cachedLines = [];
let cachedModel = null;

function loadDailyLines() {
  try {
    if (!fs.existsSync(DAILY_STORY_PATH)) return [];
    const stat = fs.statSync(DAILY_STORY_PATH);
    if (stat.mtimeMs !== cachedMtime) {
      const content = fs.readFileSync(DAILY_STORY_PATH, "utf8");
      cachedLines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      cachedMtime = stat.mtimeMs;
      cachedModel = null;
    }
    return cachedLines;
  } catch {
    return [];
  }
}

function tokenizeWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function getLanguageModel(lines) {
  if (cachedModel) return cachedModel;

  const transitions = new Map();
  const sentenceStarts = [];

  for (const line of lines) {
    const words = tokenizeWords(line);
    if (!words.length) continue;

    sentenceStarts.push(words[0]);

    for (let i = 0; i < words.length - 1; i++) {
      const lower = words[i].toLowerCase();
      const nextWord = words[i + 1];
      if (!transitions.has(lower)) {
        transitions.set(lower, []);
      }
      transitions.get(lower).push(nextWord);
    }
  }

  cachedModel = { transitions, sentenceStarts };
  return cachedModel;
}

function pickOne(arr) {
  if (!arr || !arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function extractNumbers(text) {
  return String(text || "").match(/\d+(?:[.,]\d+)?/g) || [];
}

function generateText(rawInput, tokens, lines, memory = {}) {
  if (!lines.length) {
    return String(rawInput || "").trim();
  }

  const { transitions, sentenceStarts } = getLanguageModel(lines);
  const recent5 = (Array.isArray(memory.history) ? memory.history : []).slice(-5);
  const anchors = Array.isArray(memory.anchors) ? memory.anchors : [];

  const anchorWords = anchors.flatMap((item) =>
    tokenizeWords(typeof item === "string" ? item : item && item.text)
  );
  const historyWords = recent5.flatMap((item) =>
    tokenizeWords(typeof item === "string" ? item : item && item.text)
  );
  const inputWords = tokenizeWords(rawInput);

  const seeds = [
    ...(tokens || []).map((t) => t.word),
    ...inputWords,
    ...historyWords.slice(-12),
    ...anchorWords
  ].filter(Boolean);

  let currentWord = "";
  for (const s of seeds) {
    if (transitions.has(s.toLowerCase())) {
      currentWord = s;
      break;
    }
  }

  if (!currentWord) {
    currentWord = pickOne(sentenceStarts) || inputWords[0] || "";
  }

  const output = [currentWord];
  const minLen = 4;
  const maxLen = 14;

  const contextSet = new Set(
    [...anchorWords, ...historyWords, ...inputWords]
      .map((w) => w.toLowerCase())
      .filter((w) => w.length >= 2)
  );

  for (let i = 1; i < maxLen; i++) {
    const candidates = transitions.get(output[output.length - 1].toLowerCase());
    if (!candidates || !candidates.length) {
      if (output.length >= minLen) break;
      const jump = pickOne(sentenceStarts);
      if (!jump) break;
      output.push(jump);
      continue;
    }

    const contextMatches = candidates.filter((c) => contextSet.has(c.toLowerCase()));
    const next =
      contextMatches.length > 0 && Math.random() < 0.65
        ? pickOne(contextMatches)
        : pickOne(candidates);

    if (!next) break;

    const prev = output[output.length - 1].toLowerCase();
    if (prev === next.toLowerCase() && output.length >= minLen) {
      break;
    }

    output.push(next);
  }

  return output.join(" ").trim();
}

function runSelfCheck(generatedSentence, rawInput, memory = {}) {
  const notes = [];
  const recent5 = (Array.isArray(memory.history) ? memory.history : []).slice(-5);
  const anchors = Array.isArray(memory.anchors) ? memory.anchors : [];

  const prevBotTexts = recent5
    .filter((m) => m && m.role === "bot" && m.text)
    .map((m) => String(m.text).trim().toLowerCase());

  if (prevBotTexts.includes(String(generatedSentence || "").trim().toLowerCase())) {
    notes.push("trùng y hệt câu vừa nói ở 5 lượt trước");
  }

  const firstAnchorText = anchors.length
    ? String(typeof anchors[0] === "string" ? anchors[0] : anchors[0].text || "")
    : "";

  const anchorNums = extractNumbers(firstAnchorText);
  const inputNums = extractNumbers(rawInput);
  const genNums = extractNumbers(generatedSentence);
  const expectedNums = inputNums.length ? inputNums : anchorNums;

  if (expectedNums.length > 0 && genNums.length > 0) {
    const mismatch = expectedNums.some((n) => !genNums.includes(n));
    if (mismatch) {
      notes.push(`lệch số so với ngữ cảnh (${expectedNums.join(",")} vs ${genNums.join(",")})`);
    }
  }

  if (firstAnchorText) {
    const anchorKeywords = tokenizeWords(firstAnchorText)
      .map((w) => w.toLowerCase())
      .filter((w) => w.length >= 3);
    const genLower = String(generatedSentence || "").toLowerCase();
    const hasAnchorLink = anchorKeywords.some((k) => genLower.includes(k));
    if (!hasAnchorLink && recent5.length >= 3) {
      notes.push("đang xa chủ đề câu mở đầu");
    }
  }

  return notes.length ? notes.join("; ") : "khớp mạch 5 câu & câu mở đầu";
}

function getGroupValues(tokens, group) {
  return tokens
    .filter((t) => t.group === group)
    .map((t) => t.word);
}

function processLanguageRules(vocabResult, memory = {}) {
  const rawInput = vocabResult.input || "";
  const tokens = vocabResult.tokens || [];
  const amounts = vocabResult.amounts || [];
  const effectiveMemory =
    memory && (memory.history || memory.anchors)
      ? memory
      : vocabResult.memory || {};

  const dailyLines = loadDailyLines();

  const targetList = getGroupValues(tokens, "TARGET");
  const actionList = getGroupValues(tokens, "ACTION");

  const targetStr = targetList.join(", ");
  const actionStr = actionList.join(", ");
  const amountStr = amounts.join(", ");

  const contextParts = [];
  for (const grp of ruleConfig.groupsOrder) {
    if (grp === "TARGET" || grp === "ACTION") continue;
    const vals = getGroupValues(tokens, grp);
    if (vals.length > 0) {
      contextParts.push(`${grp}:${vals.join(",")}`);
    }
  }
  const contextStr = contextParts.join(";");

  const structureSegments = [];
  if (targetStr) structureSegments.push(`TARGET:${targetStr}`);
  if (actionStr) structureSegments.push(`ACTION:${actionStr}`);
  if (contextStr) structureSegments.push(`CONTEXT:${contextStr}`);
  if (amountStr) structureSegments.push(`AMOUNT:${amountStr}`);

  const structure =
    structureSegments.length > 0
      ? `STRUCT[${structureSegments.join(" | ")}]`
      : `STRUCT[INPUT:${rawInput}]`;

  const generatedSentence = generateText(rawInput, tokens, dailyLines, effectiveMemory);
  const selfCheck = runSelfCheck(generatedSentence, rawInput, effectiveMemory);

  return {
    mapped: {
      target: targetStr,
      action: actionStr,
      context: contextStr,
      amount: amountStr
    },
    structure,
    generatedSentence,
    matchedDailySample: generatedSentence,
    selfCheck,
    dailyLinesCount: dailyLines.length
  };
}

module.exports = { processLanguageRules };
