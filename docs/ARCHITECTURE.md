# LocalMind Architecture & Offline AI Reference

LocalMind is an offline-first, multi-model, multi-runtime browser AI workspace designed with strict memory awareness for **iPad 10th Generation (Apple A14 Bionic, 4 GB RAM, iPadOS Safari)** as well as desktop WebGPU browsers.

No external AI API is called and no responses are mocked or hardcoded. When no local model is loaded, LocalMind prompts the user to open the Model Library and download/load a compatible model.

---

## 1. High-Level Architecture

```
src/
├── App.tsx                         # Main workspace controller (chat, streaming, edits, imports, modals)
├── types.ts                        # Shared domain types (models, runtimes, capabilities, IndexedDB records)
├── hooks/
│   ├── useOnlineStatus.ts          # Reactive navigator.onLine listener
│   └── usePWAInstall.ts            # beforeinstallprompt + iOS Safari install guide hook
├── components/                     # Existing LocalMind UI (Header, Sidebar, Composer, MessageList, Modals)
│   ├── ModelLibraryModal.tsx       # Search, filter, compatibility badges, download/load/unload, custom model form
│   └── SettingsModal.tsx           # General, Appearance, Generation, Storage (import/export), About (PWA + Diagnostics)
├── workers/
│   ├── webllm.worker.ts            # WebWorkerMLCEngineHandler for off-main-thread WebLLM execution
│   └── transformers.worker.ts      # AutoTokenizer + AutoModelForCausalLM + TextStreamer worker
└── lib/
    ├── storage.ts                  # IndexedDB v2 + in-memory fallback + JSON import validation
    ├── title.ts                    # Deterministic conversation title derivation
    └── ai/
        ├── capabilities.ts         # Real WebGPU/WASM/SIMD/threads/storage/memory detection
        ├── registry.ts             # Verified Model Registry + custom registration + compatibility scoring
        ├── contextManager.ts       # Sliding-window token budget manager (system prompt + newest turns)
        ├── errorHandler.ts         # Normalized AI error codes and user-facing recovery guidance
        ├── modelManager.ts         # Singleton orchestrator (single model in memory, cache checks, switching)
        └── runtimes/
            ├── types.ts            # Unified InferenceAdapter contract
            ├── webllmAdapter.ts    # @mlc-ai/web-llm adapter (WebGPU, worker + main-thread fallback)
            ├── transformersAdapter.ts # @huggingface/transformers adapter (WebGPU/WASM worker)
            └── onnxAdapter.ts      # onnxruntime-web backend validator (honest non-chat-loop notice)
```

---

## 2. Model Registry Format

Models live in `src/lib/ai/registry.ts` (`BUILTIN_MODELS`). Every built-in WebLLM `runtimeModelId`, `approxMemoryMB`, and `sourceUrl` was verified against the installed `@mlc-ai/web-llm` `prebuiltAppConfig.model_list`. Transformers.js ONNX entries reference verified `onnx-community/*` repositories.

Each `ModelConfig` defines:
- `id`, `name`, `family`, `description`, `parameterCount`, `parametersMillions`, `quantization`, `contextWindow`
- `categories` (`lightweight`, `general`, `coding`, `reasoning`, `experimental`)
- `chatTemplate`, `license`, `tokenizerInfo`, `sourceUrl`
- `supportedFeatures` (`streaming`, `systemPrompt`, `temperature`, `topP`, `topK`, `repetitionPenalty`, `thinkingMode`)
- `variants[]`: per-runtime entries with `runtime`, `backend`, `runtimeModelId`, `sourceUrl`, `quantization`, `approxDownloadMB`, `approxMemoryMB`, `requiresShaderF16`, `tokenizerInfo`, `notes`

### How to Add a New Model
1. **Via the UI**: Open **Model Library -> Register Custom Model**, enter an ID, name, runtime (`webllm` or `transformers`), verified runtime model ID, HTTPS source URL, and estimated download/memory sizes. Custom models are validated and persisted in IndexedDB (`models` store).
2. **In Code**: Append a verified `ModelConfig` entry to `BUILTIN_MODELS` in `src/lib/ai/registry.ts`. Never add unverified URLs or unconfirmed VRAM figures.

---

## 3. Inference Runtime Adapter Interface

Every runtime implements `InferenceAdapter` (`src/lib/ai/runtimes/types.ts`):
- `initialize(config)` — load weights (downloading & caching if missing), report progress events, honor `AbortSignal`, return `ActiveModelStatus`.
- `generate(messages, options)` — stream tokens via `onToken(partialText, delta)` and return measured `{ text, ttftMs, totalTimeMs, generatedTokens, tokensPerSecond, finishReason }`.
- `stop()` — interrupt active generation cleanly.
- `unload()` — release GPU/WASM/worker memory.
- `getStatus()` — inspect current runtime state.
- `getCapabilities()` — declare real supported features (e.g., `topK: false` for WebLLM).
- Optional `hasModelInCache(variant)` and `deleteModelCache(variant)`.

### How to Add a New Runtime
1. Add the runtime ID to `RuntimeId` in `src/types.ts`.
2. Create an adapter in `src/lib/ai/runtimes/<name>Adapter.ts` implementing `InferenceAdapter`.
3. Register it inside `ModelManager`'s `adapters` map in `src/lib/ai/modelManager.ts`.
4. Add matching compatibility rules in `assessVariantCompatibility` in `src/lib/ai/registry.ts`.

---

## 4. Compatibility & Memory Rules (iPad 10th Gen Target)

