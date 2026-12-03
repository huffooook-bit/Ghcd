// LuauLang.js
// Bộ tổng hợp code Luau qua AST (cây cú pháp), tự suy luận cấu trúc, kiểm tra và tự sửa

const LUAU_KEYWORDS = new Set([
  "and", "break", "continue", "do", "else", "elseif", "end",
  "false", "for", "function", "if", "in", "local", "nil",
  "not", "or", "repeat", "return", "then", "true", "until", "while"
]);

function isCodeRequest(rawInput = "", tokens = []) {
  const lower = String(rawInput || "").toLowerCase();
  const hasCodeWord =
    /\b(code|script|luau|hàm|function|biến|mảng|bảng|table|lặp|loop|for|while|if|điều kiện|màu|color|rainbow|button|nút|tính|trả về|return)\b/i.test(
      lower
    );
  const hasActionWord =
    /\b(viết|tạo|làm|sinh|xuất|dựng|sửa|fix|đổi|chạy|cho|tính)\b/i.test(lower);
  const hasToken = (tokens || []).some((t) =>
    ["code", "script", "luau", "function", "button", "rainbow"].includes(
      String(t.word || "").toLowerCase()
    )
  );

  return (hasCodeWord && hasActionWord) || /\b(code luau|viết code|tạo code|code button|button rainbow)\b/i.test(lower) || hasToken;
}

function toIdentifier(raw = "value", fallback = "value") {
  const ascii = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, ch) => ch.toUpperCase())
    .replace(/[^a-zA-Z0-9_]/g, "")
    .replace(/^[0-9_]+/, "");

  if (!ascii || LUAU_KEYWORDS.has(ascii.toLowerCase())) {
    return fallback;
  }
  return ascii;
}

// ============================================================================
// 1. CÁC NÚT AST LUAU (Tự dựng cây thay vì ghép chuỗi mẫu cứng)
// ============================================================================
const AST = {
  program(body = []) {
    return { type: "Program", body };
  },
  localVar(name, typeAnnotation = null, initExpr = null) {
    return { type: "LocalVar", name, typeAnnotation, initExpr };
  },
  assign(targetExpr, valueExpr, op = "=") {
    return { type: "Assign", targetExpr, valueExpr, op };
  },
  fnDecl(name, params = [], returnType = null, body = [], isLocal = true) {
    return { type: "FunctionDecl", name, params, returnType, body, isLocal };
  },
  fnExpr(params = [], body = []) {
    return { type: "FunctionExpr", params, body };
  },
  ifStmt(testExpr, thenBody = [], elseBody = []) {
    return { type: "IfStmt", testExpr, thenBody, elseBody };
  },
  numericFor(varName, startExpr, endExpr, stepExpr = null, body = []) {
    return { type: "NumericFor", varName, startExpr, endExpr, stepExpr, body };
  },
  whileStmt(testExpr, body = []) {
    return { type: "WhileStmt", testExpr, body };
  },
  exprStmt(expr) {
    return { type: "ExprStmt", expr };
  },
  returnStmt(values = []) {
    return { type: "ReturnStmt", values };
  },
  callExpr(calleeExpr, args = []) {
    return { type: "CallExpr", calleeExpr, args };
  },
  methodCallExpr(objectExpr, methodName, args = []) {
    return { type: "MethodCallExpr", objectExpr, methodName, args };
  },
  memberExpr(objectExpr, property) {
    return { type: "MemberExpr", objectExpr, property };
  },
  binaryExpr(op, left, right) {
    return { type: "BinaryExpr", op, left, right };
  },
  logicalExpr(op, left, right) {
    return { type: "LogicalExpr", op, left, right };
  },
  rawExpr(code) {
    return { type: "RawExpr", code: String(code) };
  }
};

