import type { InitProgressReport, MLCEngineInterface } from '@mlc-ai/web-llm';
import type {
  ActiveModelStatus,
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

type WebLLMModule = typeof import('@mlc-ai/web-llm');
let webllmModulePromise: Promise<WebLLMModule> | null = null;

function loadWebLLM(): Promise<WebLLMModule> {
  if (!webllmModulePromise) {
    webllmModulePromise = import('@mlc-ai/web-llm');
  }
  return webllmModulePromise;
}

function parseProgressPhase(text: string): 'downloading' | 'loading' | 'compiling' {
  const lower = text.toLowerCase();
  if (lower.includes('fetch') || lower.includes('download')) return 'downloading';
  if (lower.includes('compil') || lower.includes('shader') || lower.includes('wasm')) return 'compiling';
  return 'loading';
}

function createAbortError(): LocalAIError {
  return new LocalAIError('ABORTED', 'Model loading cancelled.');
}

function raceWithSignalAndWorker<T>(
  promise: Promise<T>,
  options: {
    signal?: AbortSignal;
    worker?: Worker | null;
    timeoutMs?: number;
    timeoutMessage?: string;
  }
): Promise<T> {
  const { signal, worker, timeoutMs, timeoutMessage } = options;
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: number | undefined;

    const cleanup = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker?.removeEventListener('error', onWorkerError);
      worker?.removeEventListener('messageerror', onWorkerMessageError);
    };

    const finishResolve = (value: T) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => finishReject(createAbortError());
    const onWorkerError = (evt: ErrorEvent) => {
      finishReject(new Error(evt.message || 'WebLLM worker failed to load or crashed.'));
    };
    const onWorkerMessageError = () => {
      finishReject(new Error('WebLLM worker failed to deserialize a message.'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    worker?.addEventListener('error', onWorkerError);
    worker?.addEventListener('messageerror', onWorkerMessageError);

    if (timeoutMs && timeoutMs > 0) {
      timer = window.setTimeout(() => {
        finishReject(new Error(timeoutMessage || 'WebLLM worker timed out while starting.'));
      }, timeoutMs);
    }

    promise.then(finishResolve, finishReject);
  });
}

async function waitForWorkerReady(worker: Worker, signal?: AbortSignal, timeoutMs = 15000): Promise<void> {
  await raceWithSignalAndWorker(
    new Promise<void>((resolve, reject) => {
      const onMessage = (event: MessageEvent) => {
        if (event.data?.kind === '__localmind_ready__') {
          worker.removeEventListener('message', onMessage);
          resolve();
        }
      };
      const onError = (evt: ErrorEvent) => {
        worker.removeEventListener('message', onMessage);
        reject(new Error(evt.message || 'WebLLM worker failed to start.'));
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError, { once: true });
      try {
        worker.postMessage({ kind: '__localmind_ping__' });
      } catch (err) {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        reject(err);
      }
    }),
    {
      signal,
      worker,
      timeoutMs,
      timeoutMessage: 'WebLLM worker took too long to start.',
    }
  );
}

export class WebLLMAdapter implements InferenceAdapter {
  readonly runtimeId = 'webllm' as const;
  private engine: MLCEngineInterface | null = null;
  private worker: Worker | null = null;
  private stopRequested = false;
  private activeModelSupportsVision = false;
  private status: ActiveModelStatus = {
    modelId: null,
    runtime: 'webllm',
    backend: 'webgpu',
    state: 'not-downloaded',
    progress: 0,
    progressText: '',
    initTimeMs: null,
    errorMessage: null,
    usingWorker: false,
  };

  getCapabilities(): RuntimeCapabilities {
    const hasGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const hasWorker = typeof Worker !== 'undefined';
    return {
      runtime: 'webllm',
      available: hasGpu,
      backends: hasGpu ? ['webgpu'] : [],
      supportsStreaming: true,
      supportsStop: true,
      supportsWorker: hasWorker,
      supportsChatTemplate: true,
      supportsCacheInspection: typeof caches !== 'undefined',
      supportedParams: {
        systemPrompt: true,
        temperature: true,
        topP: true,
        topK: false, // WebLLM OpenAI chat completions API exposes temperature & top_p, not top_k
        maxNewTokens: true,
        repetitionPenalty: true, // mapped to frequency_penalty/presence_penalty? We keep honest mapping note below
        contextLength: true,
      },
      limitations: [
        'Requires WebGPU (unsupported on older browsers without WebGPU).',
        'Top-k sampling is not exposed in WebLLM chat completions; temperature and top_p are applied.',
        'Initial shader compilation and weight download require significant memory on 4 GB iPads.',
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
      if (!cacheNames.includes('webllm/model')) {
        return false;
      }
      // Fast path: inspect webllm/model Cache API directly without loading the ~6.4 MB WebLLM bundle at startup.
      const base = variant.sourceUrl.replace(/\/+$/, '');
      const tensorBase = `${base}/resolve/main/`;
      const manifestUrl = `${tensorBase}tensor-cache.json`;
      const cache = await caches.open('webllm/model');
      const manifestResp = await cache.match(manifestUrl);
      if (manifestResp) {
        const manifest = (await manifestResp.json()) as {
          records?: { dataPath?: string }[];
        };
        if (Array.isArray(manifest.records) && manifest.records.length > 0) {
          for (const rec of manifest.records) {
            if (!rec.dataPath) continue;
            const shardUrl = new URL(rec.dataPath, tensorBase).href;
            const match = await cache.match(shardUrl);
            if (!match) return false;
          }
          return true;
        }
      }
      // If manifest wasn't matched directly, quickly verify if any cached entry belongs to this repo before falling back.
      const keys = await cache.keys();
      const repoPrefix = `${base}/`;
      if (!keys.some((req) => req.url.startsWith(repoPrefix))) {
        return false;
      }
      const { hasModelInCache, prebuiltAppConfig } = await loadWebLLM();
      return await hasModelInCache(variant.runtimeModelId, prebuiltAppConfig);
    } catch {
      return null;
    }
  }

  async deleteModelCache(variant: ModelRuntimeVariant): Promise<void> {
    try {
      const { deleteModelAllInfoInCache, prebuiltAppConfig } = await loadWebLLM();
      await deleteModelAllInfoInCache(variant.runtimeModelId, prebuiltAppConfig);
    } catch (err) {
      throw normalizeAIError(err, 'INDEXEDDB_ERROR');
    }
  }

  async initialize(config: InitializeAdapterConfig): Promise<ActiveModelStatus> {
    if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
      throw new LocalAIError(
        'WEBGPU_INIT_FAILED',
        'WebGPU is not available in this browser. Switch to the Transformers.js (WASM) runtime for CPU fallback.'
      );
    }

    const { model, variant, onProgress, signal } = config;
    const start = performance.now();

    await this.unload();

    const progressCallback = (report: InitProgressReport) => {
      if (signal?.aborted) return;
      const ratio = typeof report.progress === 'number' ? Math.max(0, Math.min(1, report.progress)) : 0;
      const phase = parseProgressPhase(report.text || '');
      this.status = {
        ...this.status,
        state: phase === 'downloading' ? 'downloading' : 'loading',
        progress: ratio,
        progressText: report.text || 'Loading model...',
      };
      onProgress?.({
        modelId: model.id,
        runtime: 'webllm',
        phase,
        progress: ratio,
        text: report.text || 'Loading model...',
      });
    };

    const emitStage = (text: string, phase: 'downloading' | 'loading' | 'compiling' = 'loading') => {
      if (signal?.aborted) return;
      this.status = {
        ...this.status,
        state: phase === 'downloading' ? 'downloading' : 'loading',
        progress: 0,
        progressText: text,
      };
      onProgress?.({
        modelId: model.id,
        runtime: 'webllm',
        phase,
        progress: 0,
        text,
      });
    };

    this.status = {
      modelId: model.id,
      runtime: 'webllm',
      backend: 'webgpu',
      state: 'loading',
      progress: 0,
      progressText: 'Loading WebLLM runtime...',
      initTimeMs: null,
      errorMessage: null,
      usingWorker: false,
    };
    emitStage('Loading WebLLM runtime...');

    try {
      const gpuApi = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
      if (gpuApi) {
        const adapter = await raceWithSignalAndWorker(gpuApi.requestAdapter(), {
          signal,
          timeoutMs: 10000,
          timeoutMessage: 'WebGPU adapter check timed out.',
        });
        if (!adapter) {
          throw new LocalAIError(
            'WEBGPU_INIT_FAILED',
            'No compatible WebGPU adapter was found on this device. Switch to the Transformers.js (WASM) runtime for CPU fallback.'
          );
        }
      }

      const { CreateMLCEngine, CreateWebWorkerMLCEngine, prebuiltAppConfig } = await raceWithSignalAndWorker(
        loadWebLLM(),
        { signal }
      );
      if (signal?.aborted) throw createAbortError();

      const modelRecord = prebuiltAppConfig.model_list.find((m) => m.model_id === variant.runtimeModelId);
      const isVisionModel = model.supportedFeatures.vision === true || modelRecord?.model_type === 2;
      const overrides = modelRecord?.overrides as { context_window_size?: number; sliding_window_size?: number } | undefined;
      const hasSlidingWindow = typeof overrides?.sliding_window_size === 'number' && overrides.sliding_window_size > 0;
      const maxAllowedContext =
        typeof overrides?.context_window_size === 'number' && overrides.context_window_size > 0
          ? Math.min(model.contextWindow, overrides.context_window_size)
          : model.contextWindow;
      const requestedContext = Math.max(256, Math.min(config.contextLength || maxAllowedContext, maxAllowedContext));
      const chatOpts = !hasSlidingWindow ? { context_window_size: requestedContext } : undefined;

      let engine: MLCEngineInterface;
      let usingWorker = false;

      if (typeof Worker !== 'undefined') {
        let worker: Worker | null = null;
        try {
          emitStage('Starting WebLLM worker...');
          worker = new Worker(
            new URL('../../../workers/webllm.worker.ts', import.meta.url),
            { type: 'module' }
          );
          this.worker = worker;

          await waitForWorkerReady(worker, signal, 15000);
          if (signal?.aborted) throw createAbortError();

          emitStage('Downloading model config & WASM runtime...', 'downloading');
          engine = await raceWithSignalAndWorker(
            CreateWebWorkerMLCEngine(
              worker,
              variant.runtimeModelId,
              {
                appConfig: prebuiltAppConfig,
                initProgressCallback: progressCallback,
              },
              chatOpts
            ),
            { signal, worker }
          );
          usingWorker = true;
        } catch (workerErr) {
          if (worker) {
            worker.terminate();
            if (this.worker === worker) {
              this.worker = null;
            }
          }
          if (signal?.aborted || (workerErr instanceof LocalAIError && workerErr.code === 'ABORTED')) {
            throw createAbortError();
          }
          const reason = workerErr instanceof Error ? workerErr.message : 'Worker unavailable';
          console.warn('[OAi] WebLLM worker failed, falling back to main thread:', reason);
          emitStage(`Worker unavailable (${reason}) — loading on main thread...`, 'downloading');
          engine = await raceWithSignalAndWorker(
            CreateMLCEngine(
              variant.runtimeModelId,
              {
                appConfig: prebuiltAppConfig,
                initProgressCallback: progressCallback,
              },
              chatOpts
            ),
            { signal }
          );
        }
      } else {
        emitStage('Downloading model config & WASM runtime...', 'downloading');
        engine = await raceWithSignalAndWorker(
          CreateMLCEngine(
            variant.runtimeModelId,
            {
              appConfig: prebuiltAppConfig,
              initProgressCallback: progressCallback,
            },
            chatOpts
          ),
          { signal }
        );
      }

      if (signal?.aborted) {
        await engine.unload().catch(() => undefined);
        if (this.worker) {
          this.worker.terminate();
          this.worker = null;
        }
        throw createAbortError();
      }

      this.engine = engine;
      this.activeModelSupportsVision = isVisionModel;
      const initTimeMs = Math.round(performance.now() - start);
      this.status = {
        modelId: model.id,
        runtime: 'webllm',
        backend: 'webgpu',
        state: 'loaded',
        progress: 1,
        progressText: 'Model ready',
        initTimeMs,
        errorMessage: null,
        usingWorker,
      };
      onProgress?.({
        modelId: model.id,
        runtime: 'webllm',
        phase: 'ready',
        progress: 1,
        text: 'Model ready',
      });
      return this.getStatus();
    } catch (err) {
      await this.unload().catch(() => undefined);
      const normalized = normalizeAIError(err, 'WEBGPU_INIT_FAILED');
      this.status = {
        ...this.status,
        state: 'failed',
        errorMessage: normalized.message,
      };
      throw normalized;
    }
  }

  async generate(messages: FormattedChatMessage[], options: GenerateOptions): Promise<GenerateResult> {
    if (!this.engine) {
      throw new LocalAIError('NO_MODEL_LOADED', 'No WebLLM model is loaded.');
    }

    this.stopRequested = false;
    const { params, signal, onToken } = options;

    const onAbort = () => {
      this.stopRequested = true;
      try {
        this.engine?.interruptGenerate();
      } catch {
        // ignore interrupt errors
      }
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const startTime = performance.now();
    let firstTokenTime: number | null = null;
    let outputTokens = 0;
    let accumulated = '';
    let rawFinishReason: string | null = null;

    const hasImages = messages.some((m) => m.images && m.images.length > 0);
    if (hasImages && !this.activeModelSupportsVision) {
      throw new LocalAIError(
        'UNSUPPORTED_MODEL',
        'The currently loaded model is text-only and cannot read images. Open the Model Library and load Phi-3.5 Vision Instruct (WebLLM) to analyze images.'
      );
    }

    try {
      const apiMessages = messages.map((m) => {
        if (m.role === 'user' && m.images && m.images.length > 0) {
          return {
            role: 'user' as const,
            content: [
              { type: 'text' as const, text: m.content || 'Describe this image.' },
              ...m.images.map((url) => ({
                type: 'image_url' as const,
                image_url: { url },
              })),
            ],
          };
        }
        return { role: m.role, content: m.content };
      });

      const stream = await this.engine.chat.completions.create({
        messages: apiMessages,
        stream: true,
        stream_options: { include_usage: true },
        temperature: params.temperature,
        top_p: params.topP,
        max_tokens: params.maxNewTokens,
        // Map repetitionPenalty > 1 modestly to frequency_penalty when available
        ...(params.repetitionPenalty > 1
          ? { frequency_penalty: Math.min(2, Number((params.repetitionPenalty - 1).toFixed(2))) }
          : {}),
      });

      for await (const chunk of stream) {
        if (this.stopRequested || signal?.aborted) {
          this.stopRequested = true;
          break;
        }
        const delta = chunk.choices?.[0]?.delta?.content ?? '';
        const chunkFinish = chunk.choices?.[0]?.finish_reason;
        if (chunkFinish) {
          rawFinishReason = chunkFinish;
        }
        if (delta) {
          if (firstTokenTime === null) {
            firstTokenTime = performance.now();
          }
          outputTokens += 1;
          accumulated += delta;
          onToken(accumulated, delta);
        }
        if (chunk.usage?.completion_tokens) {
          outputTokens = chunk.usage.completion_tokens;
        }
      }

      const totalTimeMs = Math.round(performance.now() - startTime);
      const ttftMs = firstTokenTime !== null ? Math.round(firstTokenTime - startTime) : totalTimeMs;
      const decodeSeconds = Math.max(0.001, (totalTimeMs - (firstTokenTime !== null ? firstTokenTime - startTime : 0)) / 1000);
      const finishReason: 'stop' | 'length' | 'abort' = this.stopRequested
        ? 'abort'
        : rawFinishReason === 'length' || outputTokens >= params.maxNewTokens
          ? 'length'
          : 'stop';

      return {
        text: accumulated,
        stopped: this.stopRequested,
        metrics: {
          timeToFirstTokenMs: ttftMs,
          totalTimeMs,
          outputTokens,
          tokensPerSecond: outputTokens > 0 ? Number((outputTokens / decodeSeconds).toFixed(1)) : 0,
          modelId: this.status.modelId ?? undefined,
          runtime: 'webllm',
          backend: 'webgpu',
          finishReason,
        },
      };
    } catch (err) {
      if (this.stopRequested || signal?.aborted) {
        return {
          text: accumulated,
          stopped: true,
          metrics: {
            totalTimeMs: Math.round(performance.now() - startTime),
            outputTokens,
            modelId: this.status.modelId ?? undefined,
            runtime: 'webllm',
            backend: 'webgpu',
            finishReason: 'abort',
          },
        };
      }
      const normalized = normalizeAIError(err, 'GENERATION_FAILED');
      if (normalized.code === 'OUT_OF_MEMORY') {
        await this.unload().catch(() => undefined);
        this.status = {
          ...this.status,
          state: 'failed',
          errorMessage: normalized.message,
        };
      }
      throw normalized;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  stop(): void {
    this.stopRequested = true;
    try {
      this.engine?.interruptGenerate();
    } catch {
      // ignore if engine isn't actively generating
    }
  }

  async unload(): Promise<void> {
    this.stopRequested = true;
    if (this.engine) {
      try {
        await this.engine.unload();
      } catch {
        // continue terminating worker
      }
      this.engine = null;
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.activeModelSupportsVision = false;
    this.status = {
      modelId: null,
      runtime: 'webllm',
      backend: 'webgpu',
      state: 'not-downloaded',
      progress: 0,
      progressText: '',
      initTimeMs: null,
      errorMessage: null,
      usingWorker: false,
    };
  }
}
