const fs = require("fs");
const path = require("path");
const ruleConfig = require("./ruleConfig.json");

const DAILY_STORY_PATH = path.resolve(__dirname, "../../ChuyenHangNgayCuaHung.txt");

function loadDailyLines() {
  try {
    if (!fs.existsSync(DAILY_STORY_PATH)) return [];
    const content = fs.readFileSync(DAILY_STORY_PATH, "utf8");
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function collectGroup(tokens, group) {
  const values = tokens.filter((t) => t.group === group).map((t) => t.word);
  return values.length > 0 ? values.join(", ") : "";
}

function findMatchingDailyLine(tokens, dailyLines) {
  if (!dailyLines.length || !tokens.length) return "";
  const inputWords = new Set(tokens.map((t) => t.word.toLowerCase()));

  let bestLine = "";
  let bestScore = 0;

  for (const line of dailyLines) {
    const lineLower = line.toLowerCase();
    let score = 0;
    for (const w of inputWords) {
      if (lineLower.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestLine = line;
    }
  }

  return bestScore > 0 ? bestLine : "";
}

function buildNaturalSentence(mapped, dailyLines) {
  const parts = [];

  if (mapped.greeting) parts.push(mapped.greeting);
  if (mapped.target) parts.push(mapped.target);
  if (mapped.time) parts.push(mapped.time);

  if (mapped.thanks) parts.push(mapped.thanks);
  if (mapped.apology) parts.push(mapped.apology);
  if (mapped.farewell) parts.push(mapped.farewell);

  if (mapped.action) {
    parts.push(mapped.action);
  }

  if (mapped.emotion) parts.push(mapped.emotion);
  if (mapped.personality) parts.push(mapped.personality);
  if (mapped.yesNo) parts.push(mapped.yesNo);
  if (mapped.chat) parts.push(mapped.chat);

  if (mapped.amount) {
    parts.push(mapped.amount);
  }

  if (mapped.tone) {
    parts.push(mapped.tone);
  }

  // Nếu có câu mẫu tương đồng trong ChuyenHangNgayCuaHung.txt, nối thêm làm tham chiếu tự nhiên
  const matchedDaily = findMatchingDailyLine(mapped._rawTokens || [], dailyLines);
  const baseSentence = parts.length > 0 ? parts.join(" ") : mapped._rawInput;

  return {
    generatedSentence: baseSentence.trim(),
    matchedDailySample: matchedDaily || "NONE",
    dailyLinesCount: dailyLines.length
  };
}

function processLanguageRules(vocabResult) {
  const tokens = vocabResult.tokens || [];
  const dailyLines = loadDailyLines();

  const greeting = collectGroup(tokens, "GREETING");
  const time = collectGroup(tokens, "TIME_GREET");
  const target = collectGroup(tokens, "TARGET");
  const action = collectGroup(tokens, "ACTION");
  const emotion = collectGroup(tokens, "EMOTION");
  const personality = collectGroup(tokens, "PERSONALITY");
  const thanks = collectGroup(tokens, "THANKS");
  const apology = collectGroup(tokens, "APOLOGY");
  const farewell = collectGroup(tokens, "FAREWELL");
  const yesNo = collectGroup(tokens, "YES_NO");
  const tone = collectGroup(tokens, "TONE");
  const chat = collectGroup(tokens, "CHAT");

  const amount =
    vocabResult.amounts && vocabResult.amounts.length > 0
      ? vocabResult.amounts.join(", ")
      : "";

  const contextParts = [];
  for (const grp of ruleConfig.groupsOrder) {
    if (grp === "TARGET" || grp === "ACTION") continue;
    const val = collectGroup(tokens, grp);
    if (val) {
      contextParts.push(`${grp}:${val}`);
    }
  }

  const mapped = {
    target: target || "NONE",
    action: action || "NONE",
    context: contextParts.length > 0 ? contextParts.join(";") : "NONE",
    amount: amount || "NONE",
    greeting,
    time,
    emotion,
    personality,
    thanks,
    apology,
    farewell,
    yesNo,
    tone,
    chat,
    _rawTokens: tokens,
    _rawInput: vocabResult.input || ""
  };

  const structure = ruleConfig.pattern
    .replace("{target}", mapped.target)
    .replace("{action}", mapped.action)
    .replace("{context}", mapped.context)
    .replace("{amount}", mapped.amount);

  const natural = buildNaturalSentence(mapped, dailyLines);

  const cleanMapped = {
    target: mapped.target,
    action: mapped.action,
    context: mapped.context,
    amount: mapped.amount
  };

  return {
    mapped: cleanMapped,
    structure,
    generatedSentence: natural.generatedSentence,
    matchedDailySample: natural.matchedDailySample,
    dailyLinesCount: natural.dailyLinesCount
  };
}

module.exports = { processLanguageRules };
