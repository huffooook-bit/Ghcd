function formatOutput(vocabResult, ruleResult) {
  const vocabList =
    vocabResult.tokens && vocabResult.tokens.length > 0
      ? vocabResult.tokens.map((t) => `${t.word} (${t.group})`).join(", ")
      : "NONE";

  const amountList =
    vocabResult.amounts && vocabResult.amounts.length > 0
      ? vocabResult.amounts.join(", ")
      : "NONE";

  return {
    vocab: vocabList,
    amounts: amountList,
    structure: ruleResult.structure,
    generatedSentence: ruleResult.generatedSentence,
    dailySample: ruleResult.matchedDailySample,
    dailyCorpusLines: ruleResult.dailyLinesCount
  };
}

module.exports = { formatOutput };
