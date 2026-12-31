import type {
  CompatibilityAssessment,
  CompatibilityLevel,
  HardwareCapabilities,
  ModelCategory,
  ModelConfig,
  ModelRuntimeVariant,
  RuntimeId,
} from '../../types.ts';

/**
 * Verified compact open-weight Model Registry.
 * Every WebLLM model_id, vram_required_MB, and Hugging Face URL below was verified
 * against the installed @mlc-ai/web-llm prebuiltAppConfig.model_list.
 * ONNX/Transformers.js entries reference verified onnx-community repositories.
 */
export const BUILTIN_MODELS: ModelConfig[] = [
  {
    id: 'smollm2-360m-instruct',
    name: 'SmolLM2 360M Instruct',
    family: 'SmolLM2',
    description:
      'Ultra-compact Hugging Face model well suited for constrained browser memory and iPad 10th Gen testing.',
    parameterCount: '360M',
    parametersMillions: 360,
    quantization: 'q4f16 / q4f32 / q4',
    contextWindow: 4096,
    categories: ['lightweight', 'general'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'BPE (SmolLM2 ChatML template)',
    sourceUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'SmolLM2-360M-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/SmolLM2-360M-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 210,
        approxMemoryMB: 376,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: 'Lowest VRAM WebLLM option in the 360M class (376 MB VRAM per WebLLM config).',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'SmolLM2-360M-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/SmolLM2-360M-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 260,
        approxMemoryMB: 580,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: 'Fallback WebGPU variant for adapters without shader-f16 (580 MB VRAM).',
      },
      {
        runtime: 'transformers',
        backend: 'wasm',
        runtimeModelId: 'onnx-community/SmolLM2-360M-Instruct-ONNX',
        sourceUrl: 'https://huggingface.co/onnx-community/SmolLM2-360M-Instruct-ONNX',
        quantization: 'q4',
        approxDownloadMB: 230,
        approxMemoryMB: 550,
        tokenizerInfo: 'Hugging Face tokenizer.json (AutoTokenizer)',
        notes: 'Runs on CPU via WASM when WebGPU is unavailable; slower than WebGPU.',
      },
    ],
  },
  {
    id: 'smollm2-135m-instruct',
    name: 'SmolLM2 135M Instruct',
    family: 'SmolLM2',
    description:
      'Smallest verified instruct model for very tight RAM limits and rapid browser startup checks. Output quality is basic.',
    parameterCount: '135M',
    parametersMillions: 135,
    quantization: 'q0f16 / q0f32 / q4',
    contextWindow: 4096,
    categories: ['lightweight', 'experimental'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'BPE (SmolLM2 ChatML template)',
    sourceUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'SmolLM2-135M-Instruct-q0f16-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/SmolLM2-135M-Instruct-q0f16-MLC',
        quantization: 'q0f16',
        approxDownloadMB: 270,
        approxMemoryMB: 360,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: 'Unquantized fp16 weights (360 MB VRAM per WebLLM config).',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'SmolLM2-135M-Instruct-q0f32-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/SmolLM2-135M-Instruct-q0f32-MLC',
        quantization: 'q0f32',
        approxDownloadMB: 540,
        approxMemoryMB: 719,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: 'fp32 fallback for GPUs without shader-f16 (719 MB VRAM).',
      },
    ],
  },
  {
    id: 'llama-3.2-1b-instruct',
    name: 'Llama 3.2 1B Instruct',
    family: 'Llama 3.2',
    description:
      'Compact 1B instruction-tuned model from Meta designed for on-device chat and prompt adherence.',
    parameterCount: '1B',
    parametersMillions: 1230,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general'],
    chatTemplate: 'llama3',
    license: 'Llama 3.2 Community',
    tokenizerInfo: 'Tiktoken BPE (Llama 3 chat template)',
    sourceUrl: 'https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 620,
        approxMemoryMB: 879,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '879 MB VRAM per WebLLM config. Close to iPad 10th Gen Safari memory ceiling.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Llama-3.2-1B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 760,
        approxMemoryMB: 1129,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,129 MB VRAM per WebLLM config; no shader-f16 required.',
      },
    ],
  },
  {
    id: 'qwen2.5-0.5b-instruct',
    name: 'Qwen2.5 0.5B Instruct',
    family: 'Qwen2.5',
    description:
      'Strong multilingual sub-1B instruct model with solid instruction following across general and structured tasks.',
    parameterCount: '0.5B',
    parametersMillions: 494,
    quantization: 'q4f16 / q4f32 / q4',
    contextWindow: 4096,
    categories: ['general', 'lightweight'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'Qwen BPE (ChatML template)',
    sourceUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 400,
        approxMemoryMB: 945,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '945 MB VRAM per WebLLM config (KV cache included).',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-0.5B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 520,
        approxMemoryMB: 1060,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,060 MB VRAM per WebLLM config; no shader-f16 required.',
      },
      {
        runtime: 'transformers',
        backend: 'wasm',
        runtimeModelId: 'onnx-community/Qwen2.5-0.5B-Instruct',
        sourceUrl: 'https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct',
        quantization: 'q4',
        approxDownloadMB: 360,
        approxMemoryMB: 780,
        tokenizerInfo: 'Hugging Face tokenizer.json (AutoTokenizer)',
        notes: 'WASM CPU fallback compatible with browsers lacking WebGPU.',
      },
    ],
  },
  {
    id: 'qwen2.5-coder-0.5b-instruct',
    name: 'Qwen2.5 Coder 0.5B Instruct',
    family: 'Qwen2.5',
    description:
      'Code-focused 0.5B model tuned for syntax assistance, small utility functions, and concise explanations.',
    parameterCount: '0.5B',
    parametersMillions: 494,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['coding', 'lightweight'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'Qwen BPE (ChatML template)',
    sourceUrl: 'https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 400,
        approxMemoryMB: 945,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '945 MB VRAM per WebLLM config.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-Coder-0.5B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-0.5B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 520,
        approxMemoryMB: 1060,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,060 MB VRAM per WebLLM config; no shader-f16 required.',
      },
    ],
  },
  {
    id: 'qwen3-0.6b',
    name: 'Qwen3 0.6B',
    family: 'Qwen3',
    description:
      'Next-gen 0.6B dense model supporting hybrid thinking/non-thinking reasoning output and multilingual dialogue.',
    parameterCount: '0.6B',
    parametersMillions: 596,
    quantization: 'q4f16 / q4f32 / q4',
    contextWindow: 4096,
    categories: ['reasoning', 'general'],
    chatTemplate: 'qwen3',
    license: 'Apache-2.0',
    tokenizerInfo: 'Qwen3 BPE (ChatML + think tags)',
    sourceUrl: 'https://huggingface.co/Qwen/Qwen3-0.6B',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
      thinkingMode: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-0.6B-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-0.6B-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 510,
        approxMemoryMB: 1403,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,403 MB VRAM per WebLLM config. May exceed 4 GB iPad Safari tab limits.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-0.6B-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-0.6B-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 690,
        approxMemoryMB: 1925,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,925 MB VRAM per WebLLM config. Recommended for desktop GPUs.',
      },
      {
        runtime: 'transformers',
        backend: 'webgpu',
        runtimeModelId: 'onnx-community/Qwen3-0.6B-ONNX',
        sourceUrl: 'https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX',
        quantization: 'q4',
        approxDownloadMB: 480,
        approxMemoryMB: 1100,
        tokenizerInfo: 'Hugging Face tokenizer.json (AutoTokenizer)',
        notes: 'ONNX export via Transformers.js (experimental on mobile WebGPU).',
      },
    ],
  },
  {
    id: 'qwen2.5-1.5b-instruct',
    name: 'Qwen2.5 1.5B Instruct',
    family: 'Qwen2.5',
    description:
      'Higher-capability 1.5B instruct model for general dialogue and coding. Best suited to 8 GB+ devices.',
    parameterCount: '1.5B',
    parametersMillions: 1540,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'coding'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'Qwen BPE (ChatML template)',
    sourceUrl: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 980,
        approxMemoryMB: 1630,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,630 MB VRAM per WebLLM config. High crash risk on 4 GB iPad Safari.',
      },
      {
        runtime: 'transformers',
        backend: 'webgpu',
        runtimeModelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
        sourceUrl: 'https://huggingface.co/onnx-community/Qwen2.5-1.5B-Instruct',
        quantization: 'q4',
        approxDownloadMB: 950,
        approxMemoryMB: 1850,
        tokenizerInfo: 'Hugging Face tokenizer.json (AutoTokenizer)',
        notes: 'ONNX export via Transformers.js. Desktop / high-RAM recommended.',
      },
    ],
  },
  {
    id: 'smollm2-1.7b-instruct',
    name: 'SmolLM2 1.7B Instruct',
    family: 'SmolLM2',
    description:
      'Largest SmolLM2 instruct variant offering noticeably better writing and reasoning on desktop GPUs.',
    parameterCount: '1.7B',
    parametersMillions: 1710,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'reasoning'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'BPE (SmolLM2 ChatML template)',
    sourceUrl: 'https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'SmolLM2-1.7B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/SmolLM2-1.7B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 1100,
        approxMemoryMB: 1774,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,774 MB VRAM per WebLLM config. High crash risk on 4 GB iPad Safari.',
      },
      {
        runtime: 'transformers',
        backend: 'webgpu',
        runtimeModelId: 'onnx-community/SmolLM2-1.7B-Instruct',
        sourceUrl: 'https://huggingface.co/onnx-community/SmolLM2-1.7B-Instruct',
        quantization: 'q4',
        approxDownloadMB: 1050,
        approxMemoryMB: 1950,
        tokenizerInfo: 'Hugging Face tokenizer.json (AutoTokenizer)',
        notes: 'Desktop / 8 GB+ RAM recommended.',
      },
    ],
  },
  {
    id: 'qwen3-1.7b',
    name: 'Qwen3 1.7B',
    family: 'Qwen3',
    description:
      'Capable 1.7B Qwen3 reasoning model. Requires substantial GPU memory; best suited to desktop WebGPU.',
    parameterCount: '1.7B',
    parametersMillions: 1720,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['reasoning', 'coding', 'experimental'],
    chatTemplate: 'qwen3',
    license: 'Apache-2.0',
    tokenizerInfo: 'Qwen3 BPE (ChatML + think tags)',
    sourceUrl: 'https://huggingface.co/Qwen/Qwen3-1.7B',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: true,
      repetitionPenalty: true,
      thinkingMode: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-1.7B-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 1180,
        approxMemoryMB: 2037,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,037 MB VRAM per WebLLM config. Not recommended on 4 GB iPad 10th Gen.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-1.7B-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 1450,
        approxMemoryMB: 2635,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,635 MB VRAM per WebLLM config. Desktop WebGPU only.',
      },
    ],
  },
];

