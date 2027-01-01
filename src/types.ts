export type ThemeMode = 'dark' | 'light';
export type AccentColor = 'indigo' | 'emerald' | 'amber' | 'rose' | 'mono';
export type FontSizeScale = 'small' | 'medium' | 'large';
export type MessageDensity = 'compact' | 'comfortable' | 'spacious';
export type SettingsTab = 'appearance' | 'chat' | 'generation' | 'memory' | 'storage' | 'about';
export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageStatus = 'complete' | 'streaming' | 'stopped' | 'error';
export type MessageFeedback = 'up' | 'down' | null;

export type RuntimeId = 'webllm' | 'transformers' | 'onnx';
export type BackendId = 'webgpu' | 'wasm';
export type ModelCategory = 'general' | 'reasoning' | 'coding' | 'lightweight' | 'experimental';
export type ModelDownloadState =
  | 'not-downloaded'
  | 'downloading'
  | 'downloaded'
  | 'cached'
  | 'loading'
  | 'loaded'
  | 'failed';

export type CompatibilityLevel = 'recommended' | 'compatible' | 'caution' | 'unsupported';

export interface GenerationParams {
  systemPrompt: string;
  temperature: number;
  topP: number;
  topK: number;
  maxNewTokens: number;
  repetitionPenalty: number;
  contextLength: number;
}

export interface MemoryItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface Folder {
  id: string;
  name: string;
  systemPrompt?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentColor;
  fontSize: FontSizeScale;
  density: MessageDensity;
  enterToSend: boolean;
  showTimestamps: boolean;
  markdownRendering: boolean;
  syntaxHighlighting: boolean;
  autoScroll: boolean;
  memoryEnabled: boolean;
  memories: MemoryItem[];
  selectedModelId: string | null;
  selectedRuntime: RuntimeId | null;
  generation: GenerationParams;
}

export interface GenerationMetrics {
  initTimeMs?: number;
  timeToFirstTokenMs?: number;
  totalTimeMs?: number;
  outputTokens?: number;
  tokensPerSecond?: number;
  modelId?: string;
  runtime?: RuntimeId;
  backend?: BackendId;
  finishReason?: 'stop' | 'length' | 'abort';
}

export interface ChatAttachment {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  content: string;
  estimatedTokens: number;
  truncated?: boolean;
  kind?: 'text' | 'image' | 'document';
  dataUrl?: string;
  width?: number;
  height?: number;
  pageCount?: number;
}

export type ToolName =
  | 'list_files'
  | 'read_file'
  | 'search_documents'
  | 'search_conversations'
  | 'calculate';

export interface ToolExecutionRecord {
  id: string;
  tool: ToolName;
  args: Record<string, string | number | boolean>;
  status: 'ok' | 'error';
  summary: string;
  output: string;
  durationMs: number;
}

export interface DocumentContextEntry {
  id: string;
  name: string;
  kind: 'text' | 'document';
  pageCount?: number;
  totalChars: number;
  includedChars: number;
  usedRag: boolean;
  selectedChunks?: number;
  totalChunks?: number;
  truncated?: boolean;
}

export interface MessageVersion {
  content: string;
  createdAt: number;
  status: MessageStatus;
  errorMessage?: string;
  feedback?: MessageFeedback;
  modelId?: string;
  runtime?: RuntimeId;
  metrics?: GenerationMetrics;
  toolResults?: ToolExecutionRecord[];
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAt: number;
  status: MessageStatus;
  errorMessage?: string;
  feedback?: MessageFeedback;
  modelId?: string;
  runtime?: RuntimeId;
  metrics?: GenerationMetrics;
  estimatedTokens?: number;
  attachments?: ChatAttachment[];
  toolResults?: ToolExecutionRecord[];
  versions?: MessageVersion[];
  activeVersionIndex?: number;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  preview: string;
  modelId?: string | null;
  runtime?: RuntimeId | null;
  pinned?: boolean;
  folderId?: string | null;
}

export interface CanvasDocument {
  id: string;
  title: string;
  language: string;
  content: string;
  mode: 'edit' | 'preview';
}

export interface SearchMatchResult {
  conversationId: string;
  messageId: string;
  snippet: string;
  matchCount: number;
}

export interface StorageStats {
  conversationCount: number;
  messageCount: number;
  bytesUsed: number;
  usingFallback: boolean;
  quotaBytes?: number | null;
  usageBytes?: number | null;
  persisted?: boolean | null;
  cachedModelCount?: number;
}

export interface ToastItem {
  id: string;
  message: string;
  exiting?: boolean;
}

export type MenuIconName =
  | 'edit'
  | 'trash'
  | 'download'
  | 'info'
  | 'copy'
  | 'refresh'
  | 'paperclip'
  | 'sliders'
  | 'alert'
  | 'cpu'
  | 'upload'
  | 'pin'
  | 'folder'
  | 'volume'
  | 'mic'
  | 'bookmark'
  | 'eye'
  | 'layout'
  | 'search';

