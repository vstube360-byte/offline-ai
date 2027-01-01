import type {
  ActiveModelStatus,
  CompatibilityAssessment,
  GenerationParams,
  HardwareCapabilities,
  ModelConfig,
  ModelProgressEvent,
  ModelRecord,
  ModelRuntimeVariant,
  RuntimeCapabilities,
  RuntimeId,
} from '../../types.ts';
import {
  deleteModelFiles,
  deleteModelRecord,
  getAllModelRecords,
  getCustomModels,
  requestPersistentStorage,
  saveModelRecord,
} from '../storage.ts';
import { detectHardwareCapabilities } from './capabilities.ts';
import type { FormattedChatMessage } from './contextManager.ts';
import { LocalAIError, normalizeAIError } from './errorHandler.ts';
import {
  assessModelCompatibility,
  getAllRegisteredModels,
  getModelById,
  getVariantForRuntime,
  hydrateCustomModels,
  registerCustomModel,
  removeCustomModel,
} from './registry.ts';
import { ONNXRuntimeAdapter } from './runtimes/onnxAdapter.ts';
import { TransformersJSAdapter } from './runtimes/transformersAdapter.ts';
import type { GenerateResult, InferenceAdapter } from './runtimes/types.ts';
import { WebLLMAdapter } from './runtimes/webllmAdapter.ts';

type StateListener = () => void;

const EMPTY_STATUS: ActiveModelStatus = {
  modelId: null,
  runtime: null,
  backend: null,
  state: 'not-downloaded',
  progress: 0,
  progressText: '',
  initTimeMs: null,
  errorMessage: null,
  usingWorker: false,
};

class ModelManager {
  private adapters: Record<RuntimeId, InferenceAdapter>;
  private activeAdapter: InferenceAdapter | null = null;
  private activeVariant: ModelRuntimeVariant | null = null;
  private status: ActiveModelStatus = { ...EMPTY_STATUS };
  private capabilities: HardwareCapabilities | null = null;
  private records = new Map<string, ModelRecord>();
  private loadAbortController: AbortController | null = null;
  private activeLoadId = 0;
  private cancelledLoadId = -1;
  private activeGenerationPromise: Promise<void> | null = null;
  private unloadPromise: Promise<void> | null = null;
  private listeners = new Set<StateListener>();
  private initialized = false;

