// Bên code ngôn ngữ riêng: nhận dữ liệu đã bóc từ vocab.js và áp dụng luật ngôn ngữ

function hasButtonTarget(analysis) {
  const matches = Array.isArray(analysis?.matches) ? analysis.matches : [];
  return matches.some((m) => {
    const label = String(m.label || "").toLowerCase();
    const words = Array.isArray(m.words) ? m.words.map((w) => String(w).toLowerCase()) : [];
    return (
      label.includes("button") ||
      label.includes("nut") ||
      words.some((w) => ["nut", "nút", "button", "btn"].includes(w))
    );
  });
}

function hasCornerRadiusAction(analysis, normalizedMessage) {
  const matches = Array.isArray(analysis?.matches) ? analysis.matches : [];
  const matchedBoGoc = matches.some((m) => {
    const label = String(m.label || "").toLowerCase();
    const words = Array.isArray(m.words) ? m.words.map((w) => String(w).toLowerCase()) : [];
    return (
      label.includes("bo_goc") ||
      label.includes("bo goc") ||
      words.some((w) => w.includes("bo goc") || w.includes("bo góc") || w.includes("corner"))
    );
  });

  return (
    matchedBoGoc ||
    normalizedMessage.includes("bo goc") ||
    normalizedMessage.includes("corner")
  );
}

function resolveRadiusValue(quantity) {
  if (!quantity) return 8;
  if (typeof quantity.amount === "number" && !Number.isNaN(quantity.amount)) {
    return quantity.amount;
  }
  if (quantity.scale === "many") return 20;
  if (quantity.scale === "few") return 4;
  if (quantity.scale === "all") return 999;
  return 8;
}

// Hàm chính của ngôn ngữ riêng
function runCustomLanguage(analysis, normalizedMessage) {
  const isButton = hasButtonTarget(analysis);
  const isBoGoc = hasCornerRadiusAction(analysis, normalizedMessage);
  const qty = analysis?.quantity || { amount: null, scale: "normal" };

  // Quy tắc riêng: có nút/button/btn + bo góc -> xử lý bo góc đúng theo mức/số
  if (isButton && isBoGoc) {
    const radius = resolveRadiusValue(qty);
    const signSuffix =
      analysis.actionMode && analysis.actionMode !== "neutral"
        ? ` [${analysis.actionMode}]`
        : "";

    const statement = `lang.ui.button.bo_goc(${radius})${signSuffix}`;
    const reply = [
      `Luật ngôn ngữ [button + bo_goc]:`,
      `Lệnh: ${statement}`,
      `Mức/số: ${qty.amount ?? "mặc định"} (${qty.scale})`,
    ].join("\n");

    return {
      rule: "button_bo_goc",
      statement,
      reply,
    };
  }

  // Trường hợp chưa khớp rule riêng cụ thể: xuất dạng cấu trúc gốc của ngôn ngữ
  const matchedCodes = (analysis?.matches || [])
    .map((m) => `${m.code}${m.sign ? "." + m.sign : ""}`)
    .join(", ");

  const amtText = qty.amount === null ? "-" : String(qty.amount);
  const statement = `lang.raw(${matchedCodes || "none"}) amt=${amtText} scale=${qty.scale}`;

  if (!analysis?.matches || analysis.matches.length === 0) {
    return {
      rule: "unmatched",
      statement,
      reply: `Chưa khớp từ trong vocab.js cho: "${analysis?.message || ""}".`,
    };
  }

  const details = analysis.matches.map(
    (m) => `• ${m.code} (${m.sign || "-"}) [${m.label || ""}]: ${m.words.join(", ")}`
  );

  return {
    rule: "vocab_signal",
    statement,
    reply: [
      `Đã bóc từ vocab.js:`,
      ...details,
      `Ngôn ngữ: ${statement}`,
    ].join("\n"),
  };
}

module.exports = {
  runCustomLanguage,
};