const customModels = new Map<string, ModelConfig>();

export function getAllRegisteredModels(): ModelConfig[] {
  return [...BUILTIN_MODELS, ...Array.from(customModels.values())];
}

export function getModelById(modelId: string): ModelConfig | undefined {
  return BUILTIN_MODELS.find((m) => m.id === modelId) ?? customModels.get(modelId);
}

export function registerCustomModel(config: ModelConfig): ModelConfig {
  if (!config.id || !/^[a-z0-9][a-z0-9._-]{1,80}$/i.test(config.id)) {
    throw new Error('Model ID must be 2–81 alphanumeric characters (dots, hyphens, underscores allowed).');
  }
  if (!config.name.trim()) {
    throw new Error('Model name is required.');
  }
  if (!Array.isArray(config.variants) || config.variants.length === 0) {
    throw new Error('At least one runtime variant is required.');
  }
  for (const v of config.variants) {
    if (!v.runtimeModelId.trim()) {
      throw new Error('Each runtime variant requires a runtimeModelId.');
    }
    if (v.sourceUrl) {
      let parsed: URL;
      try {
        parsed = new URL(v.sourceUrl);
      } catch {
        throw new Error(`Invalid source URL: ${v.sourceUrl}`);
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Model source URLs must use https:// or http://.');
      }
    }
  }
  const normalized: ModelConfig = { ...config, isCustom: true };
  customModels.set(normalized.id, normalized);
  return normalized;
}