export interface DropdownMenuItem {
  label?: string;
  icon?: MenuIconName;
  danger?: boolean;
  divider?: boolean;
  note?: string;
  onClick?: () => void;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: (() => void | Promise<void>) | null;
}

export interface ConversationDetailsInfo {
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  characterCount: number;
  estimatedTokens?: number;
  modelId?: string | null;
  runtime?: RuntimeId | null;
}

export interface RuntimeCapabilities {
  runtime: RuntimeId;
  available: boolean;
  backends: BackendId[];
  supportsStreaming: boolean;
  supportsStop: boolean;
  supportsWorker: boolean;
  supportsChatTemplate: boolean;
  supportsCacheInspection: boolean;
  supportedParams: {
    systemPrompt: boolean;
    temperature: boolean;
    topP: boolean;
    topK: boolean;
    maxNewTokens: boolean;
    repetitionPenalty: boolean;
    contextLength: boolean;
  };
  limitations: string[];
}

export interface ModelRuntimeVariant {
  runtime: RuntimeId;
  backend: BackendId;
  /** Verified runtime-specific model ID (e.g., WebLLM model_id or Hugging Face repo ID) */
  runtimeModelId: string;
  /** Verified source repository URL */
  sourceUrl: string;
  /** Dtype / quantization label for this runtime */
  quantization: string;
  /** Approximate download size in MB (verified where known) */
  approxDownloadMB: number;
  /** Approximate runtime RAM/VRAM required in MB */
  approxMemoryMB: number;
  /** Whether WebGPU shader-f16 extension is required */
  requiresShaderF16?: boolean;
  /** Optional model file list or entry point for ONNX/custom verification */
  modelFiles?: string[];
  /** Optional tokenizer source info */
  tokenizerInfo?: string;
  /** Runtime-specific notes or limitations */
  notes?: string;
}

export interface ModelConfig {
  id: string;
  name: string;
  family: string;
  description: string;
  parameterCount: string;
  parametersMillions: number;
  quantization: string;
  contextWindow: number;
  categories: ModelCategory[];
  chatTemplate: 'chatml' | 'llama3' | 'qwen3' | 'gemma' | 'phi3' | 'mistral' | 'custom';
  license?: string;
  tokenizerInfo: string;
  sourceUrl: string;
  /** Verified supported generation features */
  supportedFeatures: {
    streaming: boolean;
    systemPrompt: boolean;
    temperature: boolean;
    topP: boolean;
    topK: boolean;
    repetitionPenalty: boolean;
    thinkingMode?: boolean;
    vision?: boolean;
  };
  variants: ModelRuntimeVariant[];
  isCustom?: boolean;
}

export interface ModelRecord {
  modelId: string;
  runtime: RuntimeId;
  state: ModelDownloadState;
  downloadedBytes: number;
  totalBytes: number | null;
  lastProgress: number;
  lastUpdatedAt: number;
  cachedAt?: number;
  errorMessage?: string;
  lastInitTimeMs?: number;
  isCustom?: boolean;
  customConfig?: ModelConfig;
}

export interface ModelFileRecord {
  key: string; // `${modelId}::${runtime}::${fileName}`
  modelId: string;
  runtime: RuntimeId;
  fileName: string;
  sizeBytes: number;
  sha256?: string;
  verified: boolean;
  cachedAt: number;
}

export interface HardwareCapabilities {
  checkedAt: number;
  userAgent: string;
  isIPadLikely: boolean;
  isSafariLikely: boolean;
  isOnline: boolean;
  webgpu: {
    available: boolean;
    adapterName?: string;
    vendor?: string;
    architecture?: string;
    hasShaderF16: boolean;
    maxBufferSizeMB?: number;
    maxStorageBufferBindingSizeMB?: number;
    error?: string;
  };
  wasm: {
    available: boolean;
    simd: boolean;
    threads: boolean;
  };
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  workerSupported: boolean;
  indexedDBSupported: boolean;
  cacheAPISupported: boolean;
  storage: {
    quotaBytes: number | null;
    usageBytes: number | null;
    availableBytes: number | null;
    persisted: boolean | null;
  };
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  /** Conservative working memory estimate in MB for tab stability guidance */
  estimatedSafeMemoryMB: number;
  warnings: string[];
}

export interface CompatibilityAssessment {
  level: CompatibilityLevel;
  usable: boolean;
  recommendedVariant: ModelRuntimeVariant | null;
  variantAssessments: {
    variant: ModelRuntimeVariant;
    level: CompatibilityLevel;
    usable: boolean;
    reasons: string[];
  }[];
  summary: string;
}

export interface ModelProgressEvent {
  modelId: string;
  runtime: RuntimeId;
  phase: 'downloading' | 'loading' | 'compiling' | 'ready' | 'error';
  progress: number; // 0..1
  text: string;
  loadedBytes?: number;
  totalBytes?: number | null;
}

export interface ActiveModelStatus {
  modelId: string | null;
  runtime: RuntimeId | null;
  backend: BackendId | null;
  state: ModelDownloadState;
  progress: number;
  progressText: string;
  initTimeMs: number | null;
  errorMessage: string | null;
  usingWorker: boolean;
}