// ============================================================================
// 2. BỘ PHÂN TÍCH Ý ĐỊNH -> XÂY DỰNG CÂY AST ĐỘNG
// ============================================================================
function extractIntentGraph(rawInput = "") {
  const text = String(rawInput || "").trim();
  const lower = text.toLowerCase();

  const numbers = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);

  // Tách các mệnh đề/hành động theo từ nối ("và", ",", "khi", "nếu", "lặp")
  const clauses = lower
    .split(/\s*(?:,|;|\b(?:và|rồi|khi|nếu|để)\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const entities = {
    hasButton: /\b(button|nút|textbutton|imagebutton|gui)\b/i.test(lower),
    hasRainbow: /\b(rainbow|cầu vồng|hsv|đổi màu|màu)\b/i.test(lower),
    hasLoop: /\b(lặp|loop|for|while|liên tục|mãi|từng)\b/i.test(lower),
    hasCondition: /\b(nếu|if|kiểm tra|khi|chỉ khi)\b/i.test(lower),
    hasFunction: /\b(hàm|function|tính|xử lý)\b/i.test(lower),
    hasReturn: /\b(trả về|return|kết quả)\b/i.test(lower)
  };

  // Suy luận tốc độ / số lần lặp từ số xuất hiện trong câu
  let repeatCount = 10;
  let speed = 0.25;
  if (numbers.length > 0) {
    const firstNum = numbers[0];
    if (entities.hasRainbow && firstNum > 0 && firstNum <= 10) {
      speed = firstNum > 1 ? Number((firstNum / 10).toFixed(2)) : firstNum;
    } else if (firstNum > 0) {
      repeatCount = Math.min(Math.floor(firstNum), 1000);
    }
  }

  // Suy luận tên hàm nếu người dùng có gọi tên riêng
  const fnMatch = text.match(/(?:hàm|function)\s+([a-zA-Z0-9_\u00C0-\u1EF9]+)/i);
  const fnName = fnMatch ? toIdentifier(fnMatch[1], "computeResult") : "computeResult";

  return {
    raw: text,
    lower,
    clauses,
    entities,
    repeatCount,
    speed,
    fnName
  };
}

function buildASTFromIntent(intent) {
  const body = [];
  const { entities, repeatCount, speed, fnName } = intent;

  // Nhánh 1: Có tương tác với Button
  if (entities.hasButton) {
    const btnName = toIdentifier("button", "button");
    body.push(
      AST.localVar(btnName, null, AST.rawExpr("script.Parent"))
    );

    const guardCond = AST.logicalExpr(
      "and",
      AST.rawExpr(btnName),
      AST.methodCallExpr(AST.rawExpr(btnName), "IsA", [AST.rawExpr('"GuiButton"')])
    );

    const innerBranch = [];

    if (entities.hasRainbow) {
      // Dịch ý "rainbow + lặp/liên tục" thành vòng lặp cập nhật hue theo thời gian + Color3.fromHSV
      innerBranch.push(AST.localVar("hue", "number", AST.rawExpr("0")));
      innerBranch.push(AST.localVar("speed", "number", AST.rawExpr(String(speed))));

      const loopBody = [
        AST.localVar("dt", "number", AST.callExpr(AST.rawExpr("task.wait"), [])),
        AST.assign(
          AST.rawExpr("hue"),
          AST.binaryExpr(
            "%",
            AST.binaryExpr("+", AST.rawExpr("hue"), AST.binaryExpr("*", AST.rawExpr("dt"), AST.rawExpr("speed"))),
            AST.rawExpr("1")
          ),
          "="
        ),
        AST.assign(
          AST.memberExpr(AST.rawExpr(btnName), "BackgroundColor3"),
          AST.callExpr(AST.rawExpr("Color3.fromHSV"), [
            AST.rawExpr("hue"),
            AST.rawExpr("1"),
            AST.rawExpr("1")
          ]),
          "="
        )
      ];

      if (entities.hasLoop || !entities.hasCondition) {
        innerBranch.push(
          AST.exprStmt(
            AST.callExpr(AST.rawExpr("task.spawn"), [
              AST.fnExpr([], [AST.whileStmt(AST.rawExpr("true"), loopBody)])
            ])
          )
        );
      } else {
        innerBranch.push(...loopBody);
      }
    } else if (entities.hasLoop) {
      innerBranch.push(
        AST.numericFor(
          "i",
          AST.rawExpr("1"),
          AST.rawExpr(String(repeatCount)),
          null,
          [
            AST.assign(
              AST.memberExpr(AST.rawExpr(btnName), "Text"),
              AST.callExpr(AST.rawExpr("tostring"), [AST.rawExpr("i")]),
              "="
            ),
            AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.1")]))
          ]
        )
      );
    } else {
      innerBranch.push(
        AST.exprStmt(
          AST.methodCallExpr(AST.rawExpr(btnName), "Activated:Connect", [])
        )
      );
      // Gắn hàm ẩn danh chuẩn AST cho sự kiện kích hoạt
      innerBranch.pop();
      innerBranch.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(btnName), "Activated"), "Connect"),
            [AST.fnExpr([], [AST.returnStmt([AST.rawExpr("true")])])]
          )
        )
      );
    }

    body.push(AST.ifStmt(guardCond, innerBranch, []));
    return AST.program(body);
  }

  // Nhánh 2: Có yêu cầu màu / rainbow nhưng không gắn button
  if (entities.hasRainbow) {
    body.push(AST.localVar("speed", "number", AST.rawExpr(String(speed))));
    body.push(
      AST.fnDecl(
        "colorAtStep",
        ["step: number"],
        "Color3",
        [
          AST.localVar(
            "hue",
            "number",
            AST.binaryExpr("%", AST.binaryExpr("*", AST.rawExpr("step"), AST.rawExpr("speed")), AST.rawExpr("1"))
          ),
          AST.returnStmt([
            AST.callExpr(AST.rawExpr("Color3.fromHSV"), [
              AST.rawExpr("hue"),
              AST.rawExpr("1"),
              AST.rawExpr("1")
            ])
          ])
        ],
        true
      )
    );
    body.push(
      AST.returnStmt([
        AST.callExpr(AST.rawExpr("colorAtStep"), [AST.rawExpr("1")])
      ])
    );
    return AST.program(body);
  }

  // Nhánh 3: Tổng hợp hàm & tính toán từ ý định trong câu
  const fnBody = [AST.localVar("acc", "number", AST.rawExpr("0"))];

  if (entities.hasLoop) {
    const stepBlock = [];
    if (entities.hasCondition) {
      stepBlock.push(
        AST.ifStmt(
          AST.binaryExpr("==", AST.binaryExpr("%", AST.rawExpr("i"), AST.rawExpr("2")), AST.rawExpr("0")),
          [AST.assign(AST.rawExpr("acc"), AST.rawExpr("i"), "+=")],
          []
        )
      );
    } else {
      stepBlock.push(AST.assign(AST.rawExpr("acc"), AST.rawExpr("i"), "+="));
    }
    fnBody.push(AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr("n"), null, stepBlock));
    fnBody.push(AST.returnStmt([AST.rawExpr("acc")]));
  } else {
    fnBody.push(
      AST.assign(
        AST.rawExpr("acc"),
        AST.logicalExpr("or", AST.callExpr(AST.rawExpr("tonumber"), [AST.rawExpr("n")]), AST.rawExpr("0")),
        "+="
      )
    );
    fnBody.push(AST.returnStmt([AST.rawExpr("acc")]));
  }

  body.push(AST.fnDecl(fnName, ["n: any"], "number", fnBody, true));
  body.push(
    AST.returnStmt([
      AST.callExpr(AST.rawExpr(fnName), [AST.rawExpr(String(repeatCount))])
    ])
  );

  return AST.program(body);
}

