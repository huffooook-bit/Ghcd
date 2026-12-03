const fs = require("fs");
const path = require("path");

const DAILY_STORY_PATH = path.resolve(__dirname, "../../ChuyenHangNgayCuaHung.txt");
const SAMPLE_LINES_PATH = path.resolve(__dirname, "./TuVungMau.txt");

// Câu mẫu dự phòng xưng "mình", gọi "bạn" nếu chưa có file TuVungMau.txt trên đĩa
const BUILTIN_SAMPLE_LINES = [
  "chào bạn, hôm nay bạn thế nào",
  "xin chào, mình có thể giúp gì cho bạn",
  "chào bạn, bạn muốn trò chuyện hay cần mình viết code",
  "mình nghe đây, bạn cứ nói đi",
  "bạn khỏe không, mình vẫn ổn nè",
  "mình hiểu cảm giác đó, bạn kể thêm cho mình nghe được không",
  "có những ngày mệt mỏi như vậy, bạn nghỉ một chút nhé",
  "đừng áp lực quá, đi từng bước một là được",
  "nghe bạn vui mình cũng vui lây, kể mình nghe đi",
  "chúc mừng bạn nhé, nghe tuyệt quá",
  "mình có thể giúp bạn viết code, trò chuyện hoặc gợi ý ý tưởng",
  "bạn muốn thêm tính năng gì cho đoạn code này",
  "nếu chạy không đúng ý, bạn mô tả hiện tượng cho mình nhé",
  "mình là một chatbot nhỏ, biết trò chuyện và viết code Luau",
  "mình chưa hiểu ý bạn, bạn nói lại bằng cách khác được không",
  "tạm biệt bạn, hẹn gặp lại nhé"
];

let cachedSignature = "";
let cachedStore = null;

function tokenizeWords(text) {
  return String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeToken(word) {
  return String(word || "")
    .replace(/^[.,!?;:()"'`]+|[.,!?;:()"'`]+$/g, "")
    .toLowerCase()
    .trim();
}

function parseSampleFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, "utf8");
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
  } catch {
    return [];
  }
}

function parseStoryFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, "utf8");
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
  } catch {
    return [];
  }
}

function getFileMtime(filePath) {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).mtimeMs : 0;
  } catch {
    return 0;
  }
}

// Trích xuất đặc trưng unigram + bigram để biểu diễn ngữ cảnh tự nhiên hơn từ đơn thuần
function extractFeatures(text) {
  const words = tokenizeWords(text)
    .map(normalizeToken)
    .filter(Boolean);

  const features = [];
  for (let i = 0; i < words.length; i++) {
    features.push(words[i]);
    if (i < words.length - 1) {
      features.push(`${words[i]}_${words[i + 1]}`);
    }
  }
  return { words, features };
}

function buildSemanticStore(lines) {
  const docs = lines.map((text, idx) => {
    const { words, features } = extractFeatures(text);
    const tf = new Map();
    for (const f of features) {
      tf.set(f, (tf.get(f) || 0) + 1);
    }
    return { idx, text, words, features, tf };
  });

  // Tính IDF cho từng đặc trưng để từ/cụm đặc trưng có trọng số cao hơn từ phổ biến
  const df = new Map();
  for (const doc of docs) {
    const uniqueFeatures = new Set(doc.features);
    for (const f of uniqueFeatures) {
      df.set(f, (df.get(f) || 0) + 1);
    }
  }

  const totalDocs = Math.max(docs.length, 1);
  const idf = new Map();
  for (const [f, count] of df.entries()) {
    idf.set(f, Math.log((totalDocs + 1) / (count + 1)) + 1);
  }

  // Tiền tính vector chuẩn hóa L2 cho từng dòng dữ liệu
  for (const doc of docs) {
    const vec = new Map();
    let normSq = 0;
    for (const [f, count] of doc.tf.entries()) {
      const w = (1 + Math.log(count)) * (idf.get(f) || 1);
      vec.set(f, w);
      normSq += w * w;
    }
    doc.vec = vec;
    doc.norm = Math.sqrt(normSq) || 1;
  }

  // Mạng liên kết ngữ nghĩa (associative graph) dựa trên đồng xuất hiện có trọng số
  const graph = new Map();
  for (const doc of docs) {
    const uniqueWords = Array.from(new Set(doc.words.filter((w) => w.length >= 2)));
    for (let i = 0; i < uniqueWords.length; i++) {
      const a = uniqueWords[i];
      if (!graph.has(a)) graph.set(a, new Map());
      const mapA = graph.get(a);
      for (let j = 0; j < uniqueWords.length; j++) {
        if (i === j) continue;
        const b = uniqueWords[j];
        const weight = idf.get(b) || 1;
        mapA.set(b, (mapA.get(b) || 0) + weight);
      }
    }
  }

  return { lines, docs, idf, graph };
}

