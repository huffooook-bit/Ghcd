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

function getLanguageModel(lines) {
  if (cachedModel) return cachedModel;

  const transitions = new Map();
  const sentenceStarts = [];
  const wordFreq = new Map();

  for (const line of lines) {
    const words = line.split(/\s+/).filter(Boolean);
    if (!words.length) continue;

    sentenceStarts.push(words[0]);

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const lower = w.toLowerCase();
      wordFreq.set(lower, (wordFreq.get(lower) || 0) + 1);

      if (i < words.length - 1) {
        const nextWord = words[i + 1];
        if (!transitions.has(lower)) {
          transitions.set(lower, []);
        }
        transitions.get(lower).push(nextWord);
      }
    }
  }

  cachedModel = { transitions, sentenceStarts, wordFreq };
  return cachedModel;
}

function pickOne(arr) {
  if (!arr || !arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateText(rawInput, tokens, lines) {
  if (!lines.length) {
    return String(rawInput || "").trim();
  }

  const { transitions, sentenceStarts } = getLanguageModel(lines);
  const inputWords = String(rawInput || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const seeds = [
    ...(tokens || []).map((t) => t.word),
    ...inputWords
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

  if (!currentWord) {
    return pickOne(lines) || "";
  }

  const output = [currentWord];
  const minLen = 4;
  const maxLen = 14;

  for (let i = 1; i < maxLen; i++) {
    const candidates = transitions.get(output[output.length - 1].toLowerCase());
    if (!candidates || !candidates.length) {
      if (output.length >= minLen) break;
      const jump = pickOne(sentenceStarts);
      if (!jump) break;
      output.push(jump);
      continue;
    }

    const next = pickOne(candidates);
    if (!next) break;

    const prev = output[output.length - 1].toLowerCase();
    if (prev === next.toLowerCase() && output.length >= minLen) {
      break;
    }

    output.push(next);
  }

  return output.join(" ").trim();
}

function getGroupValues(tokens, group) {
  return tokens
    .filter((t) => t.group === group)
    .map((t) => t.word);
}

function processLanguageRules(vocabResult) {
  const rawInput = vocabResult.input || "";
  const tokens = vocabResult.tokens || [];
  const amounts = vocabResult.amounts || [];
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

  const generatedSentence = generateText(rawInput, tokens, dailyLines);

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
    dailyLinesCount: dailyLines.length
  };
}

module.exports = { processLanguageRules };
