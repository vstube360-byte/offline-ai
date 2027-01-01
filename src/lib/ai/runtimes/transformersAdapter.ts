import type {
  ActiveModelStatus,
  BackendId,
  ModelRuntimeVariant,
  RuntimeCapabilities,
} from '../../../types.ts';
import type { FormattedChatMessage } from '../contextManager.ts';
import { LocalAIError, normalizeAIError } from '../errorHandler.ts';
import type {
  GenerateOptions,
  GenerateResult,
  InferenceAdapter,
  InitializeAdapterConfig,
} from './types.ts';

interface WorkerResponse {
  type: 'progress' | 'ready' | 'token' | 'done' | 'unloaded' | 'error';
  requestId?: string;
  phase?: 'downloading' | 'loading';
  progress?: number;
  text?: string;
  delta?: string;
  loadedBytes?: number;
  totalBytes?: number | null;
  initTimeMs?: number;
  stopped?: boolean;
  metrics?: {
    timeToFirstTokenMs?: number;
    totalTimeMs?: number;
    outputTokens?: number;
    tokensPerSecond?: number;
    finishReason?: 'stop' | 'length' | 'abort';
  };
  message?: string;
}

export class TransformersJSAdapter implements InferenceAdapter {
  readonly runtimeId = 'transformers' as const;
  private worker: Worker | null = null;
  private status: ActiveModelStatus = {
    modelId: null,
    runtime: 'transformers',
    backend: null,
    state: 'not-downloaded',
    progress: 0,
    progressText: '',
    initTimeMs: null,
    errorMessage: null,
    usingWorker: false,
  };
  private reqCounter = 0;

