import type { HardwareCapabilities } from '../../types.ts';

interface GPUAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

interface GPUAdapterLike {
  features?: Set<string>;
  limits?: {
    maxBufferSize?: number;
    maxStorageBufferBindingSize?: number;
  };
  info?: GPUAdapterInfoLike;
  requestAdapterInfo?: () => Promise<GPUAdapterInfoLike>;
}

interface NavigatorWithGPU extends Omit<Navigator, 'gpu'> {
  gpu?: {
    requestAdapter: (options?: { powerPreference?: string }) => Promise<GPUAdapterLike | null>;
  };
  deviceMemory?: number;
}

// Minimal valid WASM module testing SIMD (v128) support
const WASM_SIMD_BYTES = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253,
  15, 253, 98, 11,
]);

function detectWasmSimd(): boolean {
  try {
    return typeof WebAssembly === 'object' && WebAssembly.validate(WASM_SIMD_BYTES);
  } catch {
    return false;
  }
}

export async function detectHardwareCapabilities(): Promise<HardwareCapabilities> {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as NavigatorWithGPU;
  const ua = nav.userAgent ?? '';

  // Note: heuristics are only advisory hints, never proof of model compatibility.
  const isTouchMac =
    typeof navigator !== 'undefined' &&
    /Macintosh/.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  const isIPadLikely = /iPad/.test(ua) || isTouchMac;
  const isSafariLikely = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS/.test(ua);

  const indexedDBSupported = typeof indexedDB !== 'undefined';
  const cacheAPISupported = typeof caches !== 'undefined';
  const workerSupported = typeof Worker !== 'undefined';
  const sharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';
  const crossOriginIsolated = typeof globalThis.crossOriginIsolated === 'boolean' ? globalThis.crossOriginIsolated : false;
  const wasmAvailable = typeof WebAssembly === 'object' && typeof WebAssembly.compile === 'function';
  const wasmSimd = wasmAvailable ? detectWasmSimd() : false;
  const wasmThreads = wasmAvailable && sharedArrayBuffer && crossOriginIsolated;

  const deviceMemoryGB =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;
  const hardwareConcurrency =
    typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;

  // Real WebGPU probe
  const webgpu: HardwareCapabilities['webgpu'] = {
    available: false,
    hasShaderF16: false,
  };

  if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
    try {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (adapter) {
        webgpu.available = true;
        webgpu.hasShaderF16 = Boolean(adapter.features && adapter.features.has('shader-f16'));
        if (adapter.limits?.maxBufferSize) {
          webgpu.maxBufferSizeMB = Math.round(adapter.limits.maxBufferSize / (1024 * 1024));
        }
        if (adapter.limits?.maxStorageBufferBindingSize) {
          webgpu.maxStorageBufferBindingSizeMB = Math.round(
            adapter.limits.maxStorageBufferBindingSize / (1024 * 1024)
          );
        }
        let info: GPUAdapterInfoLike | undefined = adapter.info;
        if (!info && typeof adapter.requestAdapterInfo === 'function') {
          try {
            info = await adapter.requestAdapterInfo();
          } catch {
            // Safari may restrict adapter info
          }
        }
        if (info) {
          webgpu.vendor = info.vendor || undefined;
          webgpu.architecture = info.architecture || undefined;
          webgpu.adapterName = info.description || info.device || undefined;
        }
      } else {
        webgpu.error = 'navigator.gpu.requestAdapter() returned null';
      }
    } catch (err) {
      webgpu.error = err instanceof Error ? err.message : 'WebGPU probe failed';
    }
  } else {
    webgpu.error = 'WebGPU API is not exposed in this browser';
  }

  // Real storage quota estimate
  const storage: HardwareCapabilities['storage'] = {
    quotaBytes: null,
    usageBytes: null,
    availableBytes: null,
    persisted: null,
  };

  if (nav.storage) {
    try {
      if (typeof nav.storage.estimate === 'function') {
        const est = await nav.storage.estimate();
        storage.quotaBytes = typeof est.quota === 'number' ? est.quota : null;
        storage.usageBytes = typeof est.usage === 'number' ? est.usage : null;
        if (storage.quotaBytes !== null && storage.usageBytes !== null) {
          storage.availableBytes = Math.max(0, storage.quotaBytes - storage.usageBytes);
        }
      }
      if (typeof nav.storage.persisted === 'function') {
        storage.persisted = await nav.storage.persisted();
      }
    } catch {
      // ignore storage estimate errors
    }
  }

  // Conservative memory budget guidance (Safari does not expose deviceMemory).
  let estimatedSafeMemoryMB = 1500;
  if (isIPadLikely) {
    // Target device: iPad 10th Gen has 4 GB unified RAM; Safari tab budgets are tight.
    estimatedSafeMemoryMB = 950;
  } else if (deviceMemoryGB !== null) {
    if (deviceMemoryGB <= 4) {
      estimatedSafeMemoryMB = 950;
    } else if (deviceMemoryGB <= 8) {
      estimatedSafeMemoryMB = 2200;
    } else {
      estimatedSafeMemoryMB = 4096;
    }
  }

  const warnings: string[] = [];
  if (!webgpu.available) {
    warnings.push(
      'WebGPU is unavailable in this browser. Only WASM CPU inference (Transformers.js) can run, and larger models will be slow.'
    );
  } else if (!webgpu.hasShaderF16) {
    warnings.push(
      'WebGPU shader-f16 is not reported by this GPU adapter. Use q4f32 or q4 ONNX variants instead of q4f16.'
    );
  }
  if (isIPadLikely && isSafariLikely) {
    warnings.push(
      'iPadOS Safari enforces strict per-tab memory limits and may evict cached website data under storage pressure. Prefer models under ~1 GB RAM (e.g., SmolLM2 360M or 135M).'
    );
  }
  if (!crossOriginIsolated) {
    warnings.push(
      'Cross-Origin Isolation (COOP/COEP) is inactive, so multi-threaded WASM (SharedArrayBuffer) is unavailable. WASM inference runs single-threaded.'
    );
  }
  if (!indexedDBSupported) {
    warnings.push('IndexedDB is unavailable. Conversations cannot persist across reloads.');
  }
  if (!cacheAPISupported) {
    warnings.push('Cache API is unavailable. Model weight caching for offline use may not persist.');
  }

  return {
    checkedAt: Date.now(),
    userAgent: ua,
    isIPadLikely,
    isSafariLikely,
    isOnline: typeof nav.onLine === 'boolean' ? nav.onLine : true,
    webgpu,
    wasm: {
      available: wasmAvailable,
      simd: wasmSimd,
      threads: wasmThreads,
    },
    sharedArrayBuffer,
    crossOriginIsolated,
    workerSupported,
    indexedDBSupported,
    cacheAPISupported,
    storage,
    deviceMemoryGB,
    hardwareConcurrency,
    estimatedSafeMemoryMB,
    warnings,
  };
}
