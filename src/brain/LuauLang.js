// LuauLang.js - tổng hợp AST theo thành phần độc lập (tạo instance, bo góc, sự kiện, vòng lặp...)

const LUAU_KEYWORDS = new Set([
  "and", "break", "continue", "do", "else", "elseif", "end",
  "false", "for", "function", "if", "in", "local", "nil",
  "not", "or", "repeat", "return", "then", "true", "until", "while"
]);

function isCodeRequest(rawInput = "", tokens = []) {
  const lower = String(rawInput || "").toLowerCase();
  const hasCodeWord =
    /\b(code|script|luau|hàm|function|biến|mảng|bảng|table|lặp|loop|for|while|if|điều kiện|màu|color|rainbow|button|nút|bo góc|corner|u corner|uicorner|part|khối|gạch|gui|frame|menu|cửa|door|coin|xu|tiền|leaderstats|remote|npc|teleport|dịch chuyển|xoay|quay|sát thương|damage|kill|tốc độ|speed|nhảy|jump|tween|tính|trả về|return)\b/i.test(
      lower
    );
  const hasActionWord =
    /\b(viết|tạo|làm|sinh|xuất|dựng|sửa|fix|đổi|chạy|cho|tính|thêm|bật|tắt|xoay|quay|bo)\b/i.test(lower);
  const hasToken = (tokens || []).some((t) =>
    ["code", "script", "luau", "function", "button", "rainbow", "part"].includes(
      String(t.word || "").toLowerCase()
    )
  );

  return (
    (hasCodeWord && hasActionWord) ||
    /\b(code luau|viết code|tạo code|code button|button rainbow|part rainbow|bo góc)\b/i.test(lower) ||
    hasToken
  );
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
  genericFor(vars = [], iterExpr, body = []) {
    return { type: "GenericFor", vars, iterExpr, body };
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
  tableExpr(items = []) {
    return { type: "TableExpr", items };
  },
  rawExpr(code) {
    return { type: "RawExpr", code: String(code) };
  }
};

function extractIntentGraph(rawInput = "") {
  const text = String(rawInput || "").trim();
  const lower = text.toLowerCase();
  const numbers = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);

  const wantsCreate = /\b(tự tạo|tạo mới|sinh ra|khởi tạo|spawn)\b/i.test(lower);
  const wantsRoundCorner = /\b(bo góc|corner|uicorner|góc tròn)\b/i.test(lower);
  const wantsClick = /\b(bấm|click|nhấn|kích hoạt|activated|mousebutton1click)\b/i.test(lower);

  const entities = {
    hasPart: /\b(part|khối|gạch|brick|bệ|platform)\b/i.test(lower),
    hasButton: /\b(button|nút|textbutton|imagebutton)\b/i.test(lower),
    hasGui: /\b(gui|frame|menu|bảng giao diện|ẩn hiện|bật tắt)\b/i.test(lower),
    hasRainbow: /\b(rainbow|cầu vồng|hsv|đổi màu|màu)\b/i.test(lower),
    hasSpin: /\b(xoay|quay|spin|rotate|nghiêng)\b/i.test(lower),
    hasDamage: /\b(sát thương|damage|kill|chết|máu|health|lava)\b/i.test(lower),
    hasTeleport: /\b(dịch chuyển|teleport|cổng|pad)\b/i.test(lower),
    hasLeaderstats: /\b(leaderstats|tiền|xu|coin|điểm|score|level)\b/i.test(lower),
    hasRemote: /\b(remote|remoteevent|event|server|client|fireserver|onserverevent)\b/i.test(lower),
    hasNpc: /\b(npc|bot|quái|mob|đuổi|chase|tuần tra|patrol)\b/i.test(lower),
    hasSpeed: /\b(speed|tốc độ|chạy nhanh|walkspeed)\b/i.test(lower),
    hasJump: /\b(jump|nhảy|jumppower|jumpheight)\b/i.test(lower),
    hasTable: /\b(table|bảng|mảng|array|danh sách)\b/i.test(lower),
    hasLoop: /\b(lặp|loop|for|while|liên tục|mãi|từng)\b/i.test(lower),
    hasCondition: /\b(nếu|if|kiểm tra|khi|chỉ khi)\b/i.test(lower),
    hasFunction: /\b(hàm|function|tính|xử lý)\b/i.test(lower),
    hasReturn: /\b(trả về|return|kết quả)\b/i.test(lower),
    wantsCreate,
    wantsRoundCorner,
    wantsClick
  };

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

  const fnMatch = text.match(/(?:hàm|function)\s+([a-zA-Z0-9_\u00C0-\u1EF9]+)/i);
  const fnName = fnMatch ? toIdentifier(fnMatch[1], "computeResult") : "computeResult";

  const cornerRadiusPx = wantsRoundCorner && numbers.length > 0 ? Math.max(2, Math.min(100, numbers[0])) : 12;

  return {
    raw: text,
    lower,
    numbers,
    entities,
    repeatCount,
    speed,
    fnName,
    cornerRadiusPx
  };
}

