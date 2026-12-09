(function (global) {
  'use strict';

  var MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';
  var TRANSFORMERS_VERSION = '3.8.1';

  var VALID_CATEGORIES = ['Deliverable', 'Feature', 'Date', 'Budget', 'Responsibility', 'Platform'];
  var VALID_PRIORITIES = ['Blocker', 'Important', 'Nice-to-have'];

  var workerInstance = null;
  var requestCounter = 0;

  var SYSTEM_PROMPT = [
    'Extract scope JSON from the user text with ONLY these exact keys:',
    '{"projectType":"type label","briefSummary":"1 sentence summary","confirmed":[{"category":"Deliverable|Feature|Date|Budget|Responsibility|Platform","text":"short requirement","quote":"verbatim substring copied from user text"}],"unclear":[{"quote":"verbatim substring copied from user text","explanation":"why unclear","question":"clarifying question","priority":"Blocker|Important|Nice-to-have"}],"missing":[{"topic":"missing topic","why":"why needed","priority":"Blocker|Important|Nice-to-have"}]}',
    'Rules: Valid JSON only. Max 3 items per list. Every "quote" MUST appear word-for-word inside the user text. Never invent requirements.'
  ].join('\n');

  var RETRY_PROMPT = [
    'Reply ONLY with valid JSON using keys projectType, briefSummary, confirmed, unclear, missing (max 2 items per list).',
    'confirmed item keys: category (Deliverable, Feature, Date, Budget, Responsibility, or Platform), text, quote (verbatim from user text).',
    'unclear item keys: quote (verbatim from user text), explanation, question, priority (Blocker, Important, or Nice-to-have).',
    'missing item keys: topic, why, priority (Blocker, Important, or Nice-to-have).'
  ].join('\n');

  function maskText(raw) {
    return String(raw || '')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
      .replace(/(\+?\d[\d\s\-()]{6,}\d)/g, '[PHONE]')
      .replace(/https?:\/\/[^\s]+/gi, '[LINK]');
  }

  function normalizeCategory(rawCat) {
    var s = String(rawCat || '').trim().toLowerCase();
    for (var i = 0; i < VALID_CATEGORIES.length; i++) {
      if (VALID_CATEGORIES[i].toLowerCase() === s) {
        return VALID_CATEGORIES[i];
      }
    }
    return null;
  }

  function normalizePriority(rawPrio) {
    var s = String(rawPrio || '').trim().toLowerCase().replace(/\s+/g, '-');
    if (s === 'blocker' || s === 'high') return 'Blocker';
    if (s === 'important' || s === 'medium') return 'Important';
    if (s === 'nice-to-have' || s === 'nicetohave' || s === 'low') return 'Nice-to-have';
    return null;
  }

  function cleanQuoteCandidate(rawQuote) {
    if (typeof rawQuote !== 'string') return '';
    return rawQuote.trim().replace(/^["'\u201c\u201d\u2018\u2019]+|["'\u201c\u201d\u2018\u2019]+$/g, '').trim();
  }

  function isPlaceholderValue(str) {
    var s = String(str || '').trim().toLowerCase();
    return s === '...' || s === 'exact substring' || s === 'placeholder';
  }

  function verifyExactQuote(quoteCandidate, analyzedText) {
    var q = cleanQuoteCandidate(quoteCandidate);
    if (!q || isPlaceholderValue(q) || typeof analyzedText !== 'string') {
      return { valid: false, quote: '' };
    }
    if (analyzedText.indexOf(q) !== -1) {
      return { valid: true, quote: q };
    }
    return { valid: false, quote: '' };
  }

  function stripCodeFences(rawText) {
    var text = String(rawText || '').trim();
    var closedFence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (closedFence && closedFence[1]) {
      return closedFence[1].trim();
    }
    // Handle unclosed opening fence when output stopped before closing ```
    var openFence = text.match(/^```(?:json)?\s*([\s\S]*)$/i);
    if (openFence && openFence[1]) {
      return openFence[1].trim();
    }
    return text;
  }

  // Repairs unquoted object keys and trailing commas outside double-quoted JSON strings.
  function repairJsonSyntax(jsonText) {
    var src = String(jsonText || '');
    var out = '';
    var i = 0;
    var n = src.length;

    function skipWs(idx) {
      while (idx < n && /\s/.test(src.charAt(idx))) idx += 1;
      return idx;
    }

    while (i < n) {
      var ch = src.charAt(i);
      if (ch === '"') {
        out += ch;
        i += 1;
        while (i < n) {
          var sc = src.charAt(i);
          out += sc;
          if (sc === '\\' && i + 1 < n) {
            i += 1;
            out += src.charAt(i);
          } else if (sc === '"') {
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }

      // Strip trailing comma before } or ], otherwise emit delimiter and quote bare object keys
      if (ch === '{' || ch === ',') {
        if (ch === ',') {
          var nextNonWs = skipWs(i + 1);
          if (nextNonWs < n && (src.charAt(nextNonWs) === '}' || src.charAt(nextNonWs) === ']')) {
            i += 1;
            continue;
          }
        }
        out += ch;
        i += 1;
        var wsStart = i;
        i = skipWs(i);
        out += src.slice(wsStart, i);
        if (i < n && /[A-Za-z_$]/.test(src.charAt(i))) {
          var keyStart = i;
          while (i < n && /[A-Za-z0-9_$-]/.test(src.charAt(i))) i += 1;
          var keyName = src.slice(keyStart, i);
          var afterKey = skipWs(i);
          if (afterKey < n && src.charAt(afterKey) === ':') {
            out += '"' + keyName + '"' + src.slice(i, afterKey) + ':';
            i = afterKey + 1;
          } else {
            out += keyName;
          }
        }
        continue;
      }

      out += ch;
      i += 1;
    }

    return out;
  }

  function tryParseObject(candidateText) {
    if (!candidateText) return null;
    try {
      var direct = JSON.parse(candidateText);
      if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
    } catch (e) {}
    try {
      var repaired = repairJsonSyntax(candidateText);
      var parsed = JSON.parse(repaired);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (e2) {}
    return null;
  }

  // Safely rolls back an incomplete/truncated JSON object to its last complete entry and closes open brackets.
  function repairTruncatedJson(sliceFromOpenBrace) {
    var src = String(sliceFromOpenBrace || '');
    if (src.charAt(0) !== '{') return null;

    var stack = [];
    var inString = false;
    var escaped = false;
    var checkpoints = [];

    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
          if (stack.length > 0 && stack[stack.length - 1] === '[') {
            checkpoints.push({ endIdx: i + 1, openStack: stack.slice() });
          } else if (stack.length > 0 && stack[stack.length - 1] === '{') {
            // If this closing quote finished a value (not a key followed by ':'), record checkpoint
            var after = i + 1;
            while (after < src.length && /\s/.test(src.charAt(after))) after += 1;
            if (after < src.length && (src.charAt(after) === ',' || src.charAt(after) === '}')) {
              checkpoints.push({ endIdx: i + 1, openStack: stack.slice() });
            }
          }
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{' || ch === '[') {
        stack.push(ch);
      } else if (ch === '}' || ch === ']') {
        if (stack.length === 0) break;
        stack.pop();
        if (stack.length === 0) {
          var balancedObj = tryParseObject(src.slice(0, i + 1));
          if (balancedObj) return balancedObj;
          break;
        }
        checkpoints.push({ endIdx: i + 1, openStack: stack.slice() });
      }
    }

    for (var c = checkpoints.length - 1; c >= 0; c--) {
      var cp = checkpoints[c];
      var prefix = src.slice(0, cp.endIdx).replace(/,\s*$/, '');
      var suffix = '';
      for (var s = cp.openStack.length - 1; s >= 0; s--) {
        suffix += cp.openStack[s] === '{' ? '}' : ']';
      }
      var parsed = tryParseObject(prefix + suffix);
      if (parsed) return parsed;
    }

    return null;
  }

  function extractJsonObject(rawOutput) {
    var text = stripCodeFences(rawOutput);
    if (!text) {
      throw new Error('Model returned an empty response.');
    }

    var directObj = tryParseObject(text);
    if (directObj) return directObj;

    // Locate first balanced JSON object while ignoring braces inside strings
    var start = text.indexOf('{');
    if (start === -1) {
      throw new Error('Model output did not contain a JSON object. Preview: ' + text.slice(0, 140));
    }

    var depth = 0;
    var inString = false;
    var escaped = false;
    for (var i = start; i < text.length; i++) {
      var ch = text.charAt(i);
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          var slice = text.slice(start, i + 1);
          var parsed = tryParseObject(slice);
          if (parsed) return parsed;
          throw new Error('Parsed JSON is not a valid object.');
        }
      }
    }

    // Attempt safe truncation repair if output cut off mid-JSON before closing braces
    var recovered = repairTruncatedJson(text.slice(start));
    if (recovered) {
      return recovered;
    }

    throw new Error('Malformed JSON object in model output.');
  }

  function makeLocalId(prefix, idx) {
    return prefix + '_' + Date.now().toString(36) + '_' + (idx + 1);
  }

  function parseAndValidateAiResponse(rawOutput, analyzedText) {
    if (typeof analyzedText !== 'string' || !analyzedText.trim()) {
      throw new Error('Analyzed text is empty.');
    }

    var parsed = typeof rawOutput === 'object' && rawOutput !== null && !Array.isArray(rawOutput)
      ? rawOutput
      : extractJsonObject(rawOutput);

    var removedItemsCount = 0;
    var verifiedQuotes = 0;
    var rejectedQuotes = 0;

    var confirmed = [];
    var rawConfirmed = Array.isArray(parsed.confirmed) ? parsed.confirmed : [];
    rawConfirmed.forEach(function (item) {
      if (!item || typeof item !== 'object') {
        removedItemsCount += 1;
        return;
      }
      var text = typeof item.text === 'string' ? item.text.trim() : '';
      var quoteCheck = verifyExactQuote(item.quote, analyzedText);
      if (!text || isPlaceholderValue(text) || !quoteCheck.valid) {
        removedItemsCount += 1;
        if (item.quote !== undefined) rejectedQuotes += 1;
        return;
      }
      var cat = normalizeCategory(item.category);
      if (!cat) {
        removedItemsCount += 1;
        return;
      }
      verifiedQuotes += 1;
      confirmed.push({
        id: makeLocalId('c', confirmed.length),
        category: cat,
        text: text,
        quote: quoteCheck.quote
      });
    });

    var unclear = [];
    var rawUnclear = Array.isArray(parsed.unclear) ? parsed.unclear : [];
    rawUnclear.forEach(function (item) {
      if (!item || typeof item !== 'object') {
        removedItemsCount += 1;
        return;
      }
      var quoteCheck = verifyExactQuote(item.quote, analyzedText);
      var explanation = typeof item.explanation === 'string' ? item.explanation.trim() : '';
      var question = typeof item.question === 'string' ? item.question.trim() : '';
      if (!quoteCheck.valid || (!explanation && !question)) {
        removedItemsCount += 1;
        if (item.quote !== undefined) rejectedQuotes += 1;
        return;
      }
      verifiedQuotes += 1;
      unclear.push({
        id: makeLocalId('u', unclear.length),
        quote: quoteCheck.quote,
        explanation: explanation || 'Needs clarification before confirming scope.',
        question: question || ('Could you clarify "' + quoteCheck.quote + '"?'),
        priority: normalizePriority(item.priority) || 'Important'
      });
    });

    var missing = [];
    var rawMissing = Array.isArray(parsed.missing) ? parsed.missing : [];
    rawMissing.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var topic = typeof item.topic === 'string' ? item.topic.trim() : '';
      var why = typeof item.why === 'string' ? item.why.trim() : '';
      if (!topic || isPlaceholderValue(topic)) return;
      missing.push({
        id: makeLocalId('m', missing.length),
        topic: topic,
        why: (why && !isPlaceholderValue(why)) ? why : 'Important to clarify before quoting or starting work.',
        priority: normalizePriority(item.priority) || 'Important'
      });
    });

    var conflicting = [];
    var rawConflicting = Array.isArray(parsed.conflicting) ? parsed.conflicting : [];
    rawConflicting.forEach(function (item) {
      if (!item || typeof item !== 'object') {
        removedItemsCount += 1;
        return;
      }
      var itemsLabel = typeof item.items === 'string' ? item.items.trim() : '';
      var explanation = typeof item.explanation === 'string' ? item.explanation.trim() : '';
      if (!itemsLabel && !explanation) {
        removedItemsCount += 1;
        return;
      }
      var quoteStr = '';
      if (typeof item.quote === 'string' && item.quote.trim()) {
        var qCheck = verifyExactQuote(item.quote, analyzedText);
        if (!qCheck.valid) {
          removedItemsCount += 1;
          rejectedQuotes += 1;
          return;
        }
        verifiedQuotes += 1;
        quoteStr = qCheck.quote;
      }
      conflicting.push({
        id: makeLocalId('cf', conflicting.length),
        items: itemsLabel || 'Conflicting requirements',
        explanation: explanation || 'Two parts of the request may conflict.',
        quote: quoteStr
      });
    });

    var rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    var questions = [];
    rawQuestions.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var text = typeof item.text === 'string' ? item.text.trim() : '';
      if (!text) return;
      questions.push({
        id: makeLocalId('q', questions.length),
        priority: normalizePriority(item.priority) || 'Important',
        text: text,
        reason: typeof item.reason === 'string' && item.reason.trim()
          ? item.reason.trim()
          : 'Helps clarify scope before agreeing deliverables.',
        origin: 'ai',
        custom: false
      });
    });

    // Ensure every remaining missing/unclear item also has a follow-up question linked if AI didn't supply any
    if (questions.length > 0) {
      var usedSources = {};
      questions.forEach(function (q) {
        var qLower = q.text.toLowerCase();
        for (var i = 0; i < missing.length; i++) {
          var m = missing[i];
          if (!usedSources['m:' + m.id] && m.topic && qLower.indexOf(m.topic.toLowerCase().split(/\s+/)[0]) !== -1) {
            q.sourceId = m.id;
            q.sourceType = 'missing';
            q.origin = 'ai';
            usedSources['m:' + m.id] = true;
            return;
          }
        }
        for (var j = 0; j < unclear.length; j++) {
          var u = unclear[j];
          if (!usedSources['u:' + u.id] && (qLower === (u.question || '').toLowerCase() || (u.quote && qLower.indexOf(u.quote.toLowerCase().split(/\s+/)[0]) !== -1))) {
            q.sourceId = u.id;
            q.sourceType = 'unclear';
            q.origin = 'ai';
            usedSources['u:' + u.id] = true;
            return;
          }
        }
      });
    }

    if (!confirmed.length && !unclear.length && !missing.length && !conflicting.length) {
      throw new Error('AI response contained no valid verified requirements.');
    }

    var projectType = typeof parsed.projectType === 'string' && parsed.projectType.trim()
      ? parsed.projectType.trim().slice(0, 60)
      : 'Freelance project';

    var aiSummary = (typeof parsed.briefSummary === 'string' && parsed.briefSummary.trim() && !isPlaceholderValue(parsed.briefSummary))
      ? parsed.briefSummary.trim()
      : '';

    return {
      projectType: projectType,
      aiSummary: aiSummary,
      briefSummary: aiSummary,
      confirmed: confirmed,
      unclear: unclear,
      missing: missing,
      conflicting: conflicting,
      questions: questions,
      removedNotice: removedItemsCount > 0,
      removedItemsCount: removedItemsCount,
      quoteVerification: {
        verified: verifiedQuotes,
        total: verifiedQuotes + rejectedQuotes,
        rejected: rejectedQuotes
      },
      selectedItemId: confirmed[0] ? confirmed[0].id : (unclear[0] ? unclear[0].id : null)
    };
  }

  function checkSupport() {
    if (typeof Worker === 'undefined') {
      return { supported: false, reason: 'Web Workers are not supported in this browser.' };
    }
    if (typeof WebAssembly === 'undefined') {
      return { supported: false, reason: 'WebAssembly is not supported on this device.' };
    }
    if (global.location && global.location.protocol === 'file:') {
      return { supported: false, reason: 'Local AI requires serving ScopeShield over http://localhost rather than file://.' };
    }
    return { supported: true };
  }

  function resolveWorkerUrl(customUrl) {
    if (customUrl) return customUrl;
    return '../aiWorker.js';
  }

  function getOrCreateWorker(workerUrl) {
    if (!workerInstance) {
      workerInstance = new Worker(resolveWorkerUrl(workerUrl), { type: 'module' });
    }
    return workerInstance;
  }

  function resetWorker() {
    if (workerInstance) {
      try { workerInstance.terminate(); } catch (e) {}
      workerInstance = null;
    }
  }

  function analyzeWithWorker(textToAnalyze, options) {
    var opts = options || {};
    var support = checkSupport();
    if (!support.supported) {
      return Promise.reject(new Error(support.reason));
    }

    return new Promise(function (resolve, reject) {
      var worker;
      try {
        worker = getOrCreateWorker(opts.workerUrl);
      } catch (err) {
        reject(new Error('Unable to start AI Web Worker: ' + (err && err.message ? err.message : 'unknown error')));
        return;
      }

      var reqId = 'ai_' + (++requestCounter) + '_' + Date.now();
      var settled = false;
      var timeoutMs = typeof opts.timeoutMs === 'number' ? opts.timeoutMs : 240000;
      var inactivityTimer = null;

      function armTimer(ms) {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(function () {
          cleanup();
          resetWorker();
          reject(new Error('AI model timed out while processing.'));
        }, ms);
      }

      function cleanup() {
        settled = true;
        if (inactivityTimer) clearTimeout(inactivityTimer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
      }

      function onMessage(event) {
        if (settled) return;
        var msg = event && event.data ? event.data : {};

        if (msg.type === 'progress') {
          // Extend timeout while active file downloads or generation progress are streaming
          armTimer(msg.phase === 'downloading' ? 180000 : timeoutMs);
          if (typeof opts.onProgress === 'function') {
            opts.onProgress(msg);
          }
          return;
        }

        if (msg.id && msg.id !== reqId) return;

        if (msg.type === 'result') {
          cleanup();
          resolve(msg);
          return;
        }

        if (msg.type === 'error') {
          cleanup();
          reject(new Error(msg.message || 'AI worker error.'));
        }
      }

      function onError(errEvent) {
        if (settled) return;
        cleanup();
        resetWorker();
        reject(new Error((errEvent && errEvent.message) || 'AI Web Worker failed to load or execute.'));
      }

      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      armTimer(180000);

      worker.postMessage({
        type: 'analyze',
        id: reqId,
        text: textToAnalyze,
        systemPrompt: opts.systemPrompt || SYSTEM_PROMPT,
        maxNewTokens: typeof opts.maxNewTokens === 'number' ? opts.maxNewTokens : 180,
        useJsonPrefill: opts.useJsonPrefill !== false
      });
    });
  }

  async function runSingleAttempt(analyzedText, opts, systemPrompt, maxNewTokens) {
    var workerResult = typeof opts.customRunner === 'function'
      ? await opts.customRunner(analyzedText, {
        onProgress: opts.onProgress,
        systemPrompt: systemPrompt,
        maxNewTokens: maxNewTokens
      })
      : await analyzeWithWorker(analyzedText, Object.assign({}, opts, {
        systemPrompt: systemPrompt,
        maxNewTokens: maxNewTokens
      }));

    if (typeof opts.onProgress === 'function') {
      opts.onProgress({
        phase: 'parsing',
        percent: 96,
        backend: workerResult.backend || 'wasm',
        dtype: workerResult.dtype || 'q8',
        message: 'Validating JSON structure & verifying exact quotes...'
      });
    }

    var parseStartedAt = Date.now();
    var validated = parseAndValidateAiResponse(workerResult.rawText, analyzedText);
    var parseDurationMs = Date.now() - parseStartedAt;
    return {
      workerResult: workerResult,
      validated: validated,
      parseDurationMs: parseDurationMs
    };
  }

  async function analyzeRequest(rawText, options) {
    var totalStartedAt = Date.now();
    var opts = options || {};
    var originalText = String(rawText || '');
    var shouldMask = opts.masked !== false;
    var analyzedText = shouldMask ? maskText(originalText) : originalText;

    if (!analyzedText.trim()) {
      throw new Error('Request text is empty.');
    }

    if (opts.forceFailureMessage) {
      throw new Error(opts.forceFailureMessage);
    }

    var firstMaxTokens = typeof opts.maxNewTokens === 'number' ? opts.maxNewTokens : 180;
    var attempts = 1;
    var outcome;
    var firstAttemptInferMs = 0;
    var retryInferMs = 0;
    var initDurationMs = 0;

    try {
      outcome = await runSingleAttempt(analyzedText, opts, opts.systemPrompt || SYSTEM_PROMPT, firstMaxTokens);
      initDurationMs = Number(outcome.workerResult.initDurationMs) || 0;
      firstAttemptInferMs = Number(outcome.workerResult.inferenceDurationMs) || 0;
    } catch (firstErr) {
      var errMsg = firstErr && firstErr.message ? firstErr.message : '';
      var isOutputValidationError = /JSON|empty response|no valid verified requirements/i.test(errMsg);
      if (opts.disableRetry || !isOutputValidationError) {
        throw firstErr;
      }

      attempts = 2;
      if (typeof opts.onProgress === 'function') {
        opts.onProgress({
          phase: 'analyzing',
          percent: 82,
          message: 'Retrying once with compact schema prompt...'
        });
      }
      var retryStartedAt = Date.now();
      outcome = await runSingleAttempt(analyzedText, opts, RETRY_PROMPT, 150);
      retryInferMs = Number(outcome.workerResult.inferenceDurationMs) || (Date.now() - retryStartedAt);
    }

    var wr = outcome.workerResult;
    var totalDurationMs = Date.now() - totalStartedAt;

    return Object.assign({}, outcome.validated, {
      originalText: originalText,
      maskedText: analyzedText,
      masked: shouldMask,
      mode: 'AI Analysis',
      analysisEngine: 'AI Analysis',
      requestedMode: 'AI Analysis',
      fallbackReason: '',
      aiModel: wr.model || MODEL_ID,
      backend: wr.backend || '',
      dtype: wr.dtype || '',
      aiTimings: {
        initDurationMs: initDurationMs || (Number(wr.initDurationMs) || 0),
        inferenceDurationMs: firstAttemptInferMs || (Number(wr.inferenceDurationMs) || 0),
        retryInferenceDurationMs: retryInferMs,
        parseDurationMs: outcome.parseDurationMs,
        totalDurationMs: totalDurationMs,
        tokensGenerated: Number(wr.tokensGenerated) || 0,
        attempts: attempts,
        pipelineReused: Boolean(wr.pipelineReused)
      }
    });
  }

  var api = {
    MODEL_ID: MODEL_ID,
    TRANSFORMERS_VERSION: TRANSFORMERS_VERSION,
    VALID_CATEGORIES: VALID_CATEGORIES,
    VALID_PRIORITIES: VALID_PRIORITIES,
    maskText: maskText,
    verifyExactQuote: verifyExactQuote,
    repairJsonSyntax: repairJsonSyntax,
    repairTruncatedJson: repairTruncatedJson,
    extractJsonObject: extractJsonObject,
    parseAndValidateAiResponse: parseAndValidateAiResponse,
    checkSupport: checkSupport,
    resetWorker: resetWorker,
    analyzeRequest: analyzeRequest
  };

  if (global) {
    global.ScopeShieldAIAnalyzer = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
