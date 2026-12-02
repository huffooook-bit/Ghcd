function runCustomLanguage(analysis, normalizedMessage) {
  const isButton = hasButtonTarget(analysis);
  const isBoGoc = hasCornerRadiusAction(analysis, normalizedMessage);
  const qty = analysis?.quantity || { amount: null, scale: "normal" };
  const matches = Array.isArray(analysis?.matches) ? analysis.matches : [];

  if (isButton && isBoGoc) {
    const radius = resolveRadiusValue(qty);
    const statement = `lang.ui.button.bo_goc(${radius})`;
    return {
      rule: "button_bo_goc",
      statement,
      reply: statement,
    };
  }

  const matchedCodes = matches
    .map((m) => `${m.code}${m.sign ? "." + m.sign : ""}`)
    .join(", ");
  const amtText = qty.amount === null ? "-" : String(qty.amount);
  const statement = `lang.raw(${matchedCodes || "none"}) amt=${amtText} scale=${qty.scale}`;

  if (matches.length === 0) {
    return {
      rule: "unmatched",
      statement,
      reply: "Không khớp vocab.",
    };
  }

  const vocabLines = matches.map(
    (m) => `• ${m.code} (${m.sign || "-"}) [${m.label}]: ${m.words.join(", ")}`
  );

  return {
    rule: "vocab_signal",
    statement,
    reply: [...vocabLines, statement].join("\n"),
  };
}
