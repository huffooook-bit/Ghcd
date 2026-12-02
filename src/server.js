const express = require("express");
const vocabData = require("./vocab/vocabData.json");
const { recognizeVocab } = require("./vocab/vocabRecognizer");
const { processLanguageRules } = require("./rules/ruleProcessor");
const { formatOutput } = require("./formatter/outputFormatter");

const app = express();
app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.get("/vocab", (req, res) => {
  res.json({ totalWords: vocabData.words.length });
});

app.post("/chat", (req, res) => {
  const { message } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Thiếu 'message'." });
  }

  const vocabResult = recognizeVocab(message);
  const ruleResult = processLanguageRules(vocabResult);
  const result = formatOutput(vocabResult, ruleResult);

  return res.json(result);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Vocab language server listening on port ${PORT}`);
});