function buildRainbowLoop(targetVar, propName, speed) {
  return AST.exprStmt(
    AST.callExpr(AST.rawExpr("task.spawn"), [
      AST.fnExpr([], [
        AST.localVar("hue", "number", AST.rawExpr("0")),
        AST.localVar("speed", "number", AST.rawExpr(String(speed))),
        AST.whileStmt(AST.rawExpr("true"), [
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
            AST.memberExpr(AST.rawExpr(targetVar), propName),
            AST.callExpr(AST.rawExpr("Color3.fromHSV"), [
              AST.rawExpr("hue"),
              AST.rawExpr("1"),
              AST.rawExpr("1")
            ]),
            "="
          )
        ])
      ])
    ])
  );
}

function buildCornerNodes(parentVar, radiusPx) {
  return [
    AST.localVar("corner", null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"UICorner"')])),
    AST.assign(AST.memberExpr(AST.rawExpr("corner"), "CornerRadius"), AST.rawExpr(`UDim.new(0, ${radiusPx})`), "="),
    AST.assign(AST.memberExpr(AST.rawExpr("corner"), "Parent"), AST.rawExpr(parentVar), "=")
  ];
}

function buildASTFromIntent(intent) {
  const body = [];
  const { entities, repeatCount, speed, fnName, numbers, cornerRadiusPx } = intent;
  const features = [];

  // 1) Button: tách rõ tự tạo mới vs dùng nút có sẵn, bo góc UICorner, đổi màu/sự kiện
  if (entities.hasButton || (entities.wantsRoundCorner && !entities.hasPart && !entities.hasGui)) {
    const btnVar = "button";
    const isImage = /\b(imagebutton|hình|ảnh)\b/i.test(intent.lower);
    const className = isImage ? "ImageButton" : "TextButton";

    if (entities.wantsCreate) {
      body.push(AST.localVar("Players", null, AST.rawExpr('game:GetService("Players")')));
      body.push(AST.localVar("player", null, AST.memberExpr(AST.rawExpr("Players"), "LocalPlayer")));
      body.push(AST.localVar("playerGui", null, AST.methodCallExpr(AST.rawExpr("player"), "WaitForChild", [AST.rawExpr('"PlayerGui"')])));
      body.push(AST.localVar("screenGui", null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"ScreenGui"')])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr("screenGui"), "Name"), AST.rawExpr('"DynamicGui"'), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr("screenGui"), "Parent"), AST.rawExpr("playerGui"), "="));

      body.push(AST.localVar(btnVar, null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr(`"${className}"`)])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Size"), AST.rawExpr("UDim2.fromOffset(180, 48)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Position"), AST.rawExpr("UDim2.fromScale(0.5, 0.5)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "AnchorPoint"), AST.rawExpr("Vector2.new(0.5, 0.5)"), "="));
      if (!isImage) {
        body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Text"), AST.rawExpr('"Action Button"'), "="));
      }
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Parent"), AST.rawExpr("screenGui"), "="));
      features.push(`tạo ${className} mới trong ScreenGui`);
    } else {
      body.push(AST.localVar(btnVar, null, AST.rawExpr("script.Parent")));
      features.push("lấy nút từ script.Parent");
    }

    if (entities.wantsRoundCorner) {
      body.push(...buildCornerNodes(btnVar, cornerRadiusPx));
      features.push(`bo góc UICorner ${cornerRadiusPx}px`);
    }

    if (entities.hasRainbow) {
      body.push(buildRainbowLoop(btnVar, "BackgroundColor3", speed));
      features.push("đổi màu nền cầu vồng");
    }

    if (entities.hasLoop) {
      body.push(
        AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr(String(repeatCount)), null, [
          AST.assign(AST.memberExpr(AST.rawExpr(btnVar), "Text"), AST.callExpr(AST.rawExpr("tostring"), [AST.rawExpr("i")]), "="),
          AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.1")]))
        ])
      );
      features.push(`đếm lặp ${repeatCount} lần`);
    }

    if (entities.wantsClick || (!entities.wantsCreate && !entities.wantsRoundCorner && !entities.hasRainbow && !entities.hasLoop)) {
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(btnVar), "Activated"), "Connect"),
            [
              AST.fnExpr([], [
                AST.exprStmt(AST.callExpr(AST.rawExpr("print"), [AST.rawExpr(`"Clicked " .. ${btnVar}.Name`)]))
              ])
            ]
          )
        )
      );
      features.push("gắn sự kiện Activated khi bấm");
    }

    return { ast: AST.program(body), features, suggestedType: "LocalScript", suggestedPlace: "StarterPlayerScripts hoặc bên trong GuiButton (StarterGui)" };
  }

  // 2) Part: có thể kết hợp nhiều nhánh (tạo mới / đổi màu / xoay / sát thương / dịch chuyển)
  if (entities.hasPart) {
    const partVar = "part";
    if (entities.wantsCreate) {
      body.push(AST.localVar(partVar, null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"Part"')])));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Size"), AST.rawExpr("Vector3.new(4, 4, 4)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Position"), AST.rawExpr("Vector3.new(0, 6, 0)"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Anchored"), AST.rawExpr("true"), "="));
      body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Parent"), AST.rawExpr("workspace"), "="));
      features.push("tạo Part mới trong Workspace");
    } else {
      body.push(AST.localVar(partVar, null, AST.rawExpr("script.Parent")));
      features.push("tham chiếu Part từ script.Parent");
    }

    if (entities.hasRainbow) {
      body.push(buildRainbowLoop(partVar, "Color", speed));
      features.push("đổi màu cầu vồng liên tục");
    }

    if (entities.hasSpin) {
      const deg = numbers.length ? String(numbers[0]) : "90";
      body.push(AST.localVar("RunService", null, AST.rawExpr('game:GetService("RunService")')));
      body.push(AST.localVar("spinSpeed", "number", AST.rawExpr(`math.rad(${deg})`)));
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr("RunService"), "Heartbeat"), "Connect"),
            [
              AST.fnExpr(["dt"], [
                AST.assign(
                  AST.memberExpr(AST.rawExpr(partVar), "CFrame"),
                  AST.binaryExpr("*", AST.memberExpr(AST.rawExpr(partVar), "CFrame"), AST.rawExpr("CFrame.Angles(0, spinSpeed * dt, 0)")),
                  "="
                )
              ])
            ]
          )
        )
      );
      features.push(`xoay ${deg} độ/giây qua Heartbeat`);
    }

    if (entities.hasDamage) {
      const dmg = numbers.length ? String(numbers[0]) : "25";
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(partVar), "Touched"), "Connect"),
            [
              AST.fnExpr(["hit"], [
                AST.localVar("hum", null, AST.methodCallExpr(AST.rawExpr("hit.Parent"), "FindFirstChildOfClass", [AST.rawExpr('"Humanoid"')])),
                AST.ifStmt(AST.rawExpr("hum"), [AST.exprStmt(AST.methodCallExpr(AST.rawExpr("hum"), "TakeDamage", [AST.rawExpr(dmg)]))], [])
              ])
            ]
          )
        )
      );
      features.push(`gây ${dmg} sát thương khi chạm`);
    }

    if (entities.hasTeleport) {
      body.push(AST.localVar("dest", null, AST.rawExpr('workspace:WaitForChild("TeleportTarget")')));
      body.push(
        AST.exprStmt(
          AST.callExpr(
            AST.memberExpr(AST.memberExpr(AST.rawExpr(partVar), "Touched"), "Connect"),
            [
              AST.fnExpr(["hit"], [
                AST.localVar("char", null, AST.rawExpr("hit.Parent")),
                AST.localVar("root", null, AST.methodCallExpr(AST.rawExpr("char"), "FindFirstChild", [AST.rawExpr('"HumanoidRootPart"')])),
                AST.ifStmt(AST.rawExpr("root"), [AST.exprStmt(AST.methodCallExpr(AST.rawExpr("char"), "PivotTo", [AST.rawExpr("dest.CFrame + Vector3.new(0, 4, 0)")]))], [])
              ])
            ]
          )
        )
      );
      features.push("dịch chuyển nhân vật tới TeleportTarget khi chạm");
    }

    if (!features.length || features.length === 1) {
      if (entities.hasLoop) {
        body.push(
          AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr(String(repeatCount)), null, [
            AST.assign(
              AST.memberExpr(AST.rawExpr(partVar), "Transparency"),
              AST.binaryExpr("*", AST.binaryExpr("/", AST.rawExpr("i"), AST.rawExpr(String(repeatCount))), AST.rawExpr("0.8")),
              "="
            ),
            AST.exprStmt(AST.callExpr(AST.rawExpr("task.wait"), [AST.rawExpr("0.1")]))
          ])
        );
        features.push(`đổi độ trong suốt qua ${repeatCount} bước`);
      } else if (!entities.wantsCreate) {
        body.push(AST.assign(AST.memberExpr(AST.rawExpr(partVar), "Anchored"), AST.rawExpr("true"), "="));
        features.push("giữ cố định Anchored = true");
      }
    }

    return {
      ast: AST.program(body),
      features,
      suggestedType: entities.wantsCreate ? "LocalScript" : "Script",
      suggestedPlace: entities.wantsCreate ? "StarterPlayerScripts" : "bên trong Part trong Workspace"
    };
  }

  // 3) Leaderstats / Speed / Jump / Table / Function mặc định
  if (entities.hasLeaderstats) {
    const statName = /\b(xu|coin)\b/i.test(intent.lower) ? "Coins" : /\b(điểm|score)\b/i.test(intent.lower) ? "Points" : "Coins";
    const startVal = numbers.length ? String(Math.floor(numbers[0])) : "0";
    body.push(AST.localVar("Players", null, AST.rawExpr('game:GetService("Players")')));
    body.push(
      AST.fnDecl("setupLeaderstats", ["player"], null, [
        AST.localVar("stats", null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"Folder"')])),
        AST.assign(AST.memberExpr(AST.rawExpr("stats"), "Name"), AST.rawExpr('"leaderstats"'), "="),
        AST.assign(AST.memberExpr(AST.rawExpr("stats"), "Parent"), AST.rawExpr("player"), "="),
        AST.localVar("valObj", null, AST.callExpr(AST.rawExpr("Instance.new"), [AST.rawExpr('"IntValue"')])),
        AST.assign(AST.memberExpr(AST.rawExpr("valObj"), "Name"), AST.rawExpr(`"${statName}"`), "="),
        AST.assign(AST.memberExpr(AST.rawExpr("valObj"), "Value"), AST.rawExpr(startVal), "="),
        AST.assign(AST.memberExpr(AST.rawExpr("valObj"), "Parent"), AST.rawExpr("stats"), "="),
        AST.returnStmt([])
      ], true)
    );
    body.push(
      AST.exprStmt(
        AST.callExpr(AST.memberExpr(AST.memberExpr(AST.rawExpr("Players"), "PlayerAdded"), "Connect"), [AST.rawExpr("setupLeaderstats")])
      )
    );
    return {
      ast: AST.program(body),
      features: [`tạo leaderstats với ${statName} khởi đầu ${startVal}`],
      suggestedType: "Script",
      suggestedPlace: "ServerScriptService"
    };
  }

  const fnBody = [AST.localVar("acc", "number", AST.rawExpr("0"))];
  if (entities.hasLoop) {
    fnBody.push(AST.numericFor("i", AST.rawExpr("1"), AST.rawExpr("n"), null, [AST.assign(AST.rawExpr("acc"), AST.rawExpr("i"), "+=")]));
    features.push("cộng dồn qua vòng lặp for");
  } else {
    fnBody.push(AST.assign(AST.rawExpr("acc"), AST.logicalExpr("or", AST.callExpr(AST.rawExpr("tonumber"), [AST.rawExpr("n")]), AST.rawExpr("0")), "+="));
    features.push("chuyển đổi và xử lý tham số đầu vào");
  }
  fnBody.push(AST.returnStmt([AST.rawExpr("acc")]));
  body.push(AST.fnDecl(fnName, ["n: any"], "number", fnBody, true));
  body.push(AST.returnStmt([AST.callExpr(AST.rawExpr(fnName), [AST.rawExpr(String(repeatCount))])]));

  return {
    ast: AST.program(body),
    features,
    suggestedType: "Script",
    suggestedPlace: "ServerScriptService hoặc ModuleScript"
  };
}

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
          fixes.push(`Bổ sung giá trị khởi tạo cho '${node.name}'`);
        }
        out.push(node);
      } else if (node.type === "IfStmt") {
        if (!node.testExpr) {
          node.testExpr = AST.rawExpr("true");
          fixes.push("Bổ sung điều kiện cho khối if");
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
      } else if (node.type === "GenericFor") {
        node.vars = (node.vars || []).map((v, idx) => (v === "_" ? "_" : toIdentifier(v, `v${idx}`)));
        node.body = walkBlock(node.body);
        out.push(node);
      } else if (node.type === "WhileStmt") {
        if (!node.testExpr) {
          node.testExpr = AST.rawExpr("false");
          fixes.push("Bổ sung điều kiện dừng cho while");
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

function emitExpr(expr, indent = 0) {
  if (!expr) return "nil";
  switch (expr.type) {
    case "RawExpr":
      return expr.code;
    case "TableExpr":
      return `{ ${(expr.items || []).map((it) => emitExpr(it, indent)).join(", ")} }`;
    case "MemberExpr":
      return `${emitExpr(expr.objectExpr, indent)}.${expr.property}`;
    case "BinaryExpr": {
      const leftStr = emitExpr(expr.left, indent);
      const rightStr = emitExpr(expr.right, indent);
      if (expr.op === "%") {
        const wrappedLeft = expr.left && expr.left.type === "BinaryExpr" ? `(${leftStr})` : leftStr;
        return `${wrappedLeft} % ${rightStr}`;
      }
      return `${leftStr} ${expr.op} ${rightStr}`;
    }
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
      case "GenericFor": {
        lines.push(`${pad}for ${(stmt.vars || []).join(", ")} in ${emitExpr(stmt.iterExpr, indent)} do`);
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
  if (openers !== closers) errors.push(`Khối mở/đóng lệch (${openers} vs ${closers})`);
  for (const [a, b] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    const ca = (src.match(new RegExp(`\\${a}`, "g")) || []).length;
    const cb = (src.match(new RegExp(`\\${b}`, "g")) || []).length;
    if (ca !== cb) errors.push(`Lệch ngoặc ${a}${b} (${ca} vs ${cb})`);
  }
  return { valid: errors.length === 0, errors, lineCount: src.split("\n").length };
}

function synthesizeLuauCode(rawInput = "") {
  const intent = extractIntentGraph(rawInput);
  const built = buildASTFromIntent(intent);
  const { ast, fixes } = validateAndRepairAST(built.ast);

  let code = emitBlock(ast.body, 0).replace(/(^|\n)(\s*)Local\b/g, "$1$2local");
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
    features: built.features || [],
    suggestedType: built.suggestedType || "Script",
    suggestedPlace: built.suggestedPlace || "ServerScriptService",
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
