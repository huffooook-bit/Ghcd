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

function getGroupValues(tokens, group) {
  return tokens
    .filter((t) => t.group === group)
    .map((t) => t.word);
}

function extractFallbackWords(rawInput) {
  const cleaned = String(rawInput || "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();
  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter(Boolean);
}

function findMatchingDailyLine(tokens, fallbackWords, dailyLines) {
  if (!dailyLines.length) return "";

  const probeWords = new Set([
    ...(tokens || []).map((t) => t.word.toLowerCase()),
    ...(fallbackWords || []).map((w) => w.toLowerCase())
  ]);

  if (!probeWords.size) return "";

  let bestLine = "";
  let bestScore = 0;

  for (const line of dailyLines) {
    const lineLower = line.toLowerCase();
    let score = 0;
    for (const w of probeWords) {
      if (w.length >= 2 && lineLower.includes(w)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestLine = line;
    }
  }

  return bestScore > 0 ? bestLine : "";
}

function composeForcedSentence(rawInput, tokens, amounts, dailyLines) {
  const lower = String(rawInput || "").trim().toLowerCase();
  const greetings = getGroupValues(tokens, "GREETING");
  const targets = getGroupValues(tokens, "TARGET");
  const actions = getGroupValues(tokens, "ACTION");
  const emotions = getGroupValues(tokens, "EMOTION");
  const thanks = getGroupValues(tokens, "THANKS");
  const apologies = getGroupValues(tokens, "APOLOGY");
  const farewells = getGroupValues(tokens, "FAREWELL");
  const yesNo = getGroupValues(tokens, "YES_NO");
  const tones = getGroupValues(tokens, "TONE");
  const chats = getGroupValues(tokens, "CHAT");

  // Tiếng gọi ngắn kiểu "ê", "alo", "hú"
  if (
    greetings.length > 0 &&
    actions.length === 0 &&
    emotions.length === 0 &&
    chats.length === 0 &&
    ["ê", "hú", "alo", "yo", "sup", "wassup"].includes(greetings[0].toLowerCase()) &&
    lower.split(/\s+/).length <= 2
  ) {
    return "? Kêu gì 😭";
  }

  const orderedParts = [
    ...greetings,
    ...thanks,
    ...apologies,
    ...farewells,
    ...targets,
    ...actions,
    ...emotions,
    ...yesNo,
    ...chats,
    ...(amounts || []),
    ...tones
  ];

  // Khử trùng giữ thứ tự xuất hiện
  const uniqueParts = [];
  const seen = new Set();
  for (const p of orderedParts) {
    const key = String(p).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueParts.push(p);
  }

  const fallbackWords = extractFallbackWords(rawInput);
  const dailyMatch = findMatchingDailyLine(tokens, fallbackWords, dailyLines);

  // Nếu có đủ từ đã nhận diện -> ghép từ theo vai trò ngữ pháp/ngữ cảnh
  if (uniqueParts.length >= 2) {
    return uniqueParts.join(" ").trim();
  }

  // Nếu chỉ bắt được 1 từ hoặc chưa bắt được từ nào -> ghép từ vựng/từ gốc với mẫu câu gần nhất trong nhật ký
  if (dailyMatch) {
    const sampleWords = extractFallbackWords(dailyMatch).slice(0, 4);
    const combined = [];
    for (const item of [...uniqueParts, ...sampleWords]) {
      const k = String(item).toLowerCase();
      if (!seen.has(k) || uniqueParts.includes(item)) {
        if (!combined.some((c) => c.toLowerCase() === k)) {
          combined.push(item);
        }
      }
    }
    if (combined.length >= 2) {
      return combined.join(" ").trim();
    }
    return dailyMatch;
  }

  // Luôn đảm bảo có ghép từ từ câu nhập nếu có từ >= 2 chữ
  if (uniqueParts.length === 1) {
    const extra = fallbackWords.filter(
      (w) => w.toLowerCase() !== uniqueParts[0].toLowerCase()
    );
    const merged = [uniqueParts[0], ...extra].filter(Boolean);
    if (merged.length > 0) return merged.join(" ").trim();
  }

  if (fallbackWords.length > 0) {
    return fallbackWords.join(" ").trim();
  }

  return String(rawInput || "").trim();
}

function processLanguageRules(vocabResult) {
  const rawInput = vocabResult.input || "";
  const tokens = vocabResult.tokens || [];
  const amounts = vocabResult.amounts || [];
  const dailyLines = loadDailyLines();

  const targetList = getGroupValues(tokens, "TARGET");
  const actionList = getGroupValues(tokens, "ACTION");

  // Chỉ giữ lại các trường có dữ liệu thật, tránh nhét "NONE" vào chuỗi ghép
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

  const fallbackWords = extractFallbackWords(rawInput);
  const generatedSentence = composeForcedSentence(rawInput, tokens, amounts, dailyLines);
  const matchedDailySample = findMatchingDailyLine(tokens, fallbackWords, dailyLines);

  return {
    mapped: {
      target: targetStr,
      action: actionStr,
      context: contextStr,
      amount: amountStr
    },
    structure,
    generatedSentence,
    matchedDailySample,
    dailyLinesCount: dailyLines.length
  };
}

module.exports = { processLanguageRules };