// ============================================================================
// 3. BỘ KIỂM TRA & TỰ SỬA CÂY AST (TRƯỚC KHI SINH MÃ)
// ============================================================================
function validateAndRepairAST(ast) {
  const fixes = [];

  function walkBlock(stmts) {
    if (!Array.isArray(stmts)) return [];
    const out = [];

    for (const node of stmts) {
      if (!node || typeof node !== "object") continue;

      if (node.type === "LocalVar") {
        node.name = toIdentifier(node.name, "localVal");
        if (!node.initExpr) {
          node.initExpr = AST.rawExpr("nil");
          fixes.push(`Bổ sung giá trị khởi tạo cho biến '${node.name}'`);
        }
        out.push(node);
      } else if (node.type === "IfStmt") {
        if (!node.testExpr) {
          node.testExpr = AST.rawExpr("true");
          fixes.push("Bổ sung điều kiện mặc định cho khối if");
        }
        node.thenBody = walkBlock(node.thenBody);
        node.elseBody = walkBlock(node.elseBody);
        out.push(node);
      } else if (node.type === "NumericFor") {
        node.varName = toIdentifier(node.varName, "i");
        if (!node.startExpr) node.startExpr = AST.rawExpr("1");
        if (!node.endExpr) node.endExpr = AST.rawExpr("10");
        node.body = walkBlock(node.body);
        out.push(node);
      } else if (node.type === "WhileStmt") {
        if (!node.testExpr) {
          node.testExpr = AST.rawExpr("false");
          fixes.push("Bổ sung điều kiện dừng an toàn cho vòng while");
        }
        node.body = walkBlock(node.body);
        out.push(node);
      } else if (node.type === "FunctionDecl") {
        node.name = toIdentifier(node.name, "fn");
        node.body = walkBlock(node.body);
        const hasReturn = node.body.some((s) => s && s.type === "ReturnStmt");
        if (!hasReturn) {
          node.body.push(AST.returnStmt([]));
          fixes.push(`Tự thêm 'return' cuối hàm '${node.name}'`);
        }
        out.push(node);
      } else if (node.type === "FunctionExpr") {
        node.body = walkBlock(node.body);
        out.push(node);
      } else {
        out.push(node);
      }
    }

    return out;
  }

  ast.body = walkBlock(ast.body);
  return { ast, fixes };
}

