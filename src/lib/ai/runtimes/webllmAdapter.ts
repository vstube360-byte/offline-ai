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

export class WebLLMAdapter implements InferenceAdapter {
  readonly runtimeId = 'webllm' as const;
  private engine: MLCEngineInterface | null = null;
  private worker: Worker | null = null;
  private stopRequested = false;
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

    this.status = {
      modelId: model.id,
      runtime: 'webllm',
      backend: 'webgpu',
      state: 'loading',
      progress: 0,
      progressText: 'Initializing WebLLM engine...',
      initTimeMs: null,
      errorMessage: null,
      usingWorker: false,
    };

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

    try {
      const { CreateMLCEngine, CreateWebWorkerMLCEngine, prebuiltAppConfig } = await loadWebLLM();
      let engine: MLCEngineInterface;
      let usingWorker = false;

      if (typeof Worker !== 'undefined') {
        try {
          const worker = new Worker(
            new URL('../../../workers/webllm.worker.ts', import.meta.url),
            { type: 'module' }
          );
          this.worker = worker;
          engine = await CreateWebWorkerMLCEngine(worker, variant.runtimeModelId, {
            appConfig: prebuiltAppConfig,
            initProgressCallback: progressCallback,
          });
          usingWorker = true;
        } catch (workerErr) {
          if (this.worker) {
            this.worker.terminate();
            this.worker = null;
          }
          // Fall back gracefully to main-thread MLCEngine only if not aborted
          if (signal?.aborted) throw workerErr;
          progressCallback({ progress: 0, timeElapsed: 0, text: 'Worker unavailable — loading on main thread...' });
          engine = await CreateMLCEngine(variant.runtimeModelId, {
            appConfig: prebuiltAppConfig,
            initProgressCallback: progressCallback,
          });
        }
      } else {
        engine = await CreateMLCEngine(variant.runtimeModelId, {
          appConfig: prebuiltAppConfig,
          initProgressCallback: progressCallback,
        });
      }

      if (signal?.aborted) {
        await engine.unload().catch(() => undefined);
        if (this.worker) {
          this.worker.terminate();
          this.worker = null;
        }
        throw new LocalAIError('ABORTED', 'Model loading cancelled.');
      }

      this.engine = engine;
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

    try {
      const stream = await this.engine.chat.completions.create({
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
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
      throw normalizeAIError(err, 'GENERATION_FAILED');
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