export function removeCustomModel(modelId: string): boolean {
  return customModels.delete(modelId);
}

export function hydrateCustomModels(configs: ModelConfig[]): void {
  customModels.clear();
  for (const cfg of configs) {
    if (cfg?.id && cfg?.variants?.length) {
      customModels.set(cfg.id, { ...cfg, isCustom: true });
    }
  }
}

export function getVariantForRuntime(
  model: ModelConfig,
  runtime: RuntimeId,
  caps?: HardwareCapabilities | null
): ModelRuntimeVariant | undefined {
  const matches = model.variants.filter((v) => v.runtime === runtime);
  if (matches.length === 0) return undefined;
  if (matches.length === 1 || !caps) return matches[0];

  // Prefer shader-f16 variant only when the adapter supports it
  const f16 = matches.find((v) => v.requiresShaderF16 && caps.webgpu.hasShaderF16);
  if (f16) return f16;
  const nonF16 = matches.find((v) => !v.requiresShaderF16);
  return nonF16 ?? matches[0];
}

export function assessVariantCompatibility(
  variant: ModelRuntimeVariant,
  caps: HardwareCapabilities
): { level: CompatibilityLevel; usable: boolean; reasons: string[] } {
  const reasons: string[] = [];

  if (variant.runtime === 'onnx') {
    reasons.push('Direct ONNX Runtime Web requires a pre-exported decoder graph and external tokenizer; use Transformers.js or WebLLM for chat models.');
    return { level: 'unsupported', usable: false, reasons };
  }

  if (variant.backend === 'webgpu') {
    if (!caps.webgpu.available) {
      reasons.push('WebGPU is unavailable in this browser.');
      return { level: 'unsupported', usable: false, reasons };
    }
    if (variant.requiresShaderF16 && !caps.webgpu.hasShaderF16) {
      reasons.push('Requires WebGPU shader-f16, which this adapter does not report.');
      return { level: 'unsupported', usable: false, reasons };
    }
  }

  if (variant.backend === 'wasm') {
    if (!caps.wasm.available) {
      reasons.push('WebAssembly is unavailable in this browser.');
      return { level: 'unsupported', usable: false, reasons };
    }
    reasons.push(
      caps.wasm.threads
        ? 'Runs on CPU via multi-threaded WASM (slower than WebGPU).'
        : 'Runs on CPU via single-threaded WASM (expect slow generation).'
    );
  }

  // Storage check
  if (caps.storage.availableBytes !== null) {
    const neededBytes = variant.approxDownloadMB * 1024 * 1024;
    if (caps.storage.availableBytes < neededBytes) {
      reasons.push(
        `Low available storage (${Math.round(caps.storage.availableBytes / (1024 * 1024))} MB free; ~${variant.approxDownloadMB} MB needed).`
      );
      return { level: 'caution', usable: true, reasons };
    }
  }

  // Memory guidance check
  if (variant.approxMemoryMB > caps.estimatedSafeMemoryMB * 1.4) {
    reasons.push(
      `Estimated memory (~${variant.approxMemoryMB} MB) significantly exceeds conservative tab budget (~${caps.estimatedSafeMemoryMB} MB). High risk of tab crash.`
    );
    return { level: 'caution', usable: true, reasons };
  }

  if (variant.approxMemoryMB > caps.estimatedSafeMemoryMB) {
    reasons.push(
      `Estimated memory (~${variant.approxMemoryMB} MB) is above the conservative budget (~${caps.estimatedSafeMemoryMB} MB). Close other tabs before loading.`
    );
    return { level: 'caution', usable: true, reasons };
  }

  if (variant.backend === 'webgpu' && variant.approxMemoryMB <= caps.estimatedSafeMemoryMB * 0.75) {
    reasons.push(`Good fit for available WebGPU (~${variant.approxMemoryMB} MB est. memory).`);
    return { level: 'recommended', usable: true, reasons };
  }

  if (variant.backend === 'wasm') {
    reasons.push('Compatible fallback backend; slower than GPU acceleration.');
    return { level: 'compatible', usable: true, reasons };
  }

  reasons.push(`Compatible (~${variant.approxMemoryMB} MB est. memory).`);
  return { level: 'compatible', usable: true, reasons };
}