// ============================================================================
// 4. BỘ PHÁT MÃ LUAU TỪ CÂY AST + KIỂM TRA CÚ PHÁP ĐẦU RA
// ============================================================================
function emitExpr(expr, indent = 0) {
  if (!expr) return "nil";
  switch (expr.type) {
    case "RawExpr":
      return expr.code;
    case "MemberExpr":
      return `${emitExpr(expr.objectExpr, indent)}.${expr.property}`;
    case "BinaryExpr":
      return `${emitExpr(expr.left, indent)} ${expr.op} ${emitExpr(expr.right, indent)}`;
    case "LogicalExpr":
      return `${emitExpr(expr.left, indent)} ${expr.op} ${emitExpr(expr.right, indent)}`;
    case "CallExpr":
      return `${emitExpr(expr.calleeExpr, indent)}(${(expr.args || []).map((a) => emitExpr(a, indent)).join(", ")})`;
    case "MethodCallExpr":
      return `${emitExpr(expr.objectExpr, indent)}:${expr.methodName}(${(expr.args || []).map((a) => emitExpr(a, indent)).join(", ")})`;
    case "FunctionExpr": {
      const pad = "\t".repeat(indent);
      const inner = emitBlock(expr.body || [], indent + 1);
      return `function(${(expr.params || []).join(", ")})\n${inner}\n${pad}end`;
    }
    default:
      return String(expr);
  }
}

