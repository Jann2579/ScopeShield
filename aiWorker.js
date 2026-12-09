/* ScopeShield Web Worker for local browser inference via Transformers.js */
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';
const TRANSFORMERS_DIST_BASE = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

let generator = null;
let loadPromise = null;
let transformersModule = null;
let activeBackend = null;
let activeDtype = null;
let lastInitDurationMs = 0;

function postProgress(payload) {
  self.postMessage(Object.assign({ type: 'progress', model: MODEL_ID }, payload));
}

async function detectWebGpu() {
  if (typeof navigator === 'undefined' || !navigator.gpu || typeof navigator.gpu.requestAdapter !== 'function') {
    return false;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch (e) {
    return false;
  }
}

function createProgressTracker(backendLabel, dtypeLabel) {
  const files = new Map();
  let lastEmitAt = 0;

  return function onProgress(info) {
    if (!info || typeof info !== 'object') return;
    const fileKey = info.file || info.name || 'model';

    if (info.status === 'initiate' || info.status === 'download' || info.status === 'progress') {
      const prev = files.get(fileKey) || { loaded: 0, total: 0 };
      const total = typeof info.total === 'number' && info.total > 0 ? info.total : prev.total;
      let loaded = prev.loaded;
      if (typeof info.loaded === 'number' && info.loaded >= 0) {
        loaded = info.loaded;
      } else if (typeof info.progress === 'number' && total > 0) {
        loaded = Math.round((info.progress / 100) * total);
      }
      files.set(fileKey, { loaded, total });
    } else if (info.status === 'done') {
      const prev = files.get(fileKey) || { loaded: 0, total: 0 };
      const finalSize = prev.total || prev.loaded || 1;
      files.set(fileKey, { loaded: finalSize, total: finalSize });
    }

    let totalBytes = 0;
    let loadedBytes = 0;
    files.forEach((entry) => {
      if (entry.total > 0) {
        totalBytes += entry.total;
        loadedBytes += Math.min(entry.loaded, entry.total);
      }
    });

    const now = Date.now();
    if (info.status === 'progress' && now - lastEmitAt < 180) {
      return;
    }
    lastEmitAt = now;

    const percent = totalBytes > 0
      ? 10 + Math.min(58, Math.round((loadedBytes / totalBytes) * 58))
      : (typeof info.progress === 'number' ? 10 + Math.min(58, Math.round(info.progress * 0.58)) : 10);

    postProgress({
      phase: 'downloading',
      status: info.status || 'progress',
      file: fileKey,
      loaded: loadedBytes,
      total: totalBytes,
      percent: percent,
      backend: backendLabel,
      dtype: dtypeLabel,
      message: totalBytes > 0
        ? 'Downloading ' + MODEL_ID + ' (' + backendLabel + ' · ' + dtypeLabel + ') — ' + Math.round((loadedBytes / totalBytes) * 100) + '%'
        : 'Loading ' + MODEL_ID + ' (' + backendLabel + ' · ' + dtypeLabel + ')...'
    });
  };
}

async function ensureGenerator() {
  if (generator) return { pipe: generator, reused: true, initDurationMs: 0 };
  if (loadPromise) return loadPromise;

  const initStartedAt = Date.now();
  loadPromise = (async () => {
    postProgress({
      phase: 'initializing',
      percent: 4,
      message: 'Loading Transformers.js runtime (v3.8.1)...'
    });

    let transformers;
    try {
      transformers = await import(TRANSFORMERS_URL);
      transformersModule = transformers;
    } catch (importErr) {
      const offlineHint = (typeof navigator !== 'undefined' && navigator.onLine === false)
        ? ' Browser appears offline.'
        : '';
      throw new Error('Could not load Transformers.js library from CDN.' + offlineHint + ' (' + (importErr && importErr.message ? importErr.message : 'import failed') + ')');
    }

    const pipeline = transformers.pipeline;
    const env = transformers.env;
    if (typeof pipeline !== 'function' || !env) {
      throw new Error('Transformers.js runtime did not expose pipeline API.');
    }

    env.allowLocalModels = false;
    env.useBrowserCache = true;
    if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
      env.backends.onnx.wasm.wasmPaths = TRANSFORMERS_DIST_BASE;
      env.backends.onnx.wasm.proxy = false;
      if (typeof crossOriginIsolated !== 'undefined' && !crossOriginIsolated) {
        env.backends.onnx.wasm.numThreads = 1;
      }
    }

    try {
      postProgress({
        phase: 'initializing',
        percent: 8,
        backend: 'wasm',
        dtype: 'q8',
        message: 'Initializing Qwen2.5-0.5B-Instruct WASM session (q8)...'
      });
      generator = await pipeline('text-generation', MODEL_ID, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: createProgressTracker('wasm', 'q8')
      });
      activeBackend = 'wasm';
      activeDtype = 'q8';
      lastInitDurationMs = Date.now() - initStartedAt;
      postProgress({
        phase: 'ready',
        percent: 70,
        backend: activeBackend,
        dtype: activeDtype,
        initDurationMs: lastInitDurationMs,
        message: 'Model initialized on WASM (q8) in ' + (lastInitDurationMs / 1000).toFixed(1) + 's.'
      });
      return { pipe: generator, reused: false, initDurationMs: lastInitDurationMs };
    } catch (wasmErr) {
      const offlineNote = (typeof navigator !== 'undefined' && navigator.onLine === false)
        ? ' Device is offline and model is not cached locally.'
        : '';
      throw new Error('Model initialization failed on this device.' + offlineNote + ' (' + (wasmErr && wasmErr.message ? wasmErr.message : 'WASM error') + ')');
    }
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    generator = null;
    throw err;
  }
}

