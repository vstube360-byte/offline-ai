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
  {
    id: 'gemma-3-1b-it',
    name: 'Gemma 3 1B Instruct',
    family: 'Gemma 3',
    description:
      'Compact Google Gemma 3 instruct model with natural conversation and low memory use (711 MB VRAM per WebLLM config).',
    parameterCount: '1B',
    parametersMillions: 1000,
    quantization: 'q4f16',
    contextWindow: 4096,
    categories: ['general', 'lightweight'],
    chatTemplate: 'gemma',
    license: 'Gemma Terms',
    tokenizerInfo: 'MLC bundled Gemma tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/gemma3-1b-it-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma3-1b-it-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma3-1b-it-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 560,
        approxMemoryMB: 711,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '711 MB VRAM per WebLLM config — lightest Gemma model for iPad and mobile WebGPU.',
      },
    ],
  },
  {
    id: 'gemma-2-2b-it',
    name: 'Gemma 2 2B Instruct',
    family: 'Gemma 2',
    description:
      'Well-rounded Google Gemma 2 conversational model with noticeably better tone, clarity, and writing than sub-1B models.',
    parameterCount: '2B',
    parametersMillions: 2600,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general'],
    chatTemplate: 'gemma',
    license: 'Gemma Terms',
    tokenizerInfo: 'MLC bundled Gemma tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/gemma-2-2b-it-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma-2-2b-it-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma-2-2b-it-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 1350,
        approxMemoryMB: 1895,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '1,895 MB VRAM per WebLLM config. Recommended for 8 GB+ devices / desktops.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma-2-2b-it-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma-2-2b-it-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 1650,
        approxMemoryMB: 2509,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,509 MB VRAM per WebLLM config; no shader-f16 required.',
      },
    ],
  },
  {
    id: 'llama-3.2-3b-instruct',
    name: 'Llama 3.2 3B Instruct',
    family: 'Llama 3.2',
    description:
      'Strong 3B instruction-tuned model from Meta with natural dialogue, summarization, and reliable formatting.',
    parameterCount: '3B',
    parametersMillions: 3210,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'reasoning'],
    chatTemplate: 'llama3',
    license: 'Llama 3.2 Community',
    tokenizerInfo: 'MLC bundled Llama 3 tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 1750,
        approxMemoryMB: 2264,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,264 MB VRAM per WebLLM config. Best suited to 8 GB+ devices / desktops.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Llama-3.2-3B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.2-3B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 2250,
        approxMemoryMB: 2952,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,952 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'qwen2.5-3b-instruct',
    name: 'Qwen2.5 3B Instruct',
    family: 'Qwen2.5',
    description:
      'High-clarity multilingual 3B model that produces much stronger explanations, writing, and multi-turn answers than 0.5B.',
    parameterCount: '3B',
    parametersMillions: 3090,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'coding'],
    chatTemplate: 'chatml',
    license: 'Qwen Research',
    tokenizerInfo: 'MLC bundled Qwen tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-3B-Instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-3B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 1850,
        approxMemoryMB: 2505,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,505 MB VRAM per WebLLM config. Best on 8 GB+ devices / desktops.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-3B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-3B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 2200,
        approxMemoryMB: 2894,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,894 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'qwen2.5-coder-3b-instruct',
    name: 'Qwen2.5 Coder 3B Instruct',
    family: 'Qwen2.5',
    description:
      'Dedicated 3B coding assistant that writes far cleaner HTML/CSS/JS, Python, and TypeScript than sub-1B coder models.',
    parameterCount: '3B',
    parametersMillions: 3090,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['coding'],
    chatTemplate: 'chatml',
    license: 'Qwen Research',
    tokenizerInfo: 'MLC bundled Qwen tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 1850,
        approxMemoryMB: 2505,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,505 MB VRAM per WebLLM config. Best on 8 GB+ devices / desktops.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-Coder-3B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-Coder-3B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 2200,
        approxMemoryMB: 2894,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '2,894 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'gemma-4-e2b-it',
    name: 'Gemma 4 E2B Instruct',
    family: 'Gemma 4',
    description:
      'Newer Google Gemma 4 E2B instruct model tuned for strong conversational quality on modern WebGPU hardware.',
    parameterCount: 'E2B',
    parametersMillions: 2800,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'reasoning'],
    chatTemplate: 'gemma',
    license: 'Gemma Terms',
    tokenizerInfo: 'MLC bundled Gemma tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/gemma-4-E2B-it-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma-4-E2B-it-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma-4-E2B-it-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 2100,
        approxMemoryMB: 3387,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '3,387 MB VRAM per WebLLM config. Desktop / 8 GB+ GPU recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma-4-E2B-it-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma-4-E2B-it-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 2450,
        approxMemoryMB: 3863,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '3,863 MB VRAM per WebLLM config; no shader-f16 required.',
      },
    ],
  },
  {
    id: 'qwen3-4b',
    name: 'Qwen3 4B',
    family: 'Qwen3',
    description:
      'Strong 4B dense reasoning and chat model that delivers fluent explanations, planning, and code on desktop WebGPU.',
    parameterCount: '4B',
    parametersMillions: 4020,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['reasoning', 'general', 'coding'],
    chatTemplate: 'qwen3',
    license: 'Apache-2.0',
    tokenizerInfo: 'MLC bundled Qwen3 tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
      thinkingMode: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-4B-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 2400,
        approxMemoryMB: 3432,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '3,432 MB VRAM per WebLLM config. Desktop / 8 GB+ GPU recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-4B-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-4B-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 3100,
        approxMemoryMB: 4328,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '4,328 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'phi-3.5-mini-instruct',
    name: 'Phi-3.5 Mini Instruct',
    family: 'Phi-3.5',
    description:
      'Microsoft 3.8B instruct model with crisp reasoning, coding, and structured prose on capable GPUs.',
    parameterCount: '3.8B',
    parametersMillions: 3820,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['reasoning', 'general', 'coding'],
    chatTemplate: 'phi3',
    license: 'MIT',
    tokenizerInfo: 'MLC bundled Phi-3 tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Phi-3.5-mini-instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Phi-3.5-mini-instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Phi-3.5-mini-instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 2300,
        approxMemoryMB: 3672,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '3,672 MB VRAM per WebLLM config. Desktop / 8 GB+ GPU recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Phi-3.5-mini-instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Phi-3.5-mini-instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 3200,
        approxMemoryMB: 5483,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,483 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'mistral-7b-instruct-v0.3',
    name: 'Mistral 7B Instruct v0.3',
    family: 'Mistral',
    description:
      'Capable heavyweight 7B conversational model for nuanced dialogue, creative writing, and long explanations on desktop GPUs.',
    parameterCount: '7B',
    parametersMillions: 7250,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general'],
    chatTemplate: 'mistral',
    license: 'Apache-2.0',
    tokenizerInfo: 'MLC bundled Mistral tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Mistral-7B-Instruct-v0.3-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Mistral-7B-Instruct-v0.3-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Mistral-7B-Instruct-v0.3-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 4100,
        approxMemoryMB: 4573,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '4,573 MB VRAM per WebLLM config. Desktop GPU with 8–16 GB RAM/VRAM recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Mistral-7B-Instruct-v0.3-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Mistral-7B-Instruct-v0.3-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 4900,
        approxMemoryMB: 5619,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,619 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'llama-3.1-8b-instruct',
    name: 'Llama 3.1 8B Instruct',
    family: 'Llama 3.1',
    description:
      'Flagship open-weight 8B conversational model with rich answers, strong instruction following, and fluent multi-turn chat.',
    parameterCount: '8B',
    parametersMillions: 8030,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'reasoning'],
    chatTemplate: 'llama3',
    license: 'Llama 3.1 Community',
    tokenizerInfo: 'MLC bundled Llama 3 tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.1-8B-Instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Llama-3.1-8B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.1-8B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 4600,
        approxMemoryMB: 5001,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,001 MB VRAM per WebLLM config. Desktop GPU with 8–16 GB VRAM/RAM required.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Llama-3.1-8B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Llama-3.1-8B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 5400,
        approxMemoryMB: 6101,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '6,101 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'qwen2.5-7b-instruct',
    name: 'Qwen2.5 7B Instruct',
    family: 'Qwen2.5',
    description:
      'Heavyweight multilingual 7B instruct model excelling at chat, structured output, math, and web development code.',
    parameterCount: '7B',
    parametersMillions: 7610,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'coding'],
    chatTemplate: 'chatml',
    license: 'Apache-2.0',
    tokenizerInfo: 'MLC bundled Qwen tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-7B-Instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-7B-Instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-7B-Instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 4500,
        approxMemoryMB: 5107,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,107 MB VRAM per WebLLM config. Desktop GPU with 8–16 GB VRAM/RAM required.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen2.5-7B-Instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen2.5-7B-Instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 5300,
        approxMemoryMB: 5900,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,900 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'qwen3-8b',
    name: 'Qwen3 8B',
    family: 'Qwen3',
    description:
      'High-capability 8B Qwen3 reasoning and dialogue model for strong coding, analysis, and natural conversation on desktops.',
    parameterCount: '8B',
    parametersMillions: 8190,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['reasoning', 'general', 'coding'],
    chatTemplate: 'qwen3',
    license: 'Apache-2.0',
    tokenizerInfo: 'MLC bundled Qwen3 tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-8B-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
      thinkingMode: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-8B-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-8B-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 4900,
        approxMemoryMB: 5696,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,696 MB VRAM per WebLLM config. Desktop GPU with 12–16 GB RAM/VRAM recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Qwen3-8B-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Qwen3-8B-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 5900,
        approxMemoryMB: 6853,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '6,853 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'deepseek-r1-distill-llama-8b',
    name: 'DeepSeek-R1 Distill Llama 8B',
    family: 'DeepSeek-R1',
    description:
      'Step-by-step reasoning 8B model distilled from DeepSeek-R1 onto Llama 3.1 8B. Best for complex math, logic, and code.',
    parameterCount: '8B',
    parametersMillions: 8030,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['reasoning', 'coding'],
    chatTemplate: 'llama3',
    license: 'MIT',
    tokenizerInfo: 'MLC bundled Llama 3 tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/DeepSeek-R1-Distill-Llama-8B-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
      thinkingMode: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'DeepSeek-R1-Distill-Llama-8B-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/DeepSeek-R1-Distill-Llama-8B-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 4600,
        approxMemoryMB: 5001,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '5,001 MB VRAM per WebLLM config. Desktop GPU with 8–16 GB VRAM/RAM required.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'DeepSeek-R1-Distill-Llama-8B-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/DeepSeek-R1-Distill-Llama-8B-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 5400,
        approxMemoryMB: 6101,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '6,101 MB VRAM per WebLLM config.',
      },
    ],
  },
  {
    id: 'gemma-2-9b-it',
    name: 'Gemma 2 9B Instruct',
    family: 'Gemma 2',
    description:
      'Heavyweight Google Gemma 2 9B conversational model offering standout fluency and depth on high-RAM desktop GPUs.',
    parameterCount: '9B',
    parametersMillions: 9240,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'reasoning'],
    chatTemplate: 'gemma',
    license: 'Gemma Terms',
    tokenizerInfo: 'MLC bundled Gemma tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/gemma-2-9b-it-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma-2-9b-it-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma-2-9b-it-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 5600,
        approxMemoryMB: 6422,
        requiresShaderF16: true,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '6,422 MB VRAM per WebLLM config. High-RAM desktop GPU (16 GB+) recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'gemma-2-9b-it-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/gemma-2-9b-it-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 6900,
        approxMemoryMB: 8383,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '8,383 MB VRAM per WebLLM config. High-RAM desktop GPU only.',
      },
    ],
  },
  {
    id: 'phi-3.5-vision-instruct',
    name: 'Phi-3.5 Vision Instruct',
    family: 'Phi-3.5',
    description:
      'Multimodal vision-language model for analyzing attached images, screenshots, diagrams, and photos locally via WebGPU.',
    parameterCount: '4.2B',
    parametersMillions: 4200,
    quantization: 'q4f16 / q4f32',
    contextWindow: 4096,
    categories: ['general', 'experimental'],
    chatTemplate: 'phi3',
    license: 'MIT',
    tokenizerInfo: 'MLC bundled Phi-3.5 Vision tokenizer',
    sourceUrl: 'https://huggingface.co/mlc-ai/Phi-3.5-vision-instruct-q4f16_1-MLC',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: true,
      vision: true,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Phi-3.5-vision-instruct-q4f16_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Phi-3.5-vision-instruct-q4f16_1-MLC',
        quantization: 'q4f16_1',
        approxDownloadMB: 2400,
        approxMemoryMB: 4522,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '4,522 MB VRAM per WebLLM config (VLM). Desktop GPU with 8 GB+ VRAM/RAM recommended.',
      },
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'Phi-3.5-vision-instruct-q4f32_1-MLC',
        sourceUrl: 'https://huggingface.co/mlc-ai/Phi-3.5-vision-instruct-q4f32_1-MLC',
        quantization: 'q4f32_1',
        approxDownloadMB: 3600,
        approxMemoryMB: 7051,
        requiresShaderF16: false,
        tokenizerInfo: 'MLC bundled tokenizer.json',
        notes: '7,051 MB VRAM per WebLLM config (VLM). High-RAM desktop GPU required.',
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
