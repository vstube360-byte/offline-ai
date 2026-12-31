import {
  AutoModelForCausalLM,
  AutoTokenizer,
  InterruptableStoppingCriteria,
  TextStreamer,
  env,
} from '@huggingface/transformers';

type WorkerRequest =
  | {
      type: 'init';
      requestId: string;
      modelId: string;
      backend: 'webgpu' | 'wasm';
      dtype: string;
    }
  | {
      type: 'generate';
      requestId: string;
      messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
      params: {
        temperature: number;
        topP: number;
        topK: number;
        maxNewTokens: number;
        repetitionPenalty: number;
      };
    }
  | { type: 'stop' }
  | { type: 'unload'; requestId: string };

// Browser-only caching; never look for local filesystem models
env.allowLocalModels = false;
env.useBrowserCache = true;

let tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>> | null = null;
let model: Awaited<ReturnType<typeof AutoModelForCausalLM.from_pretrained>> | null = null;
let currentModelId: string | null = null;
let stoppingCriteria = new InterruptableStoppingCriteria();
let activeGenerateRequestId: string | null = null;

function formatFallbackChatML(messages: { role: string; content: string }[]): string {
  const parts = messages.map((m) => `<|im_start|>${m.role}\n${m.content}<|im_end|>`);
  parts.push('<|im_start|>assistant\n');
  return parts.join('\n');
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'stop') {
    stoppingCriteria.interrupt();
    return;
  }

  if (msg.type === 'unload') {
    try {
      stoppingCriteria.interrupt();
      if (model && typeof (model as unknown as { dispose?: () => Promise<void> | void }).dispose === 'function') {
        await (model as unknown as { dispose: () => Promise<void> | void }).dispose();
      }
      model = null;
      tokenizer = null;
      currentModelId = null;
      self.postMessage({ type: 'unloaded', requestId: msg.requestId });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Failed to unload Transformers.js model.',
      });
    }
    return;
  }

  if (msg.type === 'init') {
    const start = performance.now();
    try {
      if (model && currentModelId && currentModelId !== msg.modelId) {
        if (typeof (model as unknown as { dispose?: () => Promise<void> | void }).dispose === 'function') {
          await (model as unknown as { dispose: () => Promise<void> | void }).dispose();
        }
        model = null;
        tokenizer = null;
      }

      const fileProgress = new Map<string, { loaded: number; total: number }>();

      const onProgress = (info: {
        status?: string;
        file?: string;
        progress?: number;
        loaded?: number;
        total?: number;
      }) => {
        if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
          fileProgress.set(info.file, { loaded: info.loaded, total: info.total });
        }
        let loadedSum = 0;
        let totalSum = 0;
        for (const entry of fileProgress.values()) {
          loadedSum += entry.loaded;
          totalSum += entry.total;
        }
        const ratio =
          totalSum > 0
            ? Math.min(1, loadedSum / totalSum)
            : typeof info.progress === 'number'
              ? Math.min(1, info.progress / 100)
              : 0;

        self.postMessage({
          type: 'progress',
          requestId: msg.requestId,
          phase: info.status === 'initiate' || info.status === 'download' || info.status === 'progress' ? 'downloading' : 'loading',
          progress: ratio,
          text: info.file ? `Loading ${info.file}` : info.status || 'Preparing model...',
          loadedBytes: loadedSum || undefined,
          totalBytes: totalSum || null,
        });
      };

      tokenizer = await AutoTokenizer.from_pretrained(msg.modelId, {
        progress_callback: onProgress,
      });

      model = await AutoModelForCausalLM.from_pretrained(msg.modelId, {
        dtype: msg.dtype as 'q4' | 'q8' | 'fp16' | 'fp32',
        device: msg.backend,
        progress_callback: onProgress,
      });

      currentModelId = msg.modelId;
      const initTimeMs = Math.round(performance.now() - start);
      self.postMessage({
        type: 'ready',
        requestId: msg.requestId,
        initTimeMs,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Transformers.js initialization failed.',
      });
    }
    return;
  }

  if (msg.type === 'generate') {
    if (!model || !tokenizer) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: 'No Transformers.js model is loaded.',
      });
      return;
    }

    activeGenerateRequestId = msg.requestId;
    stoppingCriteria = new InterruptableStoppingCriteria();
    const startTime = performance.now();
    let firstTokenTime: number | null = null;
    let tokenCount = 0;
    let accumulated = '';

    try {
      let promptText: string;
      if (typeof tokenizer.apply_chat_template === 'function') {
        try {
          const templated = tokenizer.apply_chat_template(msg.messages, {
            tokenize: false,
            add_generation_prompt: true,
          });
          promptText = typeof templated === 'string' ? templated : formatFallbackChatML(msg.messages);
        } catch {
          promptText = formatFallbackChatML(msg.messages);
        }
      } else {
        promptText = formatFallbackChatML(msg.messages);
      }

      const inputs = tokenizer(promptText, { add_special_tokens: false });

      const streamer = new TextStreamer(tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (delta: string) => {
          if (activeGenerateRequestId !== msg.requestId) return;
          if (!delta) return;
          if (firstTokenTime === null) {
            firstTokenTime = performance.now();
          }
          tokenCount += 1;
          accumulated += delta;
          self.postMessage({
            type: 'token',
            requestId: msg.requestId,
            delta,
            text: accumulated,
          });
        },
      });

      const doSample = msg.params.temperature > 0;
      await model.generate({
        ...inputs,
        max_new_tokens: msg.params.maxNewTokens,
        do_sample: doSample,
        ...(doSample
          ? {
              temperature: msg.params.temperature,
              top_p: msg.params.topP,
              top_k: msg.params.topK,
            }
          : {}),
        repetition_penalty: msg.params.repetitionPenalty,
        streamer,
        stopping_criteria: stoppingCriteria,
      });

      const totalTimeMs = Math.round(performance.now() - startTime);
      const ttftMs = firstTokenTime !== null ? Math.round(firstTokenTime - startTime) : totalTimeMs;
      const genSeconds = Math.max(0.001, (totalTimeMs - (firstTokenTime !== null ? firstTokenTime - startTime : 0)) / 1000);
      const wasStopped = Boolean(stoppingCriteria.interrupted);
      const finishReason: 'stop' | 'length' | 'abort' = wasStopped
        ? 'abort'
        : tokenCount >= msg.params.maxNewTokens
          ? 'length'
          : 'stop';

      self.postMessage({
        type: 'done',
        requestId: msg.requestId,
        text: accumulated,
        stopped: wasStopped,
        metrics: {
          timeToFirstTokenMs: ttftMs,
          totalTimeMs,
          outputTokens: tokenCount,
          tokensPerSecond: Number((tokenCount / genSeconds).toFixed(1)),
          finishReason,
        },
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        requestId: msg.requestId,
        message: err instanceof Error ? err.message : 'Transformers.js generation failed.',
      });
    } finally {
      if (activeGenerateRequestId === msg.requestId) {
        activeGenerateRequestId = null;
      }
    }
  }
};
