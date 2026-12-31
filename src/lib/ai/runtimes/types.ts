import type {
  ActiveModelStatus,
  GenerationMetrics,
  GenerationParams,
  ModelConfig,
  ModelProgressEvent,
  ModelRuntimeVariant,
  RuntimeCapabilities,
  RuntimeId,
} from '../../../types.ts';
import type { FormattedChatMessage } from '../contextManager.ts';

export interface InitializeAdapterConfig {
  model: ModelConfig;
  variant: ModelRuntimeVariant;
  contextLength: number;
  signal?: AbortSignal;
  onProgress?: (event: ModelProgressEvent) => void;
}

export interface GenerateOptions {
  params: GenerationParams;
  signal?: AbortSignal;
  onToken: (partialText: string, tokenDelta: string) => void;
}

export interface GenerateResult {
  text: string;
  stopped: boolean;
  metrics: GenerationMetrics;
}

export interface InferenceAdapter {
  readonly runtimeId: RuntimeId;
  initialize(config: InitializeAdapterConfig): Promise<ActiveModelStatus>;
  generate(messages: FormattedChatMessage[], options: GenerateOptions): Promise<GenerateResult>;
  stop(): Promise<void> | void;
  unload(): Promise<void>;
  getStatus(): ActiveModelStatus;
  getCapabilities(): RuntimeCapabilities;
  hasModelInCache?(variant: ModelRuntimeVariant): Promise<boolean | null>;
  deleteModelCache?(variant: ModelRuntimeVariant): Promise<void>;
}
