// CppLang.js - nhận diện yêu cầu C++, tổng hợp code C++ theo ý định & trạng thái sửa

const L = "\\p{L}";
const wordRe = (w) => new RegExp(`(?<!${L})(?:${w})(?!${L})`, "iu");
const hasWord = (text, words) => wordRe(words).test(String(text || ""));

function normText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_+#\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toCppIdentifier(raw, fallback = "tinhTong") {
  const cleaned = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned || /^\d/.test(cleaned)) return fallback;
  return cleaned;
}

function isCppRequest(rawInput = "", tokens = []) {
  const text = String(rawInput || "");
  if (/(?:^|\s)(?:c\+\+|cpp)(?=$|\s|[.,!?])/iu.test(text)) return true;
  if (
    hasWord(
      text,
      "std|iostream|vector|cout|cin|hàm c\\+\\+|mảng c\\+\\+|vòng lặp c\\+\\+|con trỏ|class|struct|sắp xếp|tính tổng|aimbot|esp|hitbox"
    )
  ) {
    return true;
  }
  const tokList = Array.isArray(tokens)
    ? tokens.map((t) => (typeof t === "string" ? t : t && t.word))
    : [];
  if (tokList.some((w) => /^(c\+\+|cpp|std|vector|cout|cin|aimbot|esp|hitbox)$/iu.test(String(w || "")))) {
    return true;
  }
  return false;
}

function detectCppIntent(rawInput = "", nums = []) {
  const lower = String(rawInput || "").toLowerCase();
  const hasVector = /\b(mảng|vector|array|danh sách)\b/i.test(lower);
  const hasFunc = /\b(hàm|function)\b/i.test(lower);
  const hasLoop = /\b(lặp|loop|for|while|vòng lặp)\b/i.test(lower);
  const hasSort = /\b(sắp xếp|sort|tăng dần|giảm dần)\b/i.test(lower);
  const hasSum = /\b(tính tổng|tổng|sum|cộng)\b/i.test(lower);
  const hasClass = /\b(class|lớp|struct)\b/i.test(lower);
  const hasPointer = /\b(con trỏ|pointer)\b/i.test(lower);
  const hasAimbot = /\b(aimbot|tự ngắm|khóa mục tiêu|fov)\b/i.test(lower);
  const hasEsp = /\b(esp|wallhack|xuyên tường|box)\b/i.test(lower);
  const hasHitbox = /\b(hitbox|vùng va chạm)\b/i.test(lower);

  const firstNum = Array.isArray(nums) && nums.length ? Number(nums[0]) : null;
  const count = firstNum && firstNum > 0 ? Math.min(Math.floor(firstNum), 500) : 5;

  let target = "program";
  if (hasAimbot || hasEsp || hasHitbox) target = "combat";
  else if (hasClass) target = "class";
  else if (hasPointer) target = "pointer";
  else if (hasVector || hasSort) target = "vector";
  else if (hasFunc) target = "func";

  const words = normText(rawInput).split(" ").filter(Boolean);
  const fnName = toCppIdentifier(words[words.length - 1] || "tinhTong", "tinhTong");

  return {
    target,
    count,
    hasVector,
    hasFunc,
    hasLoop,
    hasSort,
    hasSum: hasSum || (!hasSort && !hasClass && !hasPointer && !hasAimbot && !hasEsp && !hasHitbox),
    hasClass,
    hasPointer,
    hasAimbot,
    hasEsp,
    hasHitbox,
    fnName
  };
}