| Model | WebLLM `q4f16_1` Est. VRAM | WebLLM `q4f32_1` Est. VRAM | 4 GB iPad Safari Guidance |
| --- | ---: | ---: | --- |
| SmolLM2 135M Instruct (`q0f16` / `q0f32`) | 360 MB | 719 MB | Recommended (smallest footprint) |
| SmolLM2 360M Instruct | 376 MB | 580 MB | Recommended best balance |
| Llama 3.2 1B Instruct | 879 MB | 1,129 MB | Borderline / caution |
| Qwen2.5 0.5B Instruct | 945 MB | 1,060 MB | Borderline / caution |
| Qwen2.5 Coder 0.5B Instruct | 945 MB | 1,060 MB | Borderline / caution |
| Qwen3 0.6B | 1,403 MB | 1,925 MB | High tab-crash risk |
| Qwen2.5 1.5B Instruct | 1,630 MB | — | Desktop / 8 GB+ recommended |
| SmolLM2 1.7B Instruct | 1,774 MB | — | Desktop / 8 GB+ recommended |
| Qwen3 1.7B | 2,037 MB | 2,635 MB | Desktop / 8 GB+ recommended |

- `q4f16_1` requires WebGPU `shader-f16`. When absent, `getVariantForRuntime` automatically prefers `q4f32_1`.
- When WebGPU is unavailable, compatible models fall back to Transformers.js WASM (`SmolLM2 360M`, `Qwen2.5 0.5B`).
- Only one model is allowed in memory at a time; switching unloads the active model first.

---

## 5. Storage Architecture (IndexedDB v2 + Cache API)

Database: `localmind_workspace_db` (`DB_VERSION = 2`)
- `conversations` (key: `id`, index: `updatedAt`)
- `messages` (key: `id`, index: `conversationId`)
- `settings` (key: `key` -> `user_preferences`)
- `models` (key: `id` = `<modelId>::<runtime>`, indexes: `modelId`, `runtime`) — download/cache state and custom model configs
- `modelFiles` (key: `key`, index: `modelId`) — per-file metadata tracking
- `metadata` (key: `key`) — schema version and workspace metadata

Model weights themselves live inside browser Cache API / IndexedDB managed by WebLLM and Transformers.js (`transformers-cache`). Clearing conversations **never** deletes cached models.

If IndexedDB is blocked or unavailable (e.g., restricted private mode), storage degrades transparently to an in-memory fallback and surfaces a notice.

---

## 6. Offline Behavior & PWA Service Worker

- Configured via `vite-plugin-pwa` (`registerType: 'autoUpdate'`) in `vite.config.ts`.
- App shell (`js`, `css`, `html`, `png`, `svg`, fonts) is precached for offline relaunch.
- `.wasm` runtime binaries are cached runtime with `CacheFirst` (`localmind-wasm-runtime`).
- Model weights are **not** precached by the service worker; they are downloaded on demand inside the Model Library and reused offline.
- Icons include `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png` (safe-zone padded), and `public/apple-touch-icon.png` (180×180 PNG for iOS Safari).

---

## 7. Security & Privacy Notes

- Local-only inference: conversations are never transmitted to any external AI API.
- Markdown rendering uses safe React JSX (`src/components/MarkdownContent.tsx`) with zero `innerHTML` or `dangerouslySetInnerHTML`.
- URLs registered for custom models are validated to allow only `https://` or `http://`.
- Imported JSON files for conversations and settings are strictly schema-validated and size-bounded before persistence.

---

## 8. Known iPadOS Safari Limitations & Troubleshooting

- **Tab memory kills**: iPad 10th Gen (4 GB RAM) terminates WebKit content processes when total tab + GPU memory grows too large. Close other apps/tabs and start with `SmolLM2 360M` or `SmolLM2 135M`.
- **Storage eviction**: iPadOS Safari may clear cached website data under device storage pressure. Adding LocalMind to the Home Screen and exporting important chats reduces risk.
- **Single-threaded WASM**: Without `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` response headers, `SharedArrayBuffer` is disabled and WASM runs single-threaded.
- **No `beforeinstallprompt` on iOS**: Safari requires **Share -> Add to Home Screen** (guided inside Settings -> About).
- **Direct ONNX Runtime Web**: Raw `onnxruntime-web` is exposed as a backend validator only; it does not ship a full tokenizer/KV-cache chat loop. Use **WebLLM** or **Transformers.js** for chat generation.

---

## 9. Verification Status Matrix

| Area | Status | Notes |
| --- | --- | --- |
| Multi-model registry & compatibility engine | Implemented & unit-tested | Verified against installed `@mlc-ai/web-llm` config |
| IndexedDB v2 migration, import/export, validation | Implemented & unit-tested | Fallback storage path tested in Node |
| Context window manager & error classification | Implemented & unit-tested | Sliding window & error categories verified |
| WebLLM / Transformers.js adapters & workers | Implemented & build-verified | Real browser model weight downloads not executed in headless CI sandbox |
| Direct ONNX Runtime Web chat generation | Unsupported (by design) | Requires external tokenizer & KV-cache loop; validator only |
| Multi-threaded WASM | Limited | Requires COOP/COEP headers (`crossOriginIsolated`) |
| Physical iPad 10th Gen Safari testing | Not tested | No physical iPad hardware available in this environment |
| File attachments | Unsupported | Hidden/disabled gracefully |
| WebLLM `top_k` sampling param | Unsupported by runtime | Marked unsupported in adapter capabilities and UI |