function loadRawLines() {
  const storyMtime = getFileMtime(DAILY_STORY_PATH);
  const sampleMtime = getFileMtime(SAMPLE_LINES_PATH);
  const sig = `${storyMtime}:${sampleMtime}`;

  if (sig !== cachedSignature || !cachedStore) {
    const sampleLines = parseSampleFile(SAMPLE_LINES_PATH);
    const effectiveSamples = sampleLines.length ? sampleLines : BUILTIN_SAMPLE_LINES;
    const storyLines = parseStoryFile(DAILY_STORY_PATH);

    // Gộp câu mẫu lịch sự (mình - bạn) + truyện hằng ngày, khử trùng lặp giữ thứ tự
    const mergedLines = Array.from(new Set([...effectiveSamples, ...storyLines]));
    cachedSignature = sig;
    cachedStore = buildSemanticStore(mergedLines);
  }

  return cachedStore.lines;
}

function getSemanticStore() {
  loadRawLines();
  return cachedStore || { lines: [], docs: [], idf: new Map(), graph: new Map() };
}

// Chiếu văn bản bất kỳ thành vector TF-IDF chuẩn hóa L2
function embedText(text, store = getSemanticStore()) {
  const { words, features } = extractFeatures(text);
  const tf = new Map();
  for (const f of features) {
    tf.set(f, (tf.get(f) || 0) + 1);
  }

  const vec = new Map();
  let normSq = 0;
  for (const [f, count] of tf.entries()) {
    const w = (1 + Math.log(count)) * (store.idf.get(f) || 1);
    vec.set(f, w);
    normSq += w * w;
  }

  return {
    words,
    vec,
    norm: Math.sqrt(normSq) || 1
  };
}

// Độ tương đồng cosine giữa hai vector ngữ nghĩa (0 -> 1)
function cosineSimilarity(embA, embB) {
  if (!embA || !embB || !embA.vec.size || !embB.vec.size) return 0;

  const [smaller, larger] =
    embA.vec.size <= embB.vec.size ? [embA.vec, embB.vec] : [embB.vec, embA.vec];

  let dot = 0;
  for (const [feat, wA] of smaller.entries()) {
    const wB = larger.get(feat);
    if (wB !== undefined) {
      dot += wA * wB;
    }
  }

  return dot / (embA.norm * embB.norm);
}

// Lan truyền kích hoạt 2 bước qua mạng ngữ nghĩa để tìm các từ liên quan
function spreadActivation(seedWords = [], maxNeighbors = 10, store = getSemanticStore()) {
  const seeds = Array.from(new Set(seedWords.map(normalizeToken).filter((w) => w.length >= 2)));
  const activation = new Map();

  for (const s of seeds) {
    activation.set(s, (activation.get(s) || 0) + 1.0);
    const hop1 = store.graph.get(s);
    if (!hop1) continue;

    let total1 = 0;
    for (const val of hop1.values()) total1 += val;
    if (total1 <= 0) continue;

    for (const [nb1, w1] of hop1.entries()) {
      const p1 = (w1 / total1) * 0.65;
      activation.set(nb1, (activation.get(nb1) || 0) + p1);

      const hop2 = store.graph.get(nb1);
      if (!hop2) continue;
      let total2 = 0;
      for (const val of hop2.values()) total2 += val;
      if (total2 <= 0) continue;

      for (const [nb2, w2] of hop2.entries()) {
        if (seeds.includes(nb2)) continue;
        const p2 = p1 * (w2 / total2) * 0.35;
        activation.set(nb2, (activation.get(nb2) || 0) + p2);
      }
    }
  }

  for (const s of seeds) {
    activation.delete(s);
  }

  return Array.from(activation.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxNeighbors)
    .map(([word]) => word);
}

// Truy xuất các đoạn/mảnh dữ liệu có độ tương đồng ngữ nghĩa cao nhất với trạng thái nghĩ
function retrieveSemanticContext(thought, topK = 8) {
  const store = getSemanticStore();
  const currentEmb = embedText(thought.rawInput || "", store);
  const contextEmb = embedText(thought.contextSummary || thought.rawInput || "", store);

  const associatedWords = spreadActivation(currentEmb.words, 10, store);
  const expandedEmb = embedText(
    [thought.rawInput, ...associatedWords].filter(Boolean).join(" "),
    store
  );

  const rankedDocs = store.docs
    .map((doc) => {
      const simCurrent = cosineSimilarity(currentEmb, doc);
      const simContext = cosineSimilarity(contextEmb, doc);
      const simExpanded = cosineSimilarity(expandedEmb, doc);
      const score = simCurrent * 0.5 + simContext * 0.25 + simExpanded * 0.25;
      return {
        text: doc.text,
        score,
        simCurrent,
        simContext
      };
    })
    .filter((item) => item.score > 0.02)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  // Ưu tiên đặt các mảnh ngữ nghĩa gần nhất lên đầu để Cái mồm sinh câu bám sát ngữ cảnh
  const prioritizedLines = Array.from(
    new Set([
      ...rankedDocs.map((d) => d.text),
      ...store.lines
    ])
  );

  return {
    currentEmb,
    contextEmb,
    expandedEmb,
    associatedWords,
    rankedDocs,
    sourceLines: prioritizedLines,
    dailyLinesCount: store.lines.length
  };
}

module.exports = {
  loadRawLines,
  embedText,
  cosineSimilarity,
  spreadActivation,
  retrieveSemanticContext
};
