(function (global) {
  'use strict';

  var MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';
  var TRANSFORMERS_VERSION = '3.8.1';

  var VALID_CATEGORIES = ['Deliverable', 'Feature', 'Date', 'Budget', 'Responsibility', 'Platform'];
  var VALID_PRIORITIES = ['Blocker', 'Important', 'Nice-to-have'];

  var workerInstance = null;
  var requestCounter = 0;

  var SYSTEM_PROMPT = [
    'Extract structured scope JSON from the client request using ONLY these exact top-level keys: projectType, briefSummary, confirmed, unclear, missing, conflicting, questions.',
    'Valid category values: Deliverable, Feature, Date, Budget, Responsibility, Platform.',
    'Valid priority values: Blocker, Important, Nice-to-have.',
    'Every "quote" MUST be copied verbatim word-for-word from the user text. Never invent facts or budgets not in the text. Keep all strings short.',
    '',
    'Example input:',
    'We need a 2-page dental website and booking form before summer. Budget TBD.',
    'Example JSON:',
    '{"projectType":"Website","briefSummary":"2-page dental website with a booking form; timeline and budget need confirmation.","confirmed":[{"category":"Deliverable","text":"2-page dental website","quote":"2-page dental website"},{"category":"Feature","text":"Booking form","quote":"booking form"}],"unclear":[{"quote":"before summer","explanation":"No exact launch date is provided.","question":"What exact launch date do you need?","priority":"Important"}],"missing":[{"topic":"Budget range","why":"Needed to match scope and effort.","priority":"Blocker"}],"conflicting":[],"questions":[{"priority":"Blocker","text":"What is your target budget range?","reason":"Budget is currently TBD."}]}',
    '',
    'Now analyze the user text and reply with ONLY one valid JSON object matching the exact keys above.'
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

  function verifyExactQuote(quoteCandidate, analyzedText) {
    var q = cleanQuoteCandidate(quoteCandidate);
    if (!q || typeof analyzedText !== 'string') {
      return { valid: false, quote: '' };
    }
    if (analyzedText.indexOf(q) !== -1) {
      return { valid: true, quote: q };
    }
    return { valid: false, quote: '' };
  }

  function extractJsonObject(rawOutput) {
    var text = String(rawOutput || '').trim();
    if (!text) {
      throw new Error('Model returned an empty response.');
    }

    // Remove markdown code fences if present
    var fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) {
      text = fenceMatch[1].trim();
    }

    try {
      var direct = JSON.parse(text);
      if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
        return direct;
      }
    } catch (e) {}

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
          var parsed = JSON.parse(slice);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('Parsed JSON is not a valid object.');
          }
          return parsed;
        }
      }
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
      if (!text || !quoteCheck.valid) {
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
      if (!topic) return;
      missing.push({
        id: makeLocalId('m', missing.length),
        topic: topic,
        why: why || 'Important to clarify before quoting or starting work.',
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

    var aiSummary = typeof parsed.briefSummary === 'string' && parsed.briefSummary.trim()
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
        systemPrompt: SYSTEM_PROMPT,
        maxNewTokens: 550
      });
    });
  }

  async function analyzeRequest(rawText, options) {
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

    var workerResult = typeof opts.customRunner === 'function'
      ? await opts.customRunner(analyzedText, { onProgress: opts.onProgress })
      : await analyzeWithWorker(analyzedText, opts);

    var validated = parseAndValidateAiResponse(workerResult.rawText, analyzedText);

    return Object.assign({}, validated, {
      originalText: originalText,
      maskedText: analyzedText,
      masked: shouldMask,
      mode: 'AI Analysis',
      analysisEngine: 'AI Analysis',
      requestedMode: 'AI Analysis',
      fallbackReason: '',
      aiModel: workerResult.model || MODEL_ID,
      backend: workerResult.backend || '',
      dtype: workerResult.dtype || ''
    });
  }

  var api = {
    MODEL_ID: MODEL_ID,
    TRANSFORMERS_VERSION: TRANSFORMERS_VERSION,
    VALID_CATEGORIES: VALID_CATEGORIES,
    VALID_PRIORITIES: VALID_PRIORITIES,
    maskText: maskText,
    verifyExactQuote: verifyExactQuote,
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