export function assessModelCompatibility(
  model: ModelConfig,
  caps: HardwareCapabilities
): CompatibilityAssessment {
  const rank: Record<CompatibilityLevel, number> = {
    recommended: 3,
    compatible: 2,
    caution: 1,
    unsupported: 0,
  };

  const variantAssessments = model.variants.map((variant) => ({
    variant,
    ...assessVariantCompatibility(variant, caps),
  }));

  const sorted = [...variantAssessments].sort((a, b) => rank[b.level] - rank[a.level]);
  const best = sorted[0] ?? null;

  if (!best || !best.usable) {
    return {
      level: 'unsupported',
      usable: false,
      recommendedVariant: null,
      variantAssessments,
      summary: best?.reasons[0] ?? 'No compatible runtime variant for this browser.',
    };
  }

  return {
    level: best.level,
    usable: true,
    recommendedVariant: best.variant,
    variantAssessments,
    summary: best.reasons[0] ?? 'Compatible with this browser.',
  };
}

export function getModelFamilies(): string[] {
  const set = new Set<string>();
  for (const m of getAllRegisteredModels()) {
    set.add(m.family);
  }
  return Array.from(set).sort();
}

export function getModelCategories(): { id: ModelCategory; label: string }[] {
  return [
    { id: 'lightweight', label: 'Lightweight' },
    { id: 'general', label: 'General' },
    { id: 'coding', label: 'Coding' },
    { id: 'reasoning', label: 'Reasoning' },
    { id: 'experimental', label: 'Experimental' },
  ];
}
