const vocabData = require("./vocabData.json");

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractNumbers(text) {
  const matches = String(text || "").match(/\d+(?:[.,]\d+)?/g);
  return matches ? matches.map((n) => n.trim()) : [];
}

function recognizeVocab(inputText) {
  const raw = String(inputText || "").trim();
  const lower = raw.toLowerCase();

  const sortedEntries = [...vocabData.words].sort(
    (a, b) => b.word.length - a.word.length
  );

  const occupied = new Array(lower.length).fill(false);
  const foundItems = [];

  for (const entry of sortedEntries) {
    const word = String(entry.word || "").toLowerCase();
    if (!word) continue;

    const pattern = new RegExp(escapeRegExp(word), "g");
    let match;

    while ((match = pattern.exec(lower)) !== null) {
      const start = match.index;
      const end = start + word.length;

      const prevChar = start > 0 ? lower[start - 1] : " ";
      const nextChar = end < lower.length ? lower[end] : " ";
      const isAlphaNum = (ch) => /[\p{L}\p{N}_]/u.test(ch);

      if (isAlphaNum(word[0]) && isAlphaNum(prevChar)) continue;
      if (isAlphaNum(word[word.length - 1]) && isAlphaNum(nextChar)) continue;

      let isOverlap = false;
      for (let i = start; i < end; i++) {
        if (occupied[i]) {
          isOverlap = true;
          break;
        }
      }
      if (isOverlap) continue;

      for (let i = start; i < end; i++) {
        occupied[i] = true;
      }

      foundItems.push({
        index: start,
        word: entry.word,
        group: entry.group
      });
    }
  }

  foundItems.sort((a, b) => a.index - b.index);

  const tokens = foundItems.map(({ word, group }) => ({ word, group }));
  const amounts = extractNumbers(raw);

  return {
    input: raw,
    tokens,
    amounts
  };
}

module.exports = { recognizeVocab };
