const { retrieveSemanticContext } = require("./DataKnowledge");

const modelCache = new WeakMap();

function tokenizeWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function buildMarkovModel(lines) {
  if (modelCache.has(lines)) {
    return modelCache.get(lines);
  }

  const trigramMap = new Map();
  const bigramMap = new Map();
  const unigramMap = new Map();
  const trigramStarts = [];
  const bigramStarts = [];
  const sentenceStarts = [];

  for (const line of lines) {
    const words = tokenizeWords(line);
    if (!words.length) continue;

    sentenceStarts.push(words[0]);
    if (words.length >= 2) bigramStarts.push([words[0], words[1]]);
    if (words.length >= 3) trigramStarts.push([words[0], words[1], words[2]]);

    for (let i = 0; i < words.length; i++) {
      const curr = words[i].toLowerCase();

      if (i < words.length - 1) {
        if (!unigramMap.has(curr)) unigramMap.set(curr, []);
        unigramMap.get(curr).push(words[i + 1]);
      }

      if (i < words.length - 2) {
        const biKey = `${words[i].toLowerCase()} ${words[i + 1].toLowerCase()}`;
        if (!bigramMap.has(biKey)) bigramMap.set(biKey, []);
        bigramMap.get(biKey).push(words[i + 2]);
      }

      if (i < words.length - 3) {
        const triKey = `${words[i].toLowerCase()} ${words[i + 1].toLowerCase()} ${words[i + 2].toLowerCase()}`;
        if (!trigramMap.has(triKey)) trigramMap.set(triKey, []);
        trigramMap.get(triKey).push(words[i + 3]);
      }
    }
  }

  const model = {
    trigramMap,
    bigramMap,
    unigramMap,
    trigramStarts,
    bigramStarts,
    sentenceStarts
  };
  modelCache.set(lines, model);
  return model;
}

function pickOne(arr) {
  if (!arr || !arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildSeedPool(thought, semCtx) {
  const rawTokens = tokenizeWords(thought.rawInput)
    .map((w) => w.replace(/^[.,!?;:()"'`]+|[.,!?;:()"'`]+$/g, "").toLowerCase())
    .filter(Boolean);

  return Array.from(
    new Set([
      ...rawTokens,
      ...(semCtx.associatedWords || []),
      ...tokenizeWords(thought.contextSummary).map((w) => w.toLowerCase())
    ])
  ).filter(Boolean);
}

function pickStartTuple(seeds, model, attemptIndex) {
  const {
    trigramMap,
    bigramMap,
    unigramMap,
    trigramStarts,
    bigramStarts,
    sentenceStarts
  } = model;

  const rotated = seeds.length
    ? [...seeds.slice(attemptIndex % seeds.length), ...seeds.slice(0, attemptIndex % seeds.length)]
    : [];

  for (let i = 0; i < rotated.length - 2; i++) {
    const key = `${rotated[i]} ${rotated[i + 1]} ${rotated[i + 2]}`;
    if (trigramMap.has(key)) return [rotated[i], rotated[i + 1], rotated[i + 2]];
  }

  for (let i = 0; i < rotated.length - 1; i++) {
    const key = `${rotated[i]} ${rotated[i + 1]}`;
    const list = bigramMap.get(key);
    if (list && list.length) {
      const w3 = pickOne(list);
      return w3 ? [rotated[i], rotated[i + 1], w3] : [rotated[i], rotated[i + 1]];
    }
  }

  for (const s of rotated) {
    const list = unigramMap.get(s);
    if (list && list.length) {
      const w2 = pickOne(list);
      if (!w2) return [s];
      const biList = bigramMap.get(`${s} ${w2.toLowerCase()}`);
      const w3 = biList && biList.length ? pickOne(biList) : null;
      return w3 ? [s, w2, w3] : [s, w2];
    }
  }

  return (
    pickOne(trigramStarts) ||
    pickOne(bigramStarts) ||
    (pickOne(sentenceStarts) ? [pickOne(sentenceStarts)] : [])
  );
}

function generateDraft(thought, semCtx, model, attemptIndex) {
  const { trigramMap, bigramMap, unigramMap, trigramStarts } = model;
  const seeds = buildSeedPool(thought, semCtx);
  const output = pickStartTuple(seeds, model, attemptIndex);

  if (!output.length) return thought.rawInput;

  const minLen = thought.targetMinLen || 5;
  const maxLen = thought.targetMaxLen || 14;
  const semanticSet = new Set([
    ...seeds.map((s) => s.toLowerCase())
  ]);

  for (let i = output.length; i < maxLen; i++) {
    let nextList = null;

    if (output.length >= 3) {
      const n = output.length;
      const triKey = `${output[n - 3].toLowerCase()} ${output[n - 2].toLowerCase()} ${output[n - 1].toLowerCase()}`;
      nextList = trigramMap.get(triKey) || null;
    }

    if ((!nextList || !nextList.length) && output.length >= 2) {
      const n = output.length;
      const biKey = `${output[n - 2].toLowerCase()} ${output[n - 1].toLowerCase()}`;
      nextList = bigramMap.get(biKey) || null;
    }

    if (!nextList || !nextList.length) {
      const uniKey = output[output.length - 1].toLowerCase();
      nextList = unigramMap.get(uniKey) || null;
    }

    if (!nextList || !nextList.length) {
      if (output.length >= minLen) break;
      const jump = pickOne(trigramStarts);
      if (!jump) break;
      output.push(...jump);
      continue;
    }

    const semanticallyAligned = nextList.filter((w) => semanticSet.has(w.toLowerCase()));
    const chosen =
      semanticallyAligned.length > 0 && Math.random() < 0.72
        ? pickOne(semanticallyAligned)
        : pickOne(nextList);

    if (!chosen) break;

    const prev = output[output.length - 1].toLowerCase();
    if (prev === chosen.toLowerCase() && output.length >= minLen) break;

    output.push(chosen);
  }

  return output.join(" ").trim();
}

// Sinh 5 câu ứng viên để Não đối chiếu ngữ nghĩa và chọn
function speakCandidates(thought, count = 5) {
  const semCtx = retrieveSemanticContext(thought, 8);
  const lines = semCtx.sourceLines;

  if (!lines.length) {
    return {
      candidates: [thought.rawInput].filter(Boolean),
      dailyLinesCount: semCtx.dailyLinesCount,
      semCtx
    };
  }

  const model = buildMarkovModel(lines);
  const candidates = [];
  const seen = new Set();

  for (let attempt = 0; attempt < count * 5 && candidates.length < count; attempt++) {
    const draft = generateDraft(thought, semCtx, model, attempt);
    const norm = draft.toLowerCase();
    if (draft && !seen.has(norm)) {
      seen.add(norm);
      candidates.push(draft);
    }
  }

  return {
    candidates,
    dailyLinesCount: semCtx.dailyLinesCount,
    semCtx
  };
}

module.exports = { speakCandidates };