function synthesizeCppCode(stateOrInput = {}) {
  const state = typeof stateOrInput === "string"
    ? detectCppIntent(stateOrInput, stateOrInput.match(/\d+/g) || [])
    : {
        target: stateOrInput.target || "program",
        count: Math.max(1, Math.min(Number(stateOrInput.loopCount ?? stateOrInput.count) || 5, 500)),
        hasSort: Boolean(stateOrInput.cppSort ?? stateOrInput.hasSort),
        hasSum: stateOrInput.cppSum !== undefined ? Boolean(stateOrInput.cppSum) : true,
        hasAimbot: Boolean(stateOrInput.hasAimbot),
        hasEsp: Boolean(stateOrInput.hasEsp),
        hasHitbox: Boolean(stateOrInput.hasHitbox),
        cppFuncName: toCppIdentifier(stateOrInput.cppFuncName || stateOrInput.fnName || "tinhTong", "tinhTong")
      };

  const n = state.count;
  const features = [];
  const includes = ["#include <iostream>"];

  if (state.hasAimbot || state.hasEsp || state.hasHitbox) {
    includes.push("#include <vector>", "#include <cmath>");
  } else if (state.hasSort) {
    includes.push("#include <vector>", "#include <algorithm>");
  } else if (state.target === "vector") {
    includes.push("#include <vector>");
  }

  const lines = [...includes, "", "using namespace std;", ""];

  if (state.target === "combat" || state.hasAimbot || state.hasEsp || state.hasHitbox) {
    const fov = Math.max(10, Math.min(n > 5 ? n : 120, 360));
    lines.push("struct Vec2 { float x, y; };");
    lines.push("struct MucTieu { int id; Vec2 pos; float hp; };", "");

    if (state.hasAimbot) {
      lines.push("int timMucTieuGanTam(const vector<MucTieu>& ds, Vec2 tam, float banKinhFov) {");
      lines.push("    int bestId = -1;");
      lines.push("    float bestDist = banKinhFov;");
      lines.push("    for (const auto& m : ds) {");
      lines.push("        if (m.hp <= 0.0f) continue;");
      lines.push("        float dx = m.pos.x - tam.x;");
      lines.push("        float dy = m.pos.y - tam.y;");
      lines.push("        float dist = sqrt(dx * dx + dy * dy);");
      lines.push("        if (dist < bestDist) { bestDist = dist; bestId = m.id; }");
      lines.push("    }");
      lines.push("    return bestId;");
      lines.push("}", "");
      features.push(`tính mục tiêu gần tâm trong FOV ${fov}`);
    }

    lines.push("int main() {");
    lines.push("    Vec2 tamManHinh{960.0f, 540.0f};");
    lines.push("    vector<MucTieu> ds{{1, {980.0f, 520.0f}, 100.0f}, {2, {1200.0f, 600.0f}, 80.0f}};");

    if (state.hasAimbot) {
      lines.push(`    int targetId = timMucTieuGanTam(ds, tamManHinh, ${fov}.0f);`);
      lines.push('    cout << "Target ID: " << targetId << "\\n";');
    }
    if (state.hasEsp) {
      features.push("tính tọa độ box ESP theo danh sách mục tiêu");
      lines.push("    for (const auto& m : ds) {");
      lines.push('        cout << "ESP #" << m.id << " (" << m.pos.x << ", " << m.pos.y << ") HP=" << m.hp << "\\n";');
      lines.push("    }");
    }
    if (state.hasHitbox) {
      features.push("kiểm tra bán kính hitbox");
      lines.push(`    float hitboxRadius = ${Math.max(1, n)}.0f;`);
      lines.push('    cout << "Hitbox radius: " << hitboxRadius << "\\n";');
    }

    lines.push("    return 0;");
    lines.push("}");
  } else if (state.target === "class") {
    lines.push("class VatPham {");
    lines.push("public:");
    lines.push("    string ten;");
    lines.push("    int gia;");
    lines.push("    VatPham(string t, int g) : ten(t), gia(g) {}");
    lines.push("    void inThongTin() const {");
    lines.push('        cout << ten << " - " << gia << "\\n";');
    lines.push("    }");
    lines.push("};", "");
    lines.push("int main() {");
    lines.push(`    VatPham item("Kiem", ${n * 10});`);
    lines.push("    item.inThongTin();");
    lines.push("    return 0;");
    lines.push("}");
    features.push(`lớp VatPham với giá ${n * 10}`);
  } else if (state.target === "pointer") {
    lines.push("int main() {");
    lines.push(`    int giaTri = ${n * 10};`);
    lines.push("    int* ptr = &giaTri;");
    lines.push("    *ptr += 5;");
    lines.push('    cout << "Gia tri sau khi doi qua con tro: " << giaTri << "\\n";');
    lines.push("    return 0;");
    lines.push("}");
    features.push(`thao tác con trỏ trên biến giá trị ${n * 10}`);
  } else {
    if (state.target === "func" && !state.hasSort && state.hasSum) {
      lines.push(`int ${state.cppFuncName}(int n) {`);
      lines.push("    int tong = 0;");
      lines.push("    for (int i = 1; i <= n; ++i) {");
      lines.push("        tong += i;");
      lines.push("    }");
      lines.push("    return tong;");
      lines.push("}", "");
      features.push(`hàm ${state.cppFuncName}(n) tính tổng 1..n`);
    }

    lines.push("int main() {");

    if (state.target === "vector" || state.hasSort) {
      lines.push(`    vector<int> ds(${n});`);
      lines.push(`    for (int i = 0; i < ${n}; ++i) {`);
      lines.push("        ds[i] = (i + 1) * 10;");
      lines.push("    }");
      features.push(`vector ${n} phần tử`);

      if (state.hasSort) {
        lines.push("    sort(ds.begin(), ds.end());");
        features.push("sắp xếp bằng std::sort");
      }

      if (state.hasSum) {
        lines.push("    int tong = 0;");
        lines.push("    for (int x : ds) {");
        lines.push("        tong += x;");
        lines.push("    }");
        lines.push('    cout << "Tong: " << tong << "\\n";');
        features.push("tính tổng và in kết quả");
      } else {
        lines.push("    for (int x : ds) {");
        lines.push('        cout << x << " ";');
        lines.push("    }");
        lines.push('    cout << "\\n";');
        features.push("in các phần tử");
      }
    } else if (state.target === "func" && state.hasSum) {
      lines.push(`    int kq = ${state.cppFuncName}(${n});`);
      lines.push('    cout << "Ket qua: " << kq << "\\n";');
      features.push(`gọi hàm ${state.cppFuncName}(${n})`);
    } else if (state.hasSum) {
      lines.push("    int tong = 0;");
      lines.push(`    for (int i = 1; i <= ${n}; ++i) {`);
      lines.push("        tong += i;");
      lines.push("    }");
      lines.push(`    cout << "Tong 1..${n} = " << tong << "\\n";`);
      features.push(`vòng lặp 1..${n} và tính tổng`);
    } else {
      lines.push(`    for (int i = 1; i <= ${n}; ++i) {`);
      lines.push('        cout << "Buoc " << i << "\\n";');
      lines.push("    }");
      features.push(`vòng lặp ${n} bước`);
    }

    lines.push("    return 0;");
    lines.push("}");
  }

  const code = lines.join("\n");
  return {
    code,
    valid: Boolean(code.trim()),
    lineCount: lines.length,
    features,
    suggestedType: "File C++ (.cpp)",
    suggestedPlace: "main.cpp trong project C++"
  };
}

function verifyCppCode(code = "") {
  const src = String(code || "");
  const openBraces = (src.match(/\{/g) || []).length;
  const closeBraces = (src.match(/\}/g) || []).length;
  return {
    valid: Boolean(src.trim()) && openBraces === closeBraces && /int\s+main\s*\(/.test(src),
    lineCount: src.split("\n").length
  };
}

module.exports = {
  isCppRequest,
  detectCppIntent,
  synthesizeCppCode,
  verifyCppCode,
  toCppIdentifier
};