  constructor() {
    this.adapters = {
      webllm: new WebLLMAdapter(),
      transformers: new TransformersJSAdapter(),
      onnx: new ONNXRuntimeAdapter(),
    };
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private recordKey(modelId: string, runtime: RuntimeId): string {
    return `${modelId}::${runtime}`;
  }

  async init(): Promise<HardwareCapabilities> {
    if (!this.initialized) {
      const custom = await getCustomModels();
      hydrateCustomModels(custom);

      const savedRecords = await getAllModelRecords();
      this.records.clear();
      for (const rec of savedRecords) {
        // Recover interrupted download/loading states honestly on reload
        const recovered: ModelRecord =
          rec.state === 'loading' || rec.state === 'loaded' || rec.state === 'downloading'
            ? { ...rec, state: rec.cachedAt ? 'cached' : 'not-downloaded' }
            : rec;
        this.records.set(this.recordKey(recovered.modelId, recovered.runtime), recovered);
      }
      this.initialized = true;
    }

    this.capabilities = await detectHardwareCapabilities();
    await this.refreshCacheStatuses();
    this.emit();
    return this.capabilities;
  }

  async refreshCapabilities(): Promise<HardwareCapabilities> {
    this.capabilities = await detectHardwareCapabilities();
    this.emit();
    return this.capabilities;
  }

  getCapabilities(): HardwareCapabilities | null {
    return this.capabilities;
  }

  getRuntimeCapabilities(runtime: RuntimeId): RuntimeCapabilities {
    return this.adapters[runtime].getCapabilities();
  }

  getAllRuntimeCapabilities(): RuntimeCapabilities[] {
    return [
      this.adapters.webllm.getCapabilities(),
      this.adapters.transformers.getCapabilities(),
      this.adapters.onnx.getCapabilities(),
    ];
  }

  getModels(): ModelConfig[] {
    return getAllRegisteredModels();
  }

  getModel(modelId: string): ModelConfig | undefined {
    return getModelById(modelId);
  }

  getCompatibility(modelId: string): CompatibilityAssessment | null {
    if (!this.capabilities) return null;
    const model = getModelById(modelId);
    if (!model) return null;
    return assessModelCompatibility(model, this.capabilities);
  }

  getRecord(modelId: string, runtime: RuntimeId): ModelRecord | undefined {
    return this.records.get(this.recordKey(modelId, runtime));
  }

  getModelBestRecord(modelId: string): ModelRecord | undefined {
    const matches = Array.from(this.records.values()).filter((r) => r.modelId === modelId);
    if (matches.length === 0) return undefined;
    const loaded = matches.find((r) => r.state === 'loaded');
    if (loaded) return loaded;
    const loading = matches.find((r) => r.state === 'loading' || r.state === 'downloading');
    if (loading) return loading;
    const cached = matches.find((r) => r.state === 'cached' || r.state === 'downloaded');
    if (cached) return cached;
    return matches[0];
  }

  getActiveStatus(): ActiveModelStatus {
    return { ...this.status };
  }

  getActiveVariant(): ModelRuntimeVariant | null {
    return this.activeVariant;
  }

  isModelLoaded(): boolean {
    return this.activeAdapter !== null && this.status.state === 'loaded';
  }

  getCachedModels(): { model: ModelConfig; runtime: RuntimeId; record: ModelRecord }[] {
    const results: { model: ModelConfig; runtime: RuntimeId; record: ModelRecord }[] = [];
    for (const rec of this.records.values()) {
      if (rec.state === 'cached' || rec.state === 'downloaded' || rec.state === 'loaded') {
        const model = getModelById(rec.modelId);
        if (model) {
          results.push({ model, runtime: rec.runtime, record: rec });
        }
      }
    }
    return results.sort((a, b) => b.record.lastUpdatedAt - a.record.lastUpdatedAt);
  }

  async refreshCacheStatuses(): Promise<void> {
    for (const model of getAllRegisteredModels()) {
      // Group variants by runtime so a non-cached sibling variant (e.g. q4f32_1)
      // NEVER overwrites a cached variant (e.g. q4f16_1) back to 'not-downloaded'.
      const byRuntime = new Map<RuntimeId, ModelRuntimeVariant[]>();
      for (const variant of model.variants) {
        const list = byRuntime.get(variant.runtime) ?? [];
        list.push(variant);
        byRuntime.set(variant.runtime, list);
      }

      for (const [runtime, variants] of byRuntime.entries()) {
        const adapter = this.adapters[runtime];
        if (!adapter.hasModelInCache) continue;

        let anyCached = false;
        let anyUnknown = false;
        let cachedVariant: ModelRuntimeVariant | null = null;

        for (const variant of variants) {
          const result = await adapter.hasModelInCache(variant);
          if (result === true) {
            anyCached = true;
            cachedVariant = variant;
            break;
          }
          if (result === null) {
            anyUnknown = true;
          }
        }

        const key = this.recordKey(model.id, runtime);
        const existing = this.records.get(key);

        if (anyCached) {
          const isCurrentlyLoaded =
            this.status.modelId === model.id &&
            this.status.runtime === runtime &&
            this.status.state === 'loaded';
          const estBytes =
            (cachedVariant?.approxDownloadMB ?? variants[0].approxDownloadMB) * 1024 * 1024;
          const nextRec: ModelRecord = {
            modelId: model.id,
            runtime,
            state: isCurrentlyLoaded ? 'loaded' : 'cached',
            downloadedBytes: existing?.downloadedBytes || estBytes,
            totalBytes: existing?.totalBytes || estBytes,
            lastProgress: 1,
            lastUpdatedAt: existing?.lastUpdatedAt ?? Date.now(),
            cachedAt: existing?.cachedAt ?? Date.now(),
            isCustom: model.isCustom,
            customConfig: model.isCustom ? model : undefined,
          };
          this.records.set(key, nextRec);
          await saveModelRecord(nextRec);
        } else if (!anyUnknown && existing && (existing.state === 'cached' || existing.state === 'downloaded')) {
          const nextRec: ModelRecord = {
            ...existing,
            state: 'not-downloaded',
            lastProgress: 0,
            downloadedBytes: 0,
            lastUpdatedAt: Date.now(),
          };
          this.records.set(key, nextRec);
          await saveModelRecord(nextRec);
        }
      }
    }
    this.emit();
  }

  async registerModel(config: ModelConfig): Promise<ModelConfig> {
    const validated = registerCustomModel(config);
    const primaryRuntime = validated.variants[0].runtime;
    const rec: ModelRecord = {
      modelId: validated.id,
      runtime: primaryRuntime,
      state: 'not-downloaded',
      downloadedBytes: 0,
      totalBytes: validated.variants[0].approxDownloadMB * 1024 * 1024,
      lastProgress: 0,
      lastUpdatedAt: Date.now(),
      isCustom: true,
      customConfig: validated,
    };
    this.records.set(this.recordKey(validated.id, primaryRuntime), rec);
    await saveModelRecord(rec);
    this.emit();
    return validated;
  }

  async unregisterCustomModel(modelId: string): Promise<void> {
    const model = getModelById(modelId);
    if (!model?.isCustom) return;
    if (this.status.modelId === modelId) {
      await this.unloadActiveModel();
    }
    for (const v of model.variants) {
      await this.deleteCachedModel(modelId, v.runtime);
      await deleteModelRecord(modelId, v.runtime);
      this.records.delete(this.recordKey(modelId, v.runtime));
    }
    removeCustomModel(modelId);
    this.emit();
  }

  cancelLoadOrDownload(): void {
    this.cancelledLoadId = this.activeLoadId;
    if (this.loadAbortController) {
      this.loadAbortController.abort();
      this.loadAbortController = null;
    }
  }

  /**
   * Unloads any currently active model to keep memory usage low on 4 GB iPads,
   * then downloads (if needed) and initializes the requested model + runtime variant.
   */
  async loadModel(
    modelId: string,
    preferredRuntime?: RuntimeId,
    options?: {
      contextLength?: number;
      onProgress?: (event: ModelProgressEvent) => void;
    }
  ): Promise<ActiveModelStatus> {
    const model = getModelById(modelId);
    if (!model) {
      throw new LocalAIError('UNSUPPORTED_MODEL', `Unknown model ID: ${modelId}`);
    }

    if (!this.capabilities) {
      this.capabilities = await detectHardwareCapabilities();
    }

    const compat = assessModelCompatibility(model, this.capabilities);
    let variant: ModelRuntimeVariant | undefined;

    if (preferredRuntime) {
      variant = getVariantForRuntime(model, preferredRuntime, this.capabilities);
      if (!variant) {
        throw new LocalAIError(
          'UNSUPPORTED_RUNTIME',
          `${model.name} does not have a verified configuration for the ${preferredRuntime} runtime.`
        );
      }
    } else if (compat.recommendedVariant) {
      variant = compat.recommendedVariant;
    } else {
      throw new LocalAIError('UNSUPPORTED_MODEL', compat.summary);
    }

    const adapter = this.adapters[variant.runtime];
    const isAlreadyLoaded =
      this.status.modelId === model.id &&
      this.status.runtime === variant.runtime &&
      this.status.state === 'loaded';
    if (isAlreadyLoaded) {
      return this.getActiveStatus();
    }

    // Ask browser for persistent storage before downloading weights (best-effort, non-blocking)
    void requestPersistentStorage();

    // Cancel any prior in-flight load and enforce a single model in memory before creating a new controller
    this.cancelLoadOrDownload();
    const loadId = ++this.activeLoadId;
    if (this.activeAdapter || this.activeGenerationPromise || this.unloadPromise) {
      await this.unloadActiveModel();
    }
    if (this.activeLoadId !== loadId || this.cancelledLoadId === loadId) {
      throw new LocalAIError('ABORTED', 'Model loading cancelled.');
    }
    const controller = new AbortController();
    this.loadAbortController = controller;

    const key = this.recordKey(model.id, variant.runtime);
    const totalEstBytes = variant.approxDownloadMB * 1024 * 1024;

    this.status = {
      modelId: model.id,
      runtime: variant.runtime,
      backend: variant.backend,
      state: 'loading',
      progress: 0,
      progressText: `Preparing ${model.name}...`,
      initTimeMs: null,
      errorMessage: null,
      usingWorker: false,
    };

    const loadingRecord: ModelRecord = {
      modelId: model.id,
      runtime: variant.runtime,
      state: 'loading',
      downloadedBytes: 0,
      totalBytes: totalEstBytes,
      lastProgress: 0,
      lastUpdatedAt: Date.now(),
      isCustom: model.isCustom,
      customConfig: model.isCustom ? model : undefined,
    };
    this.records.set(key, loadingRecord);
    this.emit();

    let lastEmitAt = 0;
    let lastEmitPhase = '';

    try {
      const nextStatus = await adapter.initialize({
        model,
        variant,
        contextLength: Math.min(options?.contextLength ?? model.contextWindow, model.contextWindow),
        signal: controller.signal,
        onProgress: (evt) => {
          if (this.activeLoadId !== loadId || controller.signal.aborted) return;
          const recState = evt.phase === 'downloading' ? 'downloading' : evt.phase === 'ready' ? 'loaded' : 'loading';
          this.status = {
            ...this.status,
            state: recState,
            progress: evt.progress,
            progressText: evt.text,
          };
          const rec = this.records.get(key);
          if (rec) {
            this.records.set(key, {
              ...rec,
              state: recState,
              lastProgress: evt.progress,
              downloadedBytes: evt.loadedBytes ?? Math.round(evt.progress * totalEstBytes),
              totalBytes: evt.totalBytes ?? totalEstBytes,
              lastUpdatedAt: Date.now(),
            });
          }
          options?.onProgress?.(evt);
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const isBoundary = evt.phase !== lastEmitPhase || evt.progress <= 0 || evt.progress >= 1;
          if (isBoundary || now - lastEmitAt >= 80) {
            lastEmitAt = now;
            lastEmitPhase = evt.phase;
            this.emit();
          }
        },
      });

      if (this.activeLoadId !== loadId || controller.signal.aborted) {
        throw new LocalAIError('ABORTED', 'Model loading cancelled.');
      }

      this.activeAdapter = adapter;
      this.activeVariant = variant;
      this.status = nextStatus;

      const loadedRecord: ModelRecord = {
        modelId: model.id,
        runtime: variant.runtime,
        state: 'loaded',
        downloadedBytes: totalEstBytes,
        totalBytes: totalEstBytes,
        lastProgress: 1,
        lastUpdatedAt: Date.now(),
        cachedAt: Date.now(),
        lastInitTimeMs: nextStatus.initTimeMs ?? undefined,
        isCustom: model.isCustom,
        customConfig: model.isCustom ? model : undefined,
      };
      this.records.set(key, loadedRecord);
      await saveModelRecord(loadedRecord);
      this.emit();
      return this.getActiveStatus();
    } catch (err) {
      const normalized = normalizeAIError(err);
      // If a newer loadModel call already superseded this one, do not clobber its status.
      if (this.activeLoadId !== loadId) {
        throw normalized;
      }
      const isAborted = normalized.code === 'ABORTED';
      this.activeAdapter = null;
      this.activeVariant = null;

      this.status = {
        modelId: null,
        runtime: null,
        backend: null,
        state: isAborted ? 'not-downloaded' : 'failed',
        progress: 0,
        progressText: '',
        initTimeMs: null,
        errorMessage: isAborted ? null : normalized.message,
        usingWorker: false,
      };

      const failRecord: ModelRecord = {
        modelId: model.id,
        runtime: variant.runtime,
        state: isAborted ? 'not-downloaded' : 'failed',
        downloadedBytes: 0,
        totalBytes: totalEstBytes,
        lastProgress: 0,
        lastUpdatedAt: Date.now(),
        errorMessage: isAborted ? undefined : normalized.message,
        isCustom: model.isCustom,
        customConfig: model.isCustom ? model : undefined,
      };
      this.records.set(key, failRecord);
      await saveModelRecord(failRecord);
      this.emit();
      throw normalized;
    } finally {
      if (this.loadAbortController === controller) {
        this.loadAbortController = null;
      }
    }
  }

  unloadActiveModel(): Promise<void> {
    this.cancelLoadOrDownload();
    if (this.unloadPromise) {
      return this.unloadPromise;
    }

    let completed = false;
    const promise = (async () => {
      try {
        const prevModelId = this.status.modelId;
        const prevRuntime = this.status.runtime;
        const adapter = this.activeAdapter;

        if (this.activeGenerationPromise) {
          console.debug('[OAi][ModelManager] Stopping active generation before unloading model:', {
            modelId: prevModelId,
            runtime: prevRuntime,
          });
          adapter?.stop();
          await this.activeGenerationPromise;
        }

        if (adapter) {
          try {
            await adapter.unload();
          } catch (err) {
            console.warn('[OAi][ModelManager] Adapter unload threw during teardown:', {
              modelId: prevModelId,
              runtime: prevRuntime,
              error: err instanceof Error ? err.message : String(err),
            });
          }
          if (this.activeAdapter === adapter) {
            this.activeAdapter = null;
            this.activeVariant = null;
          }
        }

        if (prevModelId && prevRuntime) {
          const key = this.recordKey(prevModelId, prevRuntime);
          const existing = this.records.get(key);
          if (existing && existing.state === 'loaded') {
            const nextRec: ModelRecord = {
              ...existing,
              state: existing.cachedAt ? 'cached' : 'not-downloaded',
              lastUpdatedAt: Date.now(),
            };
            this.records.set(key, nextRec);
            await saveModelRecord(nextRec);
          }
        }

        this.status = { ...EMPTY_STATUS };
        this.emit();
      } finally {
        completed = true;
        this.unloadPromise = null;
      }
    })();

    if (!completed) {
      this.unloadPromise = promise;
    }
    return promise;
  }

  async deleteCachedModel(modelId: string, runtime: RuntimeId): Promise<void> {
    const model = getModelById(modelId);
    if (!model) return;
    if (this.status.modelId === modelId && this.status.runtime === runtime) {
      await this.unloadActiveModel();
    }
    const adapter = this.adapters[runtime];
    if (adapter.deleteModelCache) {
      for (const variant of model.variants.filter((v) => v.runtime === runtime)) {
        await adapter.deleteModelCache(variant);
      }
    }
    await deleteModelFiles(modelId, runtime);
    const key = this.recordKey(modelId, runtime);
    const nextRec: ModelRecord = {
      modelId,
      runtime,
      state: 'not-downloaded',
      downloadedBytes: 0,
      totalBytes: model.variants.find((v) => v.runtime === runtime)?.approxDownloadMB
        ? (model.variants.find((v) => v.runtime === runtime)!.approxDownloadMB * 1024 * 1024)
        : null,
      lastProgress: 0,
      lastUpdatedAt: Date.now(),
      isCustom: model.isCustom,
      customConfig: model.isCustom ? model : undefined,
    };
    this.records.set(key, nextRec);
    await saveModelRecord(nextRec);
    this.emit();
  }

  async generate(
    messages: FormattedChatMessage[],
    params: GenerationParams,
    options: {
      signal?: AbortSignal;
      onToken: (partialText: string, tokenDelta: string) => void;
    }
  ): Promise<GenerateResult> {
    if (this.unloadPromise) {
      throw new LocalAIError(
        'NO_MODEL_LOADED',
        'The active model is unloading. Wait for unloading to finish or reload a model.'
      );
    }
    if (this.activeGenerationPromise) {
      throw new LocalAIError(
        'GENERATION_FAILED',
        'Another response is still generating. Stop it or wait before sending again.'
      );
    }
    const adapter = this.activeAdapter;
    if (!adapter || this.status.state !== 'loaded') {
      throw new LocalAIError(
        'NO_MODEL_LOADED',
        'No local AI model is loaded. Open the model selector in the header to download and load a model.'
      );
    }

    let resolveSettled!: () => void;
    const settledPromise = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    this.activeGenerationPromise = settledPromise;

    let fatalError: LocalAIError | null = null;
    try {
      return await adapter.generate(messages, {
        params,
        signal: options.signal,
        onToken: options.onToken,
      });
    } catch (err) {
      const normalized = normalizeAIError(err, 'GENERATION_FAILED');
      console.error('[OAi][ModelManager] Generation failed:', {
        modelId: this.status.modelId,
        runtime: this.status.runtime,
        code: normalized.code,
        details: normalized.details ?? (err instanceof Error ? err.message : String(err)),
      });
      if (normalized.code === 'OUT_OF_MEMORY' || normalized.code === 'RESOURCE_DISPOSED') {
        fatalError = normalized;
      }
      throw normalized;
    } finally {
      if (this.activeGenerationPromise === settledPromise) {
        this.activeGenerationPromise = null;
      }
      resolveSettled();
      if (fatalError && this.activeAdapter === adapter) {
        await this.unloadActiveModel().catch((unloadErr) => {
          console.warn('[OAi][ModelManager] Cleanup unload after fatal generation error failed:', unloadErr);
        });
      }
    }
  }

  stop(): void {
    this.activeAdapter?.stop();
  }
}

export const modelManager = new ModelManager();