  getCapabilities(): RuntimeCapabilities {
    const backends: BackendId[] = [];
    if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
      backends.push('webgpu');
    }
    if (typeof WebAssembly === 'object') {
      backends.push('wasm');
    }
    return {
      runtime: 'transformers',
      available: backends.length > 0,
      backends,
      supportsStreaming: true,
      supportsStop: true,
      supportsWorker: typeof Worker !== 'undefined',
      supportsChatTemplate: true,
      supportsCacheInspection: typeof caches !== 'undefined',
      supportedParams: {
        systemPrompt: true,
        temperature: true,
        topP: true,
        topK: true,
        maxNewTokens: true,
        repetitionPenalty: true,
        contextLength: true,
      },
      limitations: [
        'WASM CPU backend works without WebGPU but runs noticeably slower on iPad.',
        'Multi-threaded WASM requires COOP/COEP cross-origin isolation headers.',
        'Model cache inspection uses Cache API matching the Hugging Face repo ID.',
      ],
    };
  }

  getStatus(): ActiveModelStatus {
    return { ...this.status };
  }

  async hasModelInCache(variant: ModelRuntimeVariant): Promise<boolean | null> {
    if (typeof caches === 'undefined') return null;
    try {
      const cacheNames = await caches.keys();
      if (!cacheNames.includes('transformers-cache')) {
        return false;
      }
      const cache = await caches.open('transformers-cache');
      const keys = await cache.keys();
      return keys.some((req) => req.url.includes(variant.runtimeModelId));
    } catch {
      return null;
    }
  }

  async deleteModelCache(variant: ModelRuntimeVariant): Promise<void> {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open('transformers-cache');
      const keys = await cache.keys();
      for (const req of keys) {
        if (req.url.includes(variant.runtimeModelId)) {
          await cache.delete(req);
        }
      }
    } catch (err) {
      throw normalizeAIError(err, 'INDEXEDDB_ERROR');
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      throw new LocalAIError(
        'WORKER_CRASH',
        'Web Workers are unavailable in this browser; Transformers.js worker execution cannot start.'
      );
    }
    this.worker = new Worker(
      new URL('../../../workers/transformers.worker.ts', import.meta.url),
      { type: 'module' }
    );
    return this.worker;
  }

  async initialize(config: InitializeAdapterConfig): Promise<ActiveModelStatus> {
    const { model, variant, onProgress, signal } = config;
    await this.unload();

    const backend: BackendId = variant.backend;
    const worker = this.ensureWorker();
    const requestId = `tf_init_${++this.reqCounter}`;

    this.status = {
      modelId: model.id,
      runtime: 'transformers',
      backend,
      state: 'loading',
      progress: 0,
      progressText: 'Starting Transformers.js worker...',
      initTimeMs: null,
      errorMessage: null,
      usingWorker: true,
    };
    onProgress?.({
      modelId: model.id,
      runtime: 'transformers',
      phase: 'loading',
      progress: 0,
      text: 'Starting Transformers.js worker...',
    });

    return new Promise<ActiveModelStatus>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        worker.removeEventListener('messageerror', handleMessageError);
        signal?.removeEventListener('abort', handleAbort);
      };

      const handleAbort = () => {
        cleanup();
        worker.terminate();
        this.worker = null;
        this.status = { ...this.status, state: 'not-downloaded', progressText: '' };
        reject(new LocalAIError('ABORTED', 'Model loading cancelled.'));
      };

      const handleError = (evt: ErrorEvent) => {
        cleanup();
        const err = normalizeAIError(evt.message || 'Transformers.js worker crashed.', 'WORKER_CRASH');
        this.status = { ...this.status, state: 'failed', errorMessage: err.message };
        reject(err);
      };

      const handleMessageError = () => {
        cleanup();
        const err = normalizeAIError('Transformers.js worker message could not be decoded.', 'WORKER_CRASH');
        this.status = { ...this.status, state: 'failed', errorMessage: err.message };
        reject(err);
      };

      const handleMessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.requestId !== requestId) return;

        if (msg.type === 'progress') {
          const ratio = typeof msg.progress === 'number' ? msg.progress : 0;
          const phase = msg.phase === 'downloading' ? 'downloading' : 'loading';
          this.status = {
            ...this.status,
            state: phase,
            progress: ratio,
            progressText: msg.text || 'Loading model...',
          };
          onProgress?.({
            modelId: model.id,
            runtime: 'transformers',
            phase,
            progress: ratio,
            text: msg.text || 'Loading model...',
            loadedBytes: msg.loadedBytes,
            totalBytes: msg.totalBytes,
          });
          return;
        }

        if (msg.type === 'ready') {
          cleanup();
          this.status = {
            modelId: model.id,
            runtime: 'transformers',
            backend,
            state: 'loaded',
            progress: 1,
            progressText: 'Model ready',
            initTimeMs: msg.initTimeMs ?? null,
            errorMessage: null,
            usingWorker: true,
          };
          onProgress?.({
            modelId: model.id,
            runtime: 'transformers',
            phase: 'ready',
            progress: 1,
            text: 'Model ready',
          });
          resolve(this.getStatus());
          return;
        }

        if (msg.type === 'error') {
          cleanup();
          const err = normalizeAIError(
            msg.message || 'Transformers.js initialization failed.',
            backend === 'webgpu' ? 'WEBGPU_INIT_FAILED' : 'WASM_INIT_FAILED'
          );
          this.status = { ...this.status, state: 'failed', errorMessage: err.message };
          reject(err);
        }
      };

      signal?.addEventListener('abort', handleAbort, { once: true });
      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);
      worker.addEventListener('messageerror', handleMessageError);

      worker.postMessage({
        type: 'init',
        requestId,
        modelId: variant.runtimeModelId,
        backend,
        dtype: variant.quantization || 'q4',
      });
    });
  }

  async generate(messages: FormattedChatMessage[], options: GenerateOptions): Promise<GenerateResult> {
    if (!this.worker || this.status.state !== 'loaded') {
      throw new LocalAIError('NO_MODEL_LOADED', 'No Transformers.js model is loaded.');
    }
    if (messages.some((m) => m.images && m.images.length > 0)) {
      throw new LocalAIError(
        'UNSUPPORTED_MODEL',
        'Transformers.js models currently loaded in OAi are text-only. Load Phi-3.5 Vision Instruct (WebLLM) from the Model Library to analyze images.'
      );
    }

    const worker = this.worker;
    const requestId = `tf_gen_${++this.reqCounter}`;
    const { params, signal, onToken } = options;

    return new Promise<GenerateResult>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        signal?.removeEventListener('abort', handleAbort);
      };

      const handleAbort = () => {
        worker.postMessage({ type: 'stop' });
      };

      const handleError = (evt: ErrorEvent) => {
        cleanup();
        reject(normalizeAIError(evt.message || 'Transformers.js worker crashed.', 'WORKER_CRASH'));
      };

      const handleMessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.requestId !== requestId) return;

        if (msg.type === 'token') {
          onToken(msg.text ?? '', msg.delta ?? '');
          return;
        }

        if (msg.type === 'done') {
          cleanup();
          resolve({
            text: msg.text ?? '',
            stopped: Boolean(msg.stopped),
            metrics: {
              ...(msg.metrics ?? {}),
              modelId: this.status.modelId ?? undefined,
              runtime: 'transformers',
              backend: this.status.backend ?? 'wasm',
            },
          });
          return;
        }

        if (msg.type === 'error') {
          cleanup();
          reject(normalizeAIError(msg.message || 'Transformers.js generation failed.', 'GENERATION_FAILED'));
        }
      };

      signal?.addEventListener('abort', handleAbort, { once: true });
      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);

      worker.postMessage({
        type: 'generate',
        requestId,
        messages,
        params: {
          temperature: params.temperature,
          topP: params.topP,
          topK: params.topK,
          maxNewTokens: params.maxNewTokens,
          repetitionPenalty: params.repetitionPenalty,
        },
      });
    });
  }

  stop(): void {
    this.worker?.postMessage({ type: 'stop' });
  }

  async unload(): Promise<void> {
    if (this.worker) {
      const worker = this.worker;
      await new Promise<void>((resolve) => {
        const requestId = `tf_unload_${++this.reqCounter}`;
        const timer = window.setTimeout(() => {
          worker.terminate();
          resolve();
        }, 1200);
        const onMsg = (e: MessageEvent<WorkerResponse>) => {
          if (e.data?.requestId === requestId) {
            window.clearTimeout(timer);
            worker.removeEventListener('message', onMsg);
            worker.terminate();
            resolve();
          }
        };
        worker.addEventListener('message', onMsg);
        worker.postMessage({ type: 'unload', requestId });
      });
      this.worker = null;
    }

    this.status = {
      modelId: null,
      runtime: 'transformers',
      backend: null,
      state: 'not-downloaded',
      progress: 0,
      progressText: '',
      initTimeMs: null,
      errorMessage: null,
      usingWorker: false,
    };
  }
}
