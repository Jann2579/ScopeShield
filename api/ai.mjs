
const UNOROUTER_URL = "https://api.unorouter.com/v1/chat/completions";
const ALLOWED_CATEGORIES = new Set([
  "Deliverable",
  "Feature",
  "Date",
  "Budget",
  "Responsibility",
  "Platform"
]);
const ALLOWED_PRIORITIES = new Set(["Blocker", "Important", "Nice-to-have"]);

function parseRequestBody(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === "string") {
    return JSON.parse(rawBody);
  }
  if (typeof rawBody === "object") {
    return rawBody;
  }
  return {};
}

function extractMessageContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  return "";
}

function parseAiJson(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Invalid JSON from AI provider");
  }
}

function findExactSubstring(sourceText, candidateQuote) {
  const quote = typeof candidateQuote === "string" ? candidateQuote.trim() : "";
  if (!quote) return "";
  const idx = sourceText.toLowerCase().indexOf(quote.toLowerCase());
  if (idx === -1) return "";
  return sourceText.slice(idx, idx + quote.length);
}

function normalizePriority(value, fallback = "Important") {
  return ALLOWED_PRIORITIES.has(value) ? value : fallback;
}

function normalizeAnalysisPayload(parsed, sourceText) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI response must be a JSON object");
  }

  let removedCount = 0;

  const rawConfirmed = Array.isArray(parsed.confirmed) ? parsed.confirmed : [];
  const confirmed = [];
  for (const item of rawConfirmed) {
    if (!item || typeof item !== "object") continue;
    const text = typeof item.text === "string" ? item.text.trim() : "";
    const exactQuote = findExactSubstring(sourceText, item.quote);
    if (!text || !exactQuote) {
      removedCount += 1;
      continue;
    }
    const category = ALLOWED_CATEGORIES.has(item.category)
      ? item.category
      : "Deliverable";
    confirmed.push({
      id: `c${confirmed.length + 1}`,
      category,
      text,
      quote: exactQuote
    });
  }

  const rawUnclear = Array.isArray(parsed.unclear) ? parsed.unclear : [];
  const unclear = [];
  for (const item of rawUnclear) {
    if (!item || typeof item !== "object") continue;
    const exactQuote = findExactSubstring(sourceText, item.quote);
    const explanation =
      typeof item.explanation === "string" ? item.explanation.trim() : "";
    const question =
      typeof item.question === "string" ? item.question.trim() : "";
    if (!exactQuote) {
      removedCount += 1;
      continue;
    }
    unclear.push({
      id: `u${unclear.length + 1}`,
      quote: exactQuote,
      explanation: explanation || "This requirement needs clarification before quoting.",
      question: question || `Could you clarify "${exactQuote}"?`,
      priority: normalizePriority(item.priority, "Important")
    });
  }

  const rawMissing = Array.isArray(parsed.missing) ? parsed.missing : [];
  const missing = [];
  for (const item of rawMissing) {
    if (!item || typeof item !== "object") continue;
    const topic = typeof item.topic === "string" ? item.topic.trim() : "";
    const why = typeof item.why === "string" ? item.why.trim() : "";
    if (!topic) continue;
    missing.push({
      id: `m${missing.length + 1}`,
      topic,
      why: why || "Important to confirm before finalizing project scope.",
      priority: normalizePriority(item.priority, "Important")
    });
  }

  const projectType =
    typeof parsed.projectType === "string" && parsed.projectType.trim()
      ? parsed.projectType.trim().slice(0, 60)
      : "Freelance project";

  return {
    projectType,
    confirmed,
    unclear,
    missing,
    removedNotice: removedCount > 0,
    removedCount
  };
}