function extractGeneratedText(result) {
  if (!Array.isArray(result) || !result.length) return '';
  const gen = result[0] ? result[0].generated_text : '';
  if (typeof gen === 'string') return gen;
  if (Array.isArray(gen) && gen.length) {
    const last = gen[gen.length - 1];
    if (last && typeof last.content === 'string') return last.content;
    return String(last || '');
  }
  return '';
}

self.onmessage = async function (event) {
  const msg = event && event.data ? event.data : {};
  const requestId = msg.id || null;

  if (msg.type === 'init') {
    try {
      await ensureGenerator();
      self.postMessage({
        type: 'init-complete',
        id: requestId,
        model: MODEL_ID,
        backend: activeBackend,
        dtype: activeDtype
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: requestId,
        phase: 'init',
        message: err && err.message ? err.message : 'Failed to initialize AI model.'
      });
    }
    return;
  }

  if (msg.type === 'analyze') {
    try {
      const initRes = await ensureGenerator();
      const pipe = initRes.pipe;
      const maxNewTokens = typeof msg.maxNewTokens === 'number' ? msg.maxNewTokens : 180;
      const inferStartedAt = Date.now();
      let tokensGenerated = 0;
      let lastTokenEmitAt = 0;

      postProgress({
        phase: 'analyzing',
        percent: 72,
        backend: activeBackend,
        dtype: activeDtype,
        reused: initRes.reused,
        tokensGenerated: 0,
        maxNewTokens: maxNewTokens,
        message: 'Running local inference (' + activeBackend + ' · ' + (initRes.reused ? 'cached session' : 'fresh session') + ')...'
      });

      const messages = [
        { role: 'system', content: String(msg.systemPrompt || '') },
        { role: 'user', content: String(msg.text || '') }
      ];

      let streamer = null;
      if (transformersModule && typeof transformersModule.TextStreamer === 'function' && pipe.tokenizer) {
        streamer = new transformersModule.TextStreamer(pipe.tokenizer, {
          skip_prompt: true,
          skip_special_tokens: true,
          callback_function: function () {},
          token_callback_function: function (toks) {
            tokensGenerated += Array.isArray(toks) ? toks.length : 1;
            const now = Date.now();
            if (now - lastTokenEmitAt >= 450) {
              lastTokenEmitAt = now;
              const elapsedSec = ((now - inferStartedAt) / 1000).toFixed(0);
              const pct = Math.min(94, 72 + Math.round((tokensGenerated / maxNewTokens) * 22));
              postProgress({
                phase: 'analyzing',
                percent: pct,
                backend: activeBackend,
                dtype: activeDtype,
                tokensGenerated: tokensGenerated,
                maxNewTokens: maxNewTokens,
                elapsedMs: now - inferStartedAt,
                message: 'Generating local JSON (' + tokensGenerated + '/' + maxNewTokens + ' tokens · ' + elapsedSec + 's)...'
              });
            }
          }
        });
      }

      const JSON_PREFILL = '{"projectType":"';
      let output;
      let usedJsonPrefill = false;
      const usePrefill = msg.useJsonPrefill !== false && pipe.tokenizer && typeof pipe.tokenizer.apply_chat_template === 'function';
      if (usePrefill) {
        const promptText = pipe.tokenizer.apply_chat_template(messages, {
          tokenize: false,
          add_generation_prompt: true
        }) + JSON_PREFILL;
        usedJsonPrefill = true;
        const genOpts = {
          max_new_tokens: maxNewTokens,
          do_sample: false,
          repetition_penalty: typeof msg.repetitionPenalty === 'number' ? msg.repetitionPenalty : 1.1,
          return_full_text: false,
          add_special_tokens: false
        };
        if (streamer) genOpts.streamer = streamer;
        output = await pipe(promptText, genOpts);
      } else {
        const genOpts = {
          max_new_tokens: maxNewTokens,
          do_sample: false,
          repetition_penalty: typeof msg.repetitionPenalty === 'number' ? msg.repetitionPenalty : 1.1,
          return_full_text: false
        };
        if (streamer) genOpts.streamer = streamer;
        output = await pipe(messages, genOpts);
      }

      const inferenceDurationMs = Date.now() - inferStartedAt;
      let rawText = extractGeneratedText(output);
      if (usedJsonPrefill && rawText) {
        const trimmedRaw = rawText.trim();
        if (trimmedRaw.indexOf('{') !== 0 && trimmedRaw.indexOf('```') !== 0) {
          rawText = JSON_PREFILL + rawText;
        }
      }
      console.info(
        '[ScopeShield AI Worker]',
        activeBackend,
        activeDtype,
        'initMs=' + initRes.initDurationMs,
        'inferMs=' + inferenceDurationMs,
        'tokens=' + tokensGenerated,
        'reused=' + initRes.reused,
        'raw output preview:',
        String(rawText || '').slice(0, 800)
      );
      self.postMessage({
        type: 'result',
        id: requestId,
        rawText: rawText,
        model: MODEL_ID,
        backend: activeBackend,
        dtype: activeDtype,
        initDurationMs: initRes.initDurationMs,
        inferenceDurationMs: inferenceDurationMs,
        tokensGenerated: tokensGenerated,
        pipelineReused: initRes.reused
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: requestId,
        phase: 'analyze',
        message: err && err.message ? err.message : 'AI inference failed.'
      });
    }
  }
};
