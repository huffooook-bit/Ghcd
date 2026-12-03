const ruleConfig = require("./ruleConfig.json");
const { thinkAndRespond } = require("../brain/brain");

function getGroupValues(tokens, group) {
  return tokens
    .filter((t) => t.group === group)
    .map((t) => t.word);
}

function processLanguageRules(vocabResult, memory = {}) {
  const rawInput = vocabResult.input || "";
  const tokens = vocabResult.tokens || [];
  const amounts = vocabResult.amounts || [];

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

  const brainResult = thinkAndRespond(vocabResult, memory);

  return {
    mapped: {
      target: targetStr,
      action: actionStr,
      context: contextStr,
      amount: amountStr
    },
    structure,
    confidence: brainResult.confidence,
    associatedWords: brainResult.associatedWords,
    generatedSentence: brainResult.chosenSentence,
    matchedDailySample: brainResult.chosenSentence,
    candidatesDebug: brainResult.candidatesRanked,
    selfCheck: brainResult.selfCheck,
    dailyLinesCount: brainResult.dailyLinesCount
  };
}

module.exports = { processLanguageRules };