export default async function handler(req, res) {
  // Allow only POST requests
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  let body;
  try {
    body = parseRequestBody(req.body);
  } catch {
    return res.status(400).json({
      error: "Invalid JSON request body"
    });
  }

  try {
    const apiKey = (process.env.UNOROUTER_API_KEY || "").trim();
    const model = (process.env.UNOROUTER_MODEL || "").trim();

    if (!apiKey || !model) {
      return res.status(500).json({
        error: "AI environment variables are missing"
      });
    }

    const task = typeof body?.task === "string" ? body.task : "analyze";
    const inputText =
      typeof body?.text === "string"
        ? body.text
        : typeof body?.message === "string"
          ? body.message
          : "";

    if (
      typeof inputText !== "string" ||
      !inputText.trim() ||
      inputText.length > 12000
    ) {
      return res.status(400).json({
        error: "A valid request text is required"
      });
    }

    const systemPrompt =
      task === "chat"
        ? "You are ScopeShield, a professional software requirements analysis assistant. Never invent confirmed requirements. Clearly label assumptions and suggestions."
        : [
            "You are ScopeShield, a requirements analysis assistant. Be concise.",
            "Return ONLY one valid JSON object (no markdown fences) with this exact schema:",
            '{',
            '  "projectType": "short label",',
            '  "confirmed": [{ "category": "Deliverable|Feature|Date|Budget|Responsibility|Platform", "text": "concise stated requirement", "quote": "exact verbatim substring from input" }],',
            '  "unclear": [{ "quote": "exact verbatim substring from input", "explanation": "why ambiguous", "question": "question for client", "priority": "Blocker|Important|Nice-to-have" }],',
            '  "missing": [{ "topic": "missing detail", "why": "why it matters", "priority": "Blocker|Important|Nice-to-have" }]',
            '}',
            "Rules: Never invent confirmed items. Every quote in confirmed and unclear MUST be an exact substring from input. Keep [EMAIL]/[PHONE]/[LINK] masked."
          ].join("\n");

    const requestPayload = JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: inputText }
      ],
      temperature: 0.1,
      max_tokens: 1500,
      reasoning_effort: "low",
      chat_template_kwargs: { enable_thinking: false }
    });

    async function callUnoRouter() {
  const controller = new AbortController();
  const startedAt = Date.now();

  const timeoutId = setTimeout(() => {
    console.error("UnoRouter request timed out after 120 seconds");
    controller.abort();
  }, 120000);

  try {
    const response = await fetch(UNOROUTER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: requestPayload,
      signal: controller.signal
    });

    console.log(
      "UnoRouter response received in:",
      Date.now() - startedAt,
      "ms"
    );

    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

    let response = await callUnoRouter();
    if (response.status === 502 || response.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      response = await callUnoRouter();
    }

    const rawResponseText = await response.text();
    let data = null;
    if (rawResponseText) {
      try {
        data = JSON.parse(rawResponseText);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const providerMsg =
        data?.error?.message || data?.message || `HTTP ${response.status}`;
      console.error("UnoRouter request failed:", response.status, providerMsg);

      return res.status(502).json({
        error: "The AI provider could not complete the request."
      });
    }

    const content = extractMessageContent(data);
    if (!content.trim()) {
      console.error("UnoRouter returned empty content");
      return res.status(502).json({
        error: "The AI provider returned an empty response."
      });
    }

    if (task === "chat") {
      return res.status(200).json({
        success: true,
        reply: content
      });
    }

    let parsed;
    try {
      parsed = parseAiJson(content);
    } catch (parseErr) {
      console.error("UnoRouter JSON parse error:", parseErr.message);
      return res.status(502).json({
        error: "The AI provider returned an unreadable response."
      });
    }

    const normalized = normalizeAnalysisPayload(parsed, inputText);
    return res.status(200).json({
      success: true,
      mode: "AI on",
      ...normalized
    });
  } catch (error) {
    const isTimeout = error?.name === "AbortError";
    const causeInfo = error?.cause
      ? `${error.cause.code || ""} ${error.cause.message || ""}`.trim()
      : "";
    console.error(
      "AI backend error:",
      isTimeout ? "Upstream request timed out" : error.message,
      causeInfo ? `(cause: ${causeInfo})` : ""
    );

    return res.status(isTimeout ? 504 : 500).json({
      error: isTimeout
        ? "The AI provider took too long to respond."
        : "Internal AI service error"
    });
  }
}
