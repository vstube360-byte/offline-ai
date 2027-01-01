export type AIErrorCode =
  | 'UNSUPPORTED_MODEL'
  | 'UNSUPPORTED_RUNTIME'
  | 'WEBGPU_INIT_FAILED'
  | 'WASM_INIT_FAILED'
  | 'DOWNLOAD_FAILED'
  | 'CORRUPT_MODEL'
  | 'OUT_OF_MEMORY'
  | 'RESOURCE_DISPOSED'
  | 'QUOTA_EXCEEDED'
  | 'INDEXEDDB_ERROR'
  | 'WORKER_CRASH'
  | 'CONTEXT_OVERFLOW'
  | 'GENERATION_FAILED'
  | 'OFFLINE_MISSING'
  | 'ABORTED'
  | 'NO_MODEL_LOADED'
  | 'UNKNOWN';

export class LocalAIError extends Error {
  readonly code: AIErrorCode;
  readonly recoverable: boolean;
  readonly details?: string;

  constructor(code: AIErrorCode, message: string, options?: { recoverable?: boolean; details?: string; cause?: unknown }) {
    super(message);
    this.name = 'LocalAIError';
    this.code = code;
    this.recoverable = options?.recoverable ?? true;
    this.details = options?.details;
    if (options?.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
  }
}

export function normalizeAIError(err: unknown, fallbackCode: AIErrorCode = 'UNKNOWN'): LocalAIError {
  if (err instanceof LocalAIError) return err;

  if (err instanceof DOMException && err.name === 'AbortError') {
    return new LocalAIError('ABORTED', 'Generation was stopped.', { recoverable: true, cause: err });
  }

  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'An unexpected local inference error occurred.';
  const lower = rawMsg.toLowerCase();

  if (lower.includes('abort') || lower.includes('interrupt') || lower.includes('cancel')) {
    return new LocalAIError('ABORTED', 'Operation cancelled.', { recoverable: true, details: rawMsg, cause: err });
  }

  if (lower.includes('quotaexceeded') || lower.includes('quota') || lower.includes('storage full') || lower.includes('no space')) {
    return new LocalAIError(
      'QUOTA_EXCEEDED',
      'Browser storage is full. Remove an unused cached model or clear old site data to free space.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (
    lower.includes('out of memory') ||
    lower.includes('insufficient memory') ||
    lower.includes('device was lost') ||
    lower.includes('device lost') ||
    lower.includes('gpudevicelost') ||
    lower.includes('oom') ||
    lower.includes('allocation failed') ||
    lower.includes('memory access out of bounds') ||
    lower.includes('failed to allocate') ||
    lower.includes('array buffer allocation')
  ) {
    return new LocalAIError(
      'OUT_OF_MEMORY',
      'Your GPU ran out of memory or reset while loading/running this model. Close other tabs or switch to a smaller model (such as Qwen2.5 0.5B or SmolLM2 360M).',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (
    lower.includes('already been disposed') ||
    lower.includes('has been disposed') ||
    lower.includes('object is disposed') ||
    lower.includes('was disposed') ||
    lower.includes('disposed object')
  ) {
    return new LocalAIError(
      'RESOURCE_DISPOSED',
      'A GPU or model resource was disposed while generating. Reload the model (or switch to a smaller model) to continue.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('webgpu') || lower.includes('shader-f16') || lower.includes('gpudevice') || lower.includes('adapter')) {
    return new LocalAIError(
      'WEBGPU_INIT_FAILED',
      'WebGPU could not initialize for this model. Your browser may not support the required GPU features (such as shader-f16). Try a q4f32 variant or the WASM runtime.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('wasm') || lower.includes('webassembly')) {
    return new LocalAIError(
      'WASM_INIT_FAILED',
      'WebAssembly runtime initialization failed. Ensure your browser allows WebAssembly execution and retry.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('indexeddb') || lower.includes('idb')) {
    return new LocalAIError(
      'INDEXEDDB_ERROR',
      'Local browser database access failed. Private browsing or storage restrictions may be active.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('worker')) {
    return new LocalAIError(
      'WORKER_CRASH',
      'The background inference worker stopped unexpectedly. Switching to a smaller model or reloading may recover.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('context') && (lower.includes('length') || lower.includes('overflow') || lower.includes('limit'))) {
    return new LocalAIError(
      'CONTEXT_OVERFLOW',
      'This conversation exceeds the active model context limit. Shorten the prompt or increase context length in Settings.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('corrupt') || lower.includes('invalid json') || lower.includes('unexpected token') || lower.includes('bad magic')) {
    return new LocalAIError(
      'CORRUPT_MODEL',
      'Cached model files appear incomplete or corrupted. Remove the model cache and download it again while online.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (
    (typeof navigator !== 'undefined' && !navigator.onLine) &&
    (lower.includes('fetch') || lower.includes('network') || lower.includes('failed to load'))
  ) {
    return new LocalAIError(
      'OFFLINE_MISSING',
      'You are offline and required model or runtime files are not cached on this device yet. Connect to the internet to download them once.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  if (lower.includes('fetch') || lower.includes('network') || lower.includes('404') || lower.includes('timeout')) {
    return new LocalAIError(
      'DOWNLOAD_FAILED',
      'Failed to download model files. Check your internet connection and confirm the model repository is accessible.',
      { recoverable: true, details: rawMsg, cause: err }
    );
  }

  return new LocalAIError(fallbackCode, rawMsg, { recoverable: true, details: rawMsg, cause: err });
}

export function formatErrorForUser(error: unknown): string {
  const normalized = normalizeAIError(error);
  return normalized.message;
}
