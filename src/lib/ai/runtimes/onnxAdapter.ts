import type { InferenceSession } from 'onnxruntime-web';
import type {
  ActiveModelStatus,
  BackendId,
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

/**
 * Direct ONNX Runtime Web adapter.
 * Provides real backend inspection and ONNX session validation via onnxruntime-web.
 * Honestly reports that raw ONNX graphs do not include tokenizers or autoregressive
 * KV-cache chat loops; full causal LLM chat over ONNX should use the Transformers.js adapter.
 */
export class ONNXRuntimeAdapter implements InferenceAdapter {
  readonly runtimeId = 'onnx' as const;
  private session: InferenceSession | null = null;
  private status: ActiveModelStatus = {
    modelId: null,
    runtime: 'onnx',
    backend: null,
    state: 'not-downloaded',
    progress: 0,
    progressText: '',
    initTimeMs: null,
    errorMessage: null,
    usingWorker: false,
  };

  getAvailableBackends(): BackendId[] {
    const backends: BackendId[] = [];
    if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
      backends.push('webgpu');
    }
    if (typeof WebAssembly === 'object') {
      backends.push('wasm');
    }
    return backends;
  }

  getCapabilities(): RuntimeCapabilities {
    const backends = this.getAvailableBackends();
    return {
      runtime: 'onnx',
      available: backends.length > 0,
      backends,
      supportsStreaming: false,
      supportsStop: false,
      supportsWorker: false,
      supportsChatTemplate: false,
      supportsCacheInspection: false,
      supportedParams: {
        systemPrompt: false,
        temperature: false,
        topP: false,
        topK: false,
        maxNewTokens: false,
        repetitionPenalty: false,
        contextLength: false,
      },
      limitations: [
        'Direct ONNX Runtime Web executes raw .onnx graphs and does not bundle a tokenizer or chat generation loop.',
        'Streaming token generation is not natively implemented in raw ONNX mode.',
        'For conversational ONNX models, select the Transformers.js runtime instead (it runs on top of onnxruntime-web with full tokenizer + streaming).',
      ],
    };
  }

  getStatus(): ActiveModelStatus {
    return { ...this.status };
  }

  async initialize(config: InitializeAdapterConfig): Promise<ActiveModelStatus> {
    const entryFile = config.variant.modelFiles?.find((f) => f.endsWith('.onnx'));
    if (!entryFile) {
      throw new LocalAIError(
        'UNSUPPORTED_RUNTIME',
        'Direct ONNX Runtime Web requires an explicit .onnx model graph URL. Use Transformers.js to run Hugging Face ONNX chat models with tokenization and streaming.'
      );
    }

    const start = performance.now();
    this.status = {
      modelId: config.model.id,
      runtime: 'onnx',
      backend: config.variant.backend,
      state: 'loading',
      progress: 0.2,
      progressText: 'Creating ONNX InferenceSession...',
      initTimeMs: null,
      errorMessage: null,
      usingWorker: false,
    };

    try {
      const ort = await import('onnxruntime-web');
      const session = await ort.InferenceSession.create(entryFile, {
        executionProviders: [config.variant.backend],
      });
      this.session = session;
      const initTimeMs = Math.round(performance.now() - start);
      this.status = {
        ...this.status,
        state: 'loaded',
        progress: 1,
        progressText: `ONNX session ready (${session.inputNames.length} inputs)`,
        initTimeMs,
      };
      return this.getStatus();
    } catch (err) {
      const normalized = normalizeAIError(err, 'WASM_INIT_FAILED');
      this.status = {
        ...this.status,
        state: 'failed',
        errorMessage: normalized.message,
      };
      throw normalized;
    }
  }

  async generate(_messages: FormattedChatMessage[], _options: GenerateOptions): Promise<GenerateResult> {
    if (!this.session) {
      throw new LocalAIError('NO_MODEL_LOADED', 'No ONNX session is loaded.');
    }
    throw new LocalAIError(
      'UNSUPPORTED_RUNTIME',
      'Direct ONNX Runtime Web chat decoding requires a model-specific tokenizer and KV-cache loop. Please use the Transformers.js or WebLLM runtime for chat generation.'
    );
  }

  stop(): void {
    // Raw ONNX Runtime Web synchronous run calls cannot be aborted mid-op
  }

  async unload(): Promise<void> {
    if (this.session) {
      await this.session.release();
      this.session = null;
    }
    this.status = {
      modelId: null,
      runtime: 'onnx',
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
