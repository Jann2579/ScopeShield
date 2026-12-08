/* ScopeShield Web Worker for local browser inference via Transformers.js */
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm';
const TRANSFORMERS_DIST_BASE = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

let generator = null;
let loadPromise = null;
let activeBackend = null;
let activeDtype = null;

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
      ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
      : (typeof info.progress === 'number' ? Math.min(99, Math.round(info.progress)) : 0);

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
        ? 'Downloading ' + MODEL_ID + ' (' + backendLabel + ' · ' + dtypeLabel + ') — ' + percent + '%'
        : 'Initializing ' + MODEL_ID + ' (' + backendLabel + ' · ' + dtypeLabel + ')...'
    });
  };
}

async function ensureGenerator() {
  if (generator) return generator;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    postProgress({
      phase: 'initializing',
      percent: 2,
      message: 'Loading Transformers.js runtime (v3.8.1)...'
    });

    let transformers;
    try {
      transformers = await import(TRANSFORMERS_URL);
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
      if (typeof crossOriginIsolated !== 'undefined' && !crossOriginIsolated) {
        env.backends.onnx.wasm.numThreads = 1;
      }
    }

    try {
      postProgress({
        phase: 'initializing',
        percent: 5,
        backend: 'wasm',
        dtype: 'q8',
        message: 'Initializing Qwen2.5-0.5B-Instruct on WASM (q8 · ~488 MB)...'
      });
      generator = await pipeline('text-generation', MODEL_ID, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: createProgressTracker('wasm', 'q8')
      });
      activeBackend = 'wasm';
      activeDtype = 'q8';
      postProgress({
        phase: 'ready',
        percent: 100,
        backend: activeBackend,
        dtype: activeDtype,
        message: 'Model ready on WASM (q8).'
      });
      return generator;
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
      const pipe = await ensureGenerator();
      postProgress({
        phase: 'analyzing',
        percent: 96,
        backend: activeBackend,
        dtype: activeDtype,
        message: 'Running local AI extraction (' + activeBackend + ')...'
      });

      const messages = [
        { role: 'system', content: String(msg.systemPrompt || '') },
        { role: 'user', content: String(msg.text || '') }
      ];

      const JSON_PREFILL = '{"projectType":"';
      let output;
      let usedJsonPrefill = false;
      if (pipe.tokenizer && typeof pipe.tokenizer.apply_chat_template === 'function') {
        const promptText = pipe.tokenizer.apply_chat_template(messages, {
          tokenize: false,
          add_generation_prompt: true
        }) + JSON_PREFILL;
        usedJsonPrefill = true;
        output = await pipe(promptText, {
          max_new_tokens: typeof msg.maxNewTokens === 'number' ? msg.maxNewTokens : 550,
          do_sample: false,
          repetition_penalty: 1.05,
          return_full_text: false,
          add_special_tokens: false
        });
      } else {
        output = await pipe(messages, {
          max_new_tokens: typeof msg.maxNewTokens === 'number' ? msg.maxNewTokens : 550,
          do_sample: false,
          repetition_penalty: 1.05,
          return_full_text: false
        });
      }

      let rawText = extractGeneratedText(output);
      if (usedJsonPrefill && rawText) {
        const trimmedRaw = rawText.trim();
        if (trimmedRaw.charAt(0) !== '{') {
          rawText = JSON_PREFILL + rawText;
        }
      }
      console.info('[ScopeShield AI Worker]', activeBackend, activeDtype, 'raw output preview:', String(rawText || '').slice(0, 800));
      self.postMessage({
        type: 'result',
        id: requestId,
        rawText: rawText,
        model: MODEL_ID,
        backend: activeBackend,
        dtype: activeDtype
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