function emitBlock(stmts = [], indent = 0) {
  const pad = "\t".repeat(indent);
  const lines = [];

  for (const stmt of stmts) {
    if (!stmt) continue;
    switch (stmt.type) {
      case "LocalVar": {
        const ann = stmt.typeAnnotation ? `: ${stmt.typeAnnotation}` : "";
        lines.push(`${pad}local ${stmt.name}${ann} = ${emitExpr(stmt.initExpr, indent)}`);
        break;
      }
      case "Assign": {
        lines.push(`${pad}${emitExpr(stmt.targetExpr, indent)} ${stmt.op} ${emitExpr(stmt.valueExpr, indent)}`);
        break;
      }
      case "ExprStmt": {
        lines.push(`${pad}${emitExpr(stmt.expr, indent)}`);
        break;
      }
      case "ReturnStmt": {
        const vals = (stmt.values || []).map((v) => emitExpr(v, indent)).join(", ");
        lines.push(vals ? `${pad}return ${vals}` : `${pad}return`);
        break;
      }
      case "IfStmt": {
        lines.push(`${pad}if ${emitExpr(stmt.testExpr, indent)} then`);
        const thenCode = emitBlock(stmt.thenBody || [], indent + 1);
        if (thenCode) lines.push(thenCode);
        if (stmt.elseBody && stmt.elseBody.length > 0) {
          lines.push(`${pad}else`);
          lines.push(emitBlock(stmt.elseBody, indent + 1));
        }
        lines.push(`${pad}end`);
        break;
      }
      case "NumericFor": {
        const stepPart = stmt.stepExpr ? `, ${emitExpr(stmt.stepExpr, indent)}` : "";
        lines.push(`${pad}for ${stmt.varName} = ${emitExpr(stmt.startExpr, indent)}, ${emitExpr(stmt.endExpr, indent)}${stepPart} do`);
        const forCode = emitBlock(stmt.body || [], indent + 1);
        if (forCode) lines.push(forCode);
        lines.push(`${pad}end`);
        break;
      }
      case "WhileStmt": {
        lines.push(`${pad}while ${emitExpr(stmt.testExpr, indent)} do`);
        const whileCode = emitBlock(stmt.body || [], indent + 1);
        if (whileCode) lines.push(whileCode);
        lines.push(`${pad}end`);
        break;
      }
      case "FunctionDecl": {
        const prefix = stmt.isLocal ? "local function" : "function";
        const retAnn = stmt.returnType ? `: ${stmt.returnType}` : "";
        lines.push(`${pad}${prefix} ${stmt.name}(${(stmt.params || []).join(", ")})${retAnn}`);
        const fnCode = emitBlock(stmt.body || [], indent + 1);
        if (fnCode) lines.push(fnCode);
        lines.push(`${pad}end`);
        break;
      }
      default:
        break;
    }
  }

  return lines.join("\n");
}

function verifyEmittedCode(code = "") {
  const src = String(code || "");
  const errors = [];

  if (!src.trim()) {
    errors.push("Mã đầu ra rỗng");
    return { valid: false, errors, lineCount: 0 };
  }

  const openers = (src.match(/\bfunction\b|\bif\b[^\n]*\bthen\b|\bfor\b[^\n]*\bdo\b|\bwhile\b[^\n]*\bdo\b|\brepeat\b/g) || []).length;
  const closers = (src.match(/\bend\b|\buntil\b/g) || []).length;
  if (openers !== closers) {
    errors.push(`Khối mở/đóng lệch (${openers} vs ${closers})`);
  }

  for (const [a, b] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    const ca = (src.match(new RegExp(`\\${a}`, "g")) || []).length;
    const cb = (src.match(new RegExp(`\\${b}`, "g")) || []).length;
    if (ca !== cb) {
      errors.push(`Lệch ngoặc ${a}${b} (${ca} vs ${cb})`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    lineCount: src.split("\n").length
  };
}

function synthesizeLuauCode(rawInput = "") {
  const intent = extractIntentGraph(rawInput);
  const rawAst = buildASTFromIntent(intent);
  const { ast, fixes } = validateAndRepairAST(rawAst);

  let code = emitBlock(ast.body, 0);
  let check = verifyEmittedCode(code);

  if (!check.valid) {
    const openers = (code.match(/\bfunction\b|\bif\b[^\n]*\bthen\b|\bfor\b[^\n]*\bdo\b|\bwhile\b[^\n]*\bdo\b|\brepeat\b/g) || []).length;
    const closers = (code.match(/\bend\b|\buntil\b/g) || []).length;
    if (openers > closers) {
      code += "\n" + Array(openers - closers).fill("end").join("\n");
      fixes.push("Bù 'end' sau kiểm tra chuỗi");
    }
    check = verifyEmittedCode(code);
  }

  return {
    intent,
    ast,
    code,
    valid: check.valid,
    fixes,
    lineCount: check.lineCount
  };
}

module.exports = {
  AST,
  isCodeRequest,
  toIdentifier,
  extractIntentGraph,
  buildASTFromIntent,
  validateAndRepairAST,
  emitBlock,
  verifyEmittedCode,
  synthesizeLuauCode
};
