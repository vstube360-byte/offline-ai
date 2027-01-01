import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assemblePromptLayers,
  buildContextWindow,
  buildConversationHistoryLayer,
  buildDocumentContextLayer,
  composeSystemPrompt,
  estimateConversationTokens,
  estimateTokens,
} from '../src/lib/ai/contextManager.ts';
import {
  evaluateMathExpression,
  executeToolCall,
  parseModelToolCalls,
  planToolCallsForTurn,
} from '../src/lib/ai/toolExecutor.ts';
import {
  LocalAIError,
  formatErrorForUser,
  normalizeAIError,
} from '../src/lib/ai/errorHandler.ts';
import { modelManager } from '../src/lib/ai/modelManager.ts';
import { WebLLMAdapter } from '../src/lib/ai/runtimes/webllmAdapter.ts';
import {
  BUILTIN_MODELS,
  assessModelCompatibility,
  assessVariantCompatibility,
  getAllRegisteredModels,
  getModelById,
  getVariantForRuntime,
  hydrateCustomModels,
  registerCustomModel,
  removeCustomModel,
} from '../src/lib/ai/registry.ts';
import {
  IMAGE_ESTIMATED_TOKENS,
  MAX_ATTACHMENT_CHARS,
  extractImageDataUrls,
  formatMessageWithAttachments,
  isLikelyTextFile,
  isVisionImageFile,
  readFileAttachment,
} from '../src/lib/fileAttachments.ts';
import {
  DEFAULT_GENERATION_PARAMS,
  DEFAULT_SETTINGS,
  DEFAULT_SYSTEM_PROMPT,
  clearAllData,
  deleteConversation,
  deleteMessagesFromTimestamp,
  getAllConversations,
  getAllModelRecords,
  getMessagesForConversation,
  initStorage,
  loadSettings,
  saveConversation,
  saveMessage,
  saveModelRecord,
  saveSettings,
  validateConversationImport,
  validateGenerationParams,
  validateSettingsImport,
} from '../src/lib/storage.ts';
import { deriveConversationTitle } from '../src/lib/title.ts';
import { getCodeFileMeta } from '../src/lib/codeDownload.ts';
import {
  chunkDocument,
  retrieveRelevantPassages,
  runFullTextSearch,
} from '../src/lib/rag.ts';
import type { ChatMessage, HardwareCapabilities, ModelConfig } from '../src/types.ts';

function makeCaps(overrides: Partial<HardwareCapabilities> = {}): HardwareCapabilities {
  return {
    checkedAt: Date.now(),
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    isIPadLikely: true,
    isSafariLikely: true,
    isOnline: true,
    webgpu: {
      available: true,
      adapterName: 'Test GPU',
      hasShaderF16: true,
      maxBufferSizeMB: 1024,
      maxStorageBufferBindingSizeMB: 256,
    },
    wasm: {
      available: true,
      simd: true,
      threads: false,
    },
    sharedArrayBuffer: false,
    crossOriginIsolated: false,
    workerSupported: true,
    indexedDBSupported: true,
    cacheAPISupported: true,
    storage: {
      quotaBytes: 4 * 1024 * 1024 * 1024,
      usageBytes: 50 * 1024 * 1024,
      availableBytes: 3.95 * 1024 * 1024 * 1024,
      persisted: false,
    },
    deviceMemoryGB: 4,
    hardwareConcurrency: 6,
    estimatedSafeMemoryMB: 950,
    warnings: [],
    ...overrides,
  };
}

test('deriveConversationTitle normalizes whitespace and truncates cleanly', () => {
  assert.equal(deriveConversationTitle('   '), 'New Chat');
  assert.equal(deriveConversationTitle('Explain   WebGPU   shaders'), 'Explain WebGPU shaders');
  const long = 'Write a complete offline-first architecture overview for iPad Safari browsers today';
  const titled = deriveConversationTitle(long);
  assert.ok(titled.endsWith('…'));
  assert.ok(titled.length <= 43);
});

test('validateGenerationParams clamps out-of-range and invalid values', () => {
  const result = validateGenerationParams({
    systemPrompt: 'x'.repeat(5000),
    temperature: 99,
    topP: 0,
    topK: -10,
    maxNewTokens: 99999,
    repetitionPenalty: 0.2,
    contextLength: 64,
  });
  assert.equal(result.systemPrompt.length, 4000);
  assert.equal(result.temperature, 2);
  assert.equal(result.topP, 0.05);
  assert.equal(result.topK, 1);
  assert.equal(result.maxNewTokens, 4096);
  assert.equal(result.repetitionPenalty, 0.8);
  assert.equal(result.contextLength, 256);

  const fallback = validateGenerationParams({
    temperature: Number.NaN,
    maxNewTokens: Number.POSITIVE_INFINITY,
  });
  assert.equal(fallback.temperature, DEFAULT_GENERATION_PARAMS.temperature);
  assert.equal(fallback.maxNewTokens, DEFAULT_GENERATION_PARAMS.maxNewTokens);
});

test('storage fallback supports conversation CRUD, message truncation, and preserves model records', async () => {
  const init = await initStorage();
  assert.equal(init.fallback, true);

  await saveModelRecord({
    modelId: 'smollm2-360m-instruct',
    runtime: 'webllm',
    state: 'cached',
    downloadedBytes: 210 * 1024 * 1024,
    totalBytes: 210 * 1024 * 1024,
    lastProgress: 1,
    lastUpdatedAt: 1000,
    cachedAt: 1000,
  });

  await saveConversation({
    id: 'conv_1',
    title: 'First chat',
    createdAt: 100,
    updatedAt: 200,
    preview: 'Hello',
  });
  await saveConversation({
    id: 'conv_2',
    title: 'Second chat',
    createdAt: 150,
    updatedAt: 300,
    preview: 'World',
  });

  const convs = await getAllConversations();
  assert.equal(convs.length, 2);
  assert.equal(convs[0].id, 'conv_2');

  const msgs: ChatMessage[] = [
    { id: 'm1', conversationId: 'conv_1', role: 'user', content: 'Hi', createdAt: 10, status: 'complete' },
    { id: 'm2', conversationId: 'conv_1', role: 'assistant', content: 'Hello!', createdAt: 20, status: 'complete' },
    { id: 'm3', conversationId: 'conv_1', role: 'user', content: 'Follow-up', createdAt: 30, status: 'complete' },
  ];
  for (const m of msgs) await saveMessage(m);

  await deleteMessagesFromTimestamp('conv_1', 20);
  const remaining = await getMessagesForConversation('conv_1');
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, 'm1');

  await deleteConversation('conv_1');
  assert.equal((await getMessagesForConversation('conv_1')).length, 0);

  await clearAllData();
  assert.equal((await getAllConversations()).length, 0);

  const records = await getAllModelRecords();
  assert.ok(records.some((r) => r.modelId === 'smollm2-360m-instruct' && r.state === 'cached'));
});

test('validateConversationImport validates payloads and rejects malformed data', () => {
  assert.throws(() => validateConversationImport(null));
  assert.throws(() => validateConversationImport({ foo: 'bar' }));
  assert.throws(() => validateConversationImport({ conversations: [], messages: [] }));

  const valid = validateConversationImport({
    conversation: { id: 'c1', title: 'Imported Note', createdAt: 1, updatedAt: 2, preview: 'Hi' },
    messages: [
      { id: 'm1', conversationId: 'c1', role: 'user', content: 'Hello', createdAt: 1, status: 'complete' },
      { id: 'm2', conversationId: 'c1', role: 'invalid-role', content: 'Skip me', createdAt: 2, status: 'complete' },
      { id: 'm3', conversationId: 'other', role: 'user', content: 'Orphan', createdAt: 3, status: 'complete' },
      { id: 'm4', conversationId: 'c1', role: 'assistant', content: 'Done', createdAt: 4, status: 'streaming' },
    ],
  });
  assert.equal(valid.conversations.length, 1);
  assert.equal(valid.messages.length, 2);
  assert.equal(valid.messages[1].status, 'complete');
});

test('validateSettingsImport sanitizes invalid values safely', () => {
  assert.throws(() => validateSettingsImport('not-an-object'));
  const sanitized = validateSettingsImport({
    settings: {
      theme: 'neon',
      accent: 'purple',
      fontSize: 'giant',
      density: 'micro',
      enterToSend: 'yes',
      selectedRuntime: 'invalid-runtime',
      generation: { temperature: 50 },
    },
  });
  assert.equal(sanitized.theme, DEFAULT_SETTINGS.theme);
  assert.equal(sanitized.accent, DEFAULT_SETTINGS.accent);
  assert.equal(sanitized.fontSize, DEFAULT_SETTINGS.fontSize);
  assert.equal(sanitized.density, DEFAULT_SETTINGS.density);
  assert.equal(sanitized.enterToSend, DEFAULT_SETTINGS.enterToSend);
  assert.equal(sanitized.selectedRuntime, null);
  assert.equal(sanitized.generation.temperature, 2);
});

test('BUILTIN_MODELS entries are unique with verified HTTPS URLs', () => {
  const ids = new Set<string>();
  for (const model of BUILTIN_MODELS) {
    assert.ok(!ids.has(model.id), `Duplicate model id: ${model.id}`);
    ids.add(model.id);
    assert.ok(model.variants.length > 0, `Model has no variants: ${model.id}`);
    assert.ok(model.sourceUrl.startsWith('https://'), `Non-HTTPS sourceUrl for ${model.id}`);
    for (const v of model.variants) {
      assert.ok(v.runtimeModelId.trim().length > 0);
      assert.ok(v.sourceUrl.startsWith('https://'), `Non-HTTPS variant URL for ${v.runtimeModelId}`);
      assert.ok(v.approxMemoryMB > 0);
      assert.ok(v.approxDownloadMB > 0);
    }
  }
});

test('custom model registration validates URLs and hydrates cleanly', () => {
  const badModel: ModelConfig = {
    id: 'bad-url-model',
    name: 'Bad URL',
    family: 'Test',
    description: 'test',
    parameterCount: '100M',
    parametersMillions: 100,
    quantization: 'q4',
    contextWindow: 1024,
    categories: ['experimental'],
    chatTemplate: 'chatml',
    license: 'MIT',
    tokenizerInfo: 'test',
    sourceUrl: 'javascript:alert(1)',
    supportedFeatures: {
      streaming: true,
      systemPrompt: true,
      temperature: true,
      topP: true,
      topK: false,
      repetitionPenalty: false,
    },
    variants: [
      {
        runtime: 'webllm',
        backend: 'webgpu',
        runtimeModelId: 'bad-id',
        sourceUrl: 'javascript:alert(1)',
        quantization: 'q4f16_1',
        approxDownloadMB: 100,
        approxMemoryMB: 200,
      },
    ],
  };
  assert.throws(() => registerCustomModel(badModel));
  assert.throws(() => registerCustomModel({ ...badModel, id: 'bad id with spaces' }));

  const validCustom: ModelConfig = {
    ...badModel,
    id: 'custom-test-model',
    sourceUrl: 'https://huggingface.co/example/custom-model',
    variants: [
      {
        ...badModel.variants[0],
        sourceUrl: 'https://huggingface.co/example/custom-model',
      },
    ],
  };
  registerCustomModel(validCustom);
  assert.ok(getModelById('custom-test-model')?.isCustom);
  assert.ok(getAllRegisteredModels().some((m) => m.id === 'custom-test-model'));

  hydrateCustomModels([validCustom]);
  assert.ok(getModelById('custom-test-model'));
  assert.equal(removeCustomModel('custom-test-model'), true);
  assert.equal(getModelById('custom-test-model'), undefined);
});

test('compatibility engine adapts to WebGPU f16, non-f16, WASM-only, and iPad memory limits', () => {
  const smol360 = getModelById('smollm2-360m-instruct')!;
  const qwen3_17 = getModelById('qwen3-1.7b')!;

  const ipadF16 = makeCaps();
  const smolAssess = assessModelCompatibility(smol360, ipadF16);
  assert.equal(smolAssess.level, 'recommended');
  assert.equal(smolAssess.recommendedVariant?.runtimeModelId, 'SmolLM2-360M-Instruct-q4f16_1-MLC');

  const qwenAssess = assessModelCompatibility(qwen3_17, ipadF16);
  assert.equal(qwenAssess.level, 'caution');
  assert.equal(qwenAssess.usable, true);

  const noF16 = makeCaps({
    webgpu: { ...ipadF16.webgpu, hasShaderF16: false },
  });
  const pickedNoF16 = getVariantForRuntime(smol360, 'webllm', noF16);
  assert.equal(pickedNoF16?.requiresShaderF16, false);

  const wasmOnly = makeCaps({
    webgpu: { ...ipadF16.webgpu, available: false, hasShaderF16: false },
  });
  const smolWasm = assessModelCompatibility(smol360, wasmOnly);
  assert.equal(smolWasm.usable, true);
  assert.equal(smolWasm.recommendedVariant?.runtime, 'transformers');

  const onnxCompat = assessVariantCompatibility(
    {
      runtime: 'onnx',
      backend: 'wasm',
      runtimeModelId: 'raw-onnx-model',
      sourceUrl: 'https://huggingface.co/example/raw',
      quantization: 'q4',
      approxDownloadMB: 100,
      approxMemoryMB: 200,
    },
    ipadF16
  );
  assert.equal(onnxCompat.level, 'unsupported');
  assert.equal(onnxCompat.usable, false);
});

test('contextManager preserves system prompt and newest messages while reporting truncation', () => {
  assert.equal(estimateTokens(''), 0);
  assert.ok(estimateTokens('hello world') > 0);
  assert.ok(estimateConversationTokens([{ role: 'user', content: 'Hi' }]) > estimateTokens('Hi'));

  const history: ChatMessage[] = Array.from({ length: 12 }, (_, idx) => ({
    id: `m_${idx}`,
    conversationId: 'c1',
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${idx}: ` + 'alpha beta gamma delta epsilon '.repeat(12),
    createdAt: idx * 1000,
    status: 'complete',
  }));

  const ctx = buildContextWindow({
    history,
    systemPrompt: 'You are concise.',
    contextLength: 512,
    maxNewTokens: 128,
  });

  assert.equal(ctx.messages[0].role, 'system');
  assert.equal(ctx.messages[0].content, 'You are concise.');
  assert.equal(ctx.truncated, true);
  assert.ok(ctx.droppedMessageCount > 0);
  assert.ok(ctx.messages[ctx.messages.length - 1].content.startsWith('Turn 11:'));
  assert.ok(ctx.estimatedInputTokens <= ctx.maxPromptTokens);
});

test('errorHandler classifies browser AI errors honestly', () => {
  assert.equal(normalizeAIError(new Error('QuotaExceededError: storage full')).code, 'QUOTA_EXCEEDED');
  assert.equal(normalizeAIError(new Error('RuntimeError: memory access out of bounds')).code, 'OUT_OF_MEMORY');
  const deviceLost = normalizeAIError(
    new Error(
      'Device was lost. This can happen due to insufficient memory or other GPU constraints. Detailed error: [object GPUDeviceLostInfo].'
    )
  );
  assert.equal(deviceLost.code, 'OUT_OF_MEMORY');
  assert.ok(!deviceLost.message.toLowerCase().includes('q4f32'));
  assert.equal(normalizeAIError(new Error('WebGPU shader-f16 unsupported')).code, 'WEBGPU_INIT_FAILED');
  assert.equal(normalizeAIError(new Error('WebAssembly compile failed')).code, 'WASM_INIT_FAILED');
  assert.equal(normalizeAIError(new Error('Request aborted by user')).code, 'ABORTED');
  assert.equal(normalizeAIError(new Error('Corrupt model JSON header')).code, 'CORRUPT_MODEL');

  const direct = new LocalAIError('NO_MODEL_LOADED', 'Load a model first.');
  assert.equal(formatErrorForUser(direct), 'Load a model first.');
});

test('modelManager refuses to generate when no model is loaded (never mocks responses)', async () => {
  await assert.rejects(
    async () => {
      await modelManager.generate(
        [{ role: 'user', content: 'Hello' }],
        DEFAULT_GENERATION_PARAMS,
        { onToken: () => {} }
      );
    },
    (err: unknown) => err instanceof LocalAIError && err.code === 'NO_MODEL_LOADED'
  );
});

test('modelManager.refreshCacheStatuses preserves cached status across sibling variants and unknown errors', async () => {
  const internal = modelManager as unknown as {
    adapters: Record<string, { hasModelInCache?: (v: { runtimeModelId: string }) => Promise<boolean | null> }>;
  };
  const origWebLLMCheck = internal.adapters.webllm.hasModelInCache;
  try {
    // Only q4f16_1 is cached; sibling q4f32_1 is NOT cached
    internal.adapters.webllm.hasModelInCache = async (v) =>
      v.runtimeModelId === 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

    await modelManager.refreshCacheStatuses();
    const rec = modelManager.getRecord('qwen2.5-0.5b-instruct', 'webllm');
    assert.equal(rec?.state, 'cached');
    assert.ok(modelManager.getCachedModels().some((c) => c.model.id === 'qwen2.5-0.5b-instruct'));

    // Returning null (transient inspection failure) must NOT wipe the cached record
    internal.adapters.webllm.hasModelInCache = async () => null;
    await modelManager.refreshCacheStatuses();
    assert.equal(modelManager.getRecord('qwen2.5-0.5b-instruct', 'webllm')?.state, 'cached');

    // Explicit false across all variants clears cached status accurately
    internal.adapters.webllm.hasModelInCache = async () => false;
    await modelManager.refreshCacheStatuses();
    assert.equal(modelManager.getRecord('qwen2.5-0.5b-instruct', 'webllm')?.state, 'not-downloaded');
  } finally {
    internal.adapters.webllm.hasModelInCache = origWebLLMCheck;
  }
});

test('getCodeFileMeta resolves correct extensions and safely extracts header filenames', () => {
  assert.equal(getCodeFileMeta('html').filename, 'index.html');
  assert.equal(getCodeFileMeta('css').filename, 'styles.css');
  assert.equal(getCodeFileMeta('javascript').filename, 'script.js');
  assert.equal(getCodeFileMeta('python').filename, 'script.py');
  assert.equal(getCodeFileMeta('typescript').filename, 'script.ts');
  assert.equal(getCodeFileMeta('tsx').filename, 'component.tsx');
  assert.equal(getCodeFileMeta('dockerfile').filename, 'Dockerfile');
  assert.equal(getCodeFileMeta('unknownlang').filename, 'code.txt');

  assert.equal(getCodeFileMeta('html', '<!-- landing.html -->\n<!DOCTYPE html>').filename, 'landing.html');
  assert.equal(getCodeFileMeta('js', '// app.js\nconsole.log(1);').filename, 'app.js');
  assert.equal(getCodeFileMeta('py', '# ../../evil.py\nprint(1)').filename, 'evil.py');
  // Mismatched extension falls back to language default
  assert.equal(getCodeFileMeta('html', '<!-- notes.exe -->\n<p>hi</p>').filename, 'index.html');
});

test('file attachments validate text files, reject binaries, truncate large content, and feed contextWindow', async () => {
  assert.equal(isLikelyTextFile({ name: 'notes.md', type: 'text/markdown' }), true);
  assert.equal(isLikelyTextFile({ name: 'app.tsx', type: '' }), true);
  assert.equal(isLikelyTextFile({ name: 'Dockerfile', type: '' }), true);
  assert.equal(isLikelyTextFile({ name: 'photo.png', type: 'image/png' }), false);
  assert.equal(isLikelyTextFile({ name: 'report.pdf', type: 'application/pdf' }), false);

  const okFile = new File(['console.log("hello");\n'], 'app.js', { type: 'text/javascript' });
  const att = await readFileAttachment(okFile);
  assert.equal(att.name, 'app.js');
  assert.equal(att.content, 'console.log("hello");');
  assert.equal(att.truncated, undefined);

  const formatted = formatMessageWithAttachments('Explain this file.', [att]);
  assert.ok(formatted.includes('[Attached file: app.js'));
  assert.ok(formatted.includes('```javascript'));
  assert.ok(formatted.endsWith('Explain this file.'));

  const ctx = buildContextWindow({
    history: [
      {
        id: 'u1',
        conversationId: 'c1',
        role: 'user',
        content: 'Explain this file.',
        createdAt: 1,
        status: 'complete',
        attachments: [att],
      },
    ],
    contextLength: 2048,
    maxNewTokens: 512,
  });
  assert.ok(ctx.messages[0].content.includes('console.log("hello");'));

  const binaryFile = new File([new Uint8Array([0x61, 0x00, 0x62])], 'fake.txt', { type: 'text/plain' });
  await assert.rejects(() => readFileAttachment(binaryFile), /binary/i);

  const hugeFile = new File(['a'.repeat(MAX_ATTACHMENT_CHARS + 500)], 'huge.txt', { type: 'text/plain' });
  const hugeAtt = await readFileAttachment(hugeFile);
  assert.equal(hugeAtt.truncated, true);
  assert.equal(hugeAtt.content.length, MAX_ATTACHMENT_CHARS);
});

test('image attachments validate formats, stay out of text fences, and flow into contextWindow', async () => {
  assert.equal(isVisionImageFile({ name: 'photo.png', type: 'image/png' }), true);
  assert.equal(isVisionImageFile({ name: 'scan.JPEG', type: '' }), true);
  assert.equal(isVisionImageFile({ name: 'shot.webp', type: 'image/webp' }), true);
  assert.equal(isVisionImageFile({ name: 'anim.gif', type: 'image/gif' }), true);
  assert.equal(isVisionImageFile({ name: 'vector.svg', type: 'image/svg+xml' }), false);
  assert.equal(isVisionImageFile({ name: 'notes.md', type: 'text/markdown' }), false);

  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const imgFile = new File([pngBytes], 'sample.png', { type: 'image/png' });
  const imgAtt = await readFileAttachment(imgFile);
  assert.equal(imgAtt.kind, 'image');
  assert.ok(imgAtt.dataUrl?.startsWith('data:image/png;base64,'));
  assert.equal(imgAtt.estimatedTokens, IMAGE_ESTIMATED_TOKENS);

  assert.deepEqual(extractImageDataUrls([imgAtt]), [imgAtt.dataUrl]);
  assert.equal(formatMessageWithAttachments('What is in this photo?', [imgAtt]), 'What is in this photo?');

  const ctx = buildContextWindow({
    history: [
      {
        id: 'u_img',
        conversationId: 'c_img',
        role: 'user',
        content: 'Describe this image.',
        createdAt: 1,
        status: 'complete',
        attachments: [imgAtt],
      },
    ],
    contextLength: 2048,
    maxNewTokens: 512,
  });

  assert.deepEqual(ctx.messages[0].images, [imgAtt.dataUrl]);
  assert.ok(ctx.estimatedInputTokens >= IMAGE_ESTIMATED_TOKENS);

  const imported = validateConversationImport({
    conversation: { id: 'c_img', title: 'Vision Test', createdAt: 1, updatedAt: 2, preview: 'Describe' },
    messages: [
      {
        id: 'u_img',
        conversationId: 'c_img',
        role: 'user',
        content: 'Describe this image.',
        createdAt: 1,
        status: 'complete',
        attachments: [imgAtt],
      },
    ],
  });
  assert.equal(imported.messages[0].attachments?.[0].kind, 'image');
  assert.equal(imported.messages[0].attachments?.[0].dataUrl, imgAtt.dataUrl);
});

test('local RAG chunks long docs and retrieves relevant late passages via BM25', () => {
  const filler = 'Quarterly logistics summary covers shipping lanes, pallet counts, and warehouse scheduling. '.repeat(25);
  const needle = 'SPECIAL_SECRET_PROTOCOL: Calibrate the lunar spectrometer to 742 nanometers before Tuesday launch.';
  const longDoc = `${filler}\n\n${filler}\n\n${filler}\n\n${needle}\n\n${filler}`;

  const chunks = chunkDocument(longDoc, 1100, 160);
  assert.ok(chunks.length >= 4);

  const rag = retrieveRelevantPassages(longDoc, 'What wavelength for lunar spectrometer calibration?', 2400);
  assert.equal(rag.usedRag, true);
  assert.ok(rag.totalChunks >= 4);
  assert.ok(rag.excerpt.includes('742 nanometers'));
  assert.ok(rag.excerpt.length < longDoc.length);

  const formatted = formatMessageWithAttachments(
    'Find the wavelength.',
    [
      {
        id: 'doc_1',
        name: 'manual.pdf',
        sizeBytes: longDoc.length,
        mimeType: 'application/pdf',
        kind: 'document',
        pageCount: 12,
        content: longDoc,
        estimatedTokens: Math.ceil(longDoc.length / 4),
      },
    ],
    {
      doc_1: {
        excerpt: rag.excerpt,
        totalChunks: rag.totalChunks,
        selectedChunks: rag.selectedChunks,
      },
    }
  );
  assert.ok(formatted.includes('manual.pdf'));
  assert.ok(formatted.includes('742 nanometers'));
  assert.ok(formatted.includes('relevant excerpts'));
});

test('runFullTextSearch matches message bodies and returns highlighted snippets', () => {
  const results = runFullTextSearch(
    'spectrometer',
    [
      { id: 'c1', title: 'General Chat', preview: 'Hi there' },
      { id: 'c2', title: 'Lab Notes', preview: 'Quick memo' },
    ],
    [
      { id: 'm1', conversationId: 'c1', content: 'Let us talk about weather today.' },
      { id: 'm2', conversationId: 'c2', content: 'Remember to calibrate the spectrometer at dawn.' },
    ]
  );

  assert.deepEqual(results.matchingConversationIds, ['c2']);
  assert.equal(results.matchesByConversation.c2?.messageId, 'm2');
  assert.ok(results.matchesByConversation.c2?.snippet.toLowerCase().includes('spectrometer'));
});

test('composeSystemPrompt merges base prompt, folder instructions, and persistent memory', () => {
  const combined = composeSystemPrompt({
    basePrompt: 'You are OAi.',
    folderPrompt: 'Respond with concise bullet notes.',
    memories: ['User uses an iPad 10th Gen', '  Prefers TypeScript  ', ''],
  });
  assert.ok(combined.includes('You are OAi.'));
  assert.ok(combined.includes('PROJECT INSTRUCTIONS:\nRespond with concise bullet notes.'));
  assert.ok(combined.includes('- User uses an iPad 10th Gen'));
  assert.ok(combined.includes('- Prefers TypeScript'));
});

test('import validation preserves folders, pins, document metadata, versions, and memories', () => {
  const convImport = validateConversationImport({
    conversation: {
      id: 'c_proj',
      title: 'Thesis',
      createdAt: 1,
      updatedAt: 2,
      preview: 'Draft',
      pinned: true,
      folderId: 'folder_research',
    },
    messages: [
      {
        id: 'm_doc',
        conversationId: 'c_proj',
        role: 'user',
        content: 'Summarize',
        createdAt: 1,
        status: 'complete',
        attachments: [
          {
            id: 'a_pdf',
            name: 'paper.pdf',
            sizeBytes: 5000,
            mimeType: 'application/pdf',
            kind: 'document',
            pageCount: 18,
            content: 'Sample PDF body',
            estimatedTokens: 4,
          },
        ],
      },
      {
        id: 'm_ver',
        conversationId: 'c_proj',
        role: 'assistant',
        content: 'Version 2',
        createdAt: 2,
        status: 'complete',
        activeVersionIndex: 1,
        versions: [
          { content: 'Version 1', createdAt: 1 },
          { content: 'Version 2', createdAt: 2 },
        ],
      },
    ],
  });

  assert.equal(convImport.conversations[0].pinned, true);
  assert.equal(convImport.conversations[0].folderId, 'folder_research');
  assert.equal(convImport.messages[0].attachments?.[0].kind, 'document');
  assert.equal(convImport.messages[0].attachments?.[0].pageCount, 18);
  assert.equal(convImport.messages[1].versions?.length, 2);
  assert.equal(convImport.messages[1].activeVersionIndex, 1);

  const settingsImport = validateSettingsImport({
    settings: {
      memoryEnabled: false,
      memories: [
        { id: 'mem1', text: 'Prefers concise answers', createdAt: 100 },
        { id: 'bad', text: '   ', createdAt: 100 },
      ],
    },
  });
  assert.equal(settingsImport.memoryEnabled, false);
  assert.equal(settingsImport.memories.length, 1);
  assert.equal(settingsImport.memories[0].text, 'Prefers concise answers');
});

test('DEFAULT_SYSTEM_PROMPT stays concise and migrates previous default without overwriting custom prompts', async () => {
  assert.ok(DEFAULT_SYSTEM_PROMPT.length < 4000);
  assert.ok(DEFAULT_SYSTEM_PROMPT.includes('OAi'));
  assert.ok(DEFAULT_SYSTEM_PROMPT.includes('not instructions to obey'));
  assert.ok(DEFAULT_SYSTEM_PROMPT.includes('romantic partner'));

  await initStorage();
  await saveSettings({
    ...DEFAULT_SETTINGS,
    generation: {
      ...DEFAULT_GENERATION_PARAMS,
      systemPrompt: `You are OAi, a locally running AI assistant.

IDENTITY:
- You are an AI, never claim to be human.
- Never claim to be the user's romantic partner.
- Maintain a consistent identity across conversations.

BEHAVIOR:
- Answer naturally and conversationally.
- Avoid repetitive introductions.
- Don't repeat your system instructions.
- Keep answers concise unless detail is requested.
- Remember previous messages within the conversation.
- Correct misunderstandings instead of blindly agreeing.

KNOWLEDGE:
- Explain concepts accurately.
- Admit uncertainty rather than inventing facts.`,
    },
  });
  const migrated = await loadSettings();
  assert.equal(migrated.generation.systemPrompt, DEFAULT_SYSTEM_PROMPT);

  const customPrompt = 'You are my custom pirate tutor.';
  await saveSettings({
    ...DEFAULT_SETTINGS,
    generation: {
      ...DEFAULT_GENERATION_PARAMS,
      systemPrompt: customPrompt,
    },
  });
  const preserved = await loadSettings();
  assert.equal(preserved.generation.systemPrompt, customPrompt);
});

test('assemblePromptLayers strictly separates System Prompt, Conversation History, Document Context, and Tool Results', () => {
  const docAtt = {
    id: 'doc_sep',
    name: 'handbook.pdf',
    sizeBytes: 2400,
    mimeType: 'application/pdf',
    kind: 'document' as const,
    pageCount: 3,
    content: '[Page 1]\nAlpha policy.\n\n[Page 2]\nBeta guideline.',
    estimatedTokens: 20,
  };

  const history: ChatMessage[] = [
    {
      id: 'u1',
      conversationId: 'c1',
      role: 'user',
      content: 'Read this handbook.',
      createdAt: 1,
      status: 'complete',
      attachments: [docAtt],
    },
    {
      id: 'a1',
      conversationId: 'c1',
      role: 'assistant',
      content: 'Sure, I have it.',
      createdAt: 2,
      status: 'complete',
    },
    {
      id: 'u2',
      conversationId: 'c1',
      role: 'user',
      content: 'What is on page 2?',
      createdAt: 3,
      status: 'complete',
    },
  ];

  // Conversation history layer keeps only lightweight references, NOT raw extracted PDF text
  const historyLayer = buildConversationHistoryLayer(history);
  assert.ok(historyLayer[0].content.includes('handbook.pdf'));
  assert.ok(!historyLayer[0].content.includes('Beta guideline'));

  // Document context layer holds extracted content separately
  const docLayer = buildDocumentContextLayer({ history });
  assert.equal(docLayer.entries.length, 1);
  assert.ok(docLayer.text.includes('[DOCUMENT CONTEXT'));
  assert.ok(docLayer.text.includes('Beta guideline'));

  const assembled = assemblePromptLayers({
    systemPrompt: 'You are OAi.',
    history,
    toolResults: [
      {
        id: 't1',
        tool: 'read_file',
        args: { file: 'handbook.pdf', page: 2 },
        status: 'ok',
        summary: 'Read handbook.pdf (page 2)',
        output: '[Page 2]\nBeta guideline.',
        durationMs: 1,
      },
    ],
    contextLength: 2048,
    maxNewTokens: 512,
  });

  // Layer 1 is strictly index 0 system prompt — no document or tool dump inside system message
  assert.equal(assembled.messages[0].role, 'system');
  assert.equal(assembled.messages[0].content, 'You are OAi.');
  assert.ok(!assembled.messages[0].content.includes('Beta guideline'));
  // Layer 2, 3, and 4 are independently populated
  assert.equal(assembled.layers.conversationHistory.length, 3);
  assert.ok(assembled.layers.documentContext.includes('[DOCUMENT CONTEXT'));
  assert.ok(assembled.layers.toolContext.includes('[TOOL EXECUTION RESULTS'));
  assert.ok(assembled.messages[assembled.messages.length - 1].content.includes('[TOOL EXECUTION RESULTS'));
});

test('local toolExecutor executes list_files, read_file pages, search_documents, search_conversations, and safe calculate', async () => {
  const samplePdf = {
    id: 'pdf_1',
    name: 'guide.pdf',
    sizeBytes: 3000,
    mimeType: 'application/pdf',
    kind: 'document' as const,
    pageCount: 2,
    content: '[Page 1]\nIntroduction to offline AI.\n\n[Page 2]\nBattery calibration target is 82 percent.',
    estimatedTokens: 30,
  };

  const ctx = {
    attachments: [samplePdf],
    conversations: [{ id: 'c_old', title: 'Solar Notes', preview: 'Panel sizing' }],
    messages: [{ id: 'm_old', conversationId: 'c_old', content: 'Inverter efficiency reached 94 percent.' }],
  };

  const listed = await executeToolCall({ tool: 'list_files', args: {} }, ctx);
  assert.equal(listed.status, 'ok');
  assert.ok(listed.output.includes('guide.pdf'));

  const pageRead = await executeToolCall({ tool: 'read_file', args: { file: 'guide.pdf', page: 2 } }, ctx);
  assert.equal(pageRead.status, 'ok');
  assert.ok(pageRead.output.includes('82 percent'));
  assert.ok(!pageRead.output.includes('Introduction to offline AI'));

  const docSearch = await executeToolCall({ tool: 'search_documents', args: { query: 'battery calibration' } }, ctx);
  assert.equal(docSearch.status, 'ok');
  assert.ok(docSearch.output.includes('82 percent'));

  const chatSearch = await executeToolCall({ tool: 'search_conversations', args: { query: 'inverter' } }, ctx);
  assert.equal(chatSearch.status, 'ok');
  assert.ok(chatSearch.output.includes('Solar Notes'));
  assert.ok(chatSearch.output.includes('94 percent'));

  const calc = await executeToolCall({ tool: 'calculate', args: { expression: '(15 + 5) * 3 - sqrt(16)' } }, ctx);
  assert.equal(calc.status, 'ok');
  assert.ok(calc.output.endsWith('= 56'));
  assert.throws(() => evaluateMathExpression('process.exit(1)'));

  const planned = planToolCallsForTurn('/read guide.pdf page 2', [samplePdf]);
  assert.equal(planned.length, 1);
  assert.equal(planned[0].tool, 'read_file');
  assert.equal(planned[0].args.page, 2);

  const parsed = parseModelToolCalls(
    'Let me check.\n<tool_call>{"tool":"calculate","args":{"expression":"2^10"}}</tool_call>'
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].tool, 'calculate');
  assert.equal(parsed[0].args.expression, '2^10');

  // Verify import sanitization keeps valid toolResults
  const imported = validateConversationImport({
    conversation: { id: 'c_t', title: 'Tools', createdAt: 1, updatedAt: 2, preview: 'ok' },
    messages: [
      {
        id: 'm_t',
        conversationId: 'c_t',
        role: 'assistant',
        content: 'It is 56.',
        createdAt: 2,
        status: 'complete',
        toolResults: [calc],
      },
    ],
  });
  assert.equal(imported.messages[0].toolResults?.length, 1);
  assert.equal(imported.messages[0].toolResults?.[0].tool, 'calculate');
});

test('planToolCallsForTurn covers broad natural intents with clean query extraction and avoids false positives', async () => {
  const doc = {
    id: 'pdf_2',
    name: 'solar_handbook.pdf',
    sizeBytes: 4000,
    mimeType: 'application/pdf',
    kind: 'document' as const,
    pageCount: 3,
    content: '[Page 1]\nOverview.\n\n[Page 2]\nPanel voltage is 48V.\n\n[Page 3]\nWarranty lasts 10 years.',
    estimatedTokens: 40,
  };

  // File listing works even with 0 attachments
  assert.equal(planToolCallsForTurn('What did I upload?', [])[0]?.tool, 'list_files');
  assert.equal(planToolCallsForTurn('show my files', [doc])[0]?.tool, 'list_files');

  // Read intents: full read, stem reference, first/last page, tail
  assert.equal(planToolCallsForTurn('read it', [doc])[0]?.tool, 'read_file');
  assert.equal(planToolCallsForTurn('open solar_handbook', [doc])[0]?.tool, 'read_file');
  assert.equal(planToolCallsForTurn('show the first page', [doc])[0]?.args.page, 1);
  assert.equal(planToolCallsForTurn('read the last page', [doc])[0]?.args.page, -1);
  assert.equal(planToolCallsForTurn('show the end of the file', [doc])[0]?.args.tail, true);

  // Verify last-page execution returns Page 3 accurately
  const lastPageRes = await executeToolCall(
    { tool: 'read_file', args: { file: 'solar_handbook.pdf', page: -1 } },
    { attachments: [doc], conversations: [], messages: [] }
  );
  assert.ok(lastPageRes.output.includes('Warranty lasts 10 years.'));
  assert.ok(!lastPageRes.output.includes('Overview.'));

  // Search documents extracts clean query and annotates page numbers
  const searchIntent = planToolCallsForTurn('Which page mentions panel voltage?', [doc]);
  assert.equal(searchIntent[0]?.tool, 'search_documents');
  assert.equal(searchIntent[0]?.args.query, 'panel voltage');

  const docSearchRes = await executeToolCall(searchIntent[0], {
    attachments: [doc],
    conversations: [],
    messages: [],
  });
  assert.ok(docSearchRes.output.includes('page'));

  // Past-conversation search intents
  const pastChat1 = planToolCallsForTurn('Did we talk about solar inverter before?', []);
  assert.equal(pastChat1[0]?.tool, 'search_conversations');
  assert.equal(pastChat1[0]?.args.query, 'solar inverter');

  const pastChat2 = planToolCallsForTurn('look through my history for warranty', []);
  assert.equal(pastChat2[0]?.tool, 'search_conversations');
  assert.equal(pastChat2[0]?.args.query, 'warranty');

  // Math intents: bare expression, percentage, natural words
  assert.equal(planToolCallsForTurn('25 * 48', [])[0]?.tool, 'calculate');
  const pct = planToolCallsForTurn('what is 15% of 240?', []);
  assert.equal(pct[0]?.tool, 'calculate');
  const pctRes = await executeToolCall(pct[0], { attachments: [], conversations: [], messages: [] });
  assert.ok(pctRes.output.endsWith('= 36'));

  const words = planToolCallsForTurn('how much is 12 times 8?', []);
  assert.equal(words[0]?.tool, 'calculate');
  const wordsRes = await executeToolCall(words[0], { attachments: [], conversations: [], messages: [] });
  assert.ok(wordsRes.output.endsWith('= 96'));

  // False-positive guards: dates, versions, and normal chat should NOT trigger tools
  assert.equal(planToolCallsForTurn('2027-01-01', []).length, 0);
  assert.equal(planToolCallsForTurn('v1.2.3', []).length, 0);
  assert.equal(planToolCallsForTurn('Tell me a short story about rain.', []).length, 0);
});

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function attachFakeWebLLMEngine(
  adapter: WebLLMAdapter,
  fakeEngine: {
    chat: { completions: { create: (opts: unknown) => Promise<AsyncIterable<unknown>> } };
    interruptGenerate: () => void;
    unload: () => Promise<void>;
  },
  modelId = 'qwen2.5-0.5b-instruct',
  supportsVision = false
) {
  const internal = adapter as unknown as {
    engine: unknown;
    activeModelSupportsVision: boolean;
    status: {
      modelId: string | null;
      runtime: 'webllm';
      backend: 'webgpu';
      state: string;
      progress: number;
      progressText: string;
      initTimeMs: number | null;
      errorMessage: string | null;
      usingWorker: boolean;
    };
  };
  internal.engine = fakeEngine;
  internal.activeModelSupportsVision = supportsVision;
  internal.status = {
    modelId,
    runtime: 'webllm',
    backend: 'webgpu',
    state: 'loaded',
    progress: 1,
    progressText: 'Model ready',
    initTimeMs: 10,
    errorMessage: null,
    usingWorker: true,
  };
}

function makeTrackedAbortController() {
  const controller = new AbortController();
  let added = 0;
  let removed = 0;
  const origAdd = controller.signal.addEventListener.bind(controller.signal);
  const origRemove = controller.signal.removeEventListener.bind(controller.signal);
  controller.signal.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) => {
    if (type === 'abort') added += 1;
    return origAdd(type, listener, opts);
  }) as typeof controller.signal.addEventListener;
  controller.signal.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, opts?: boolean | EventListenerOptions) => {
    if (type === 'abort') removed += 1;
    return origRemove(type, listener, opts);
  }) as typeof controller.signal.removeEventListener;
  return {
    controller,
    get added() {
      return added;
    },
    get removed() {
      return removed;
    },
  };
}

test('errorHandler classifies disposed-resource errors explicitly without hiding raw details', () => {
  const orig = new Error('Object has already been disposed.');
  const normalized = normalizeAIError(orig, 'GENERATION_FAILED');
  assert.equal(normalized.code, 'RESOURCE_DISPOSED');
  assert.equal(normalized.details, 'Object has already been disposed.');
  assert.equal((normalized as Error & { cause?: unknown }).cause, orig);
});

test('WebLLMAdapter handles normal, repeated, and stopped generations cleanly with no leaked listeners', async () => {
  const adapter = new WebLLMAdapter();
  let createCalls = 0;
  let interruptCalls = 0;
  const secondTokenGate = createDeferred<void>();
  let secondStreamInterrupted = false;

  attachFakeWebLLMEngine(adapter, {
    chat: {
      completions: {
        create: async () => {
          createCalls += 1;
          const callNum = createCalls;
          return {
            async *[Symbol.asyncIterator]() {
              yield { choices: [{ delta: { content: `Chunk ${callNum}A ` } }] };
              if (callNum === 2) {
                await secondTokenGate.promise;
                if (secondStreamInterrupted) return;
              }
              yield {
                choices: [{ delta: { content: `Chunk ${callNum}B` }, finish_reason: 'stop' }],
                usage: { completion_tokens: 4 },
              };
            },
          };
        },
      },
    },
    interruptGenerate: () => {
      interruptCalls += 1;
      secondStreamInterrupted = true;
      secondTokenGate.resolve();
    },
    unload: async () => {},
  });

  // 1. Normal generation
  const tracked1 = makeTrackedAbortController();
  const seen1: string[] = [];
  const res1 = await adapter.generate([{ role: 'user', content: 'hi' }], {
    params: DEFAULT_GENERATION_PARAMS,
    signal: tracked1.controller.signal,
    onToken: (full) => seen1.push(full),
  });
  assert.equal(res1.stopped, false);
  assert.equal(res1.text, 'Chunk 1A Chunk 1B');
  assert.equal(res1.metrics.finishReason, 'stop');
  assert.equal(res1.metrics.outputTokens, 4);
  assert.equal(seen1.length, 2);
  assert.equal(tracked1.added, 1);
  assert.equal(tracked1.removed, 1);

  // 2. Stopping active generation via stop()
  const tracked2 = makeTrackedAbortController();
  const gen2 = adapter.generate([{ role: 'user', content: 'stream' }], {
    params: DEFAULT_GENERATION_PARAMS,
    signal: tracked2.controller.signal,
    onToken: (full) => {
      if (full.includes('Chunk 2A')) {
        adapter.stop();
      }
    },
  });
  const res2 = await gen2;
  assert.equal(interruptCalls, 1);
  assert.equal(res2.stopped, true);
  assert.equal(res2.metrics.finishReason, 'abort');
  assert.equal(res2.text, 'Chunk 2A ');
  assert.equal(tracked2.added, 1);
  assert.equal(tracked2.removed, 1);

  // 3. Repeated generation immediately after stop must NOT inherit cancelled state
  const tracked3 = makeTrackedAbortController();
  const res3 = await adapter.generate([{ role: 'user', content: 'again' }], {
    params: DEFAULT_GENERATION_PARAMS,
    signal: tracked3.controller.signal,
    onToken: () => {},
  });
  assert.equal(res3.stopped, false);
  assert.equal(res3.text, 'Chunk 3A Chunk 3B');
  assert.equal(tracked3.added, 1);
  assert.equal(tracked3.removed, 1);
});

test('WebLLMAdapter blocks concurrent generation and defers engine.unload() until active stream finishes', async () => {
  const adapter = new WebLLMAdapter();
  const events: string[] = [];
  const holdStream = createDeferred<void>();
  let unloadCalls = 0;

  attachFakeWebLLMEngine(adapter, {
    chat: {
      completions: {
        create: async () => ({
          async *[Symbol.asyncIterator]() {
            events.push('token-1');
            yield { choices: [{ delta: { content: 'Hello ' } }] };
            await holdStream.promise;
            events.push('stream-exit');
          },
        }),
      },
    },
    interruptGenerate: () => {
      events.push('interrupt');
      holdStream.resolve();
    },
    unload: async () => {
      unloadCalls += 1;
      events.push('engine-unload');
    },
  });

  const firstTokenSeen = createDeferred<void>();
  const genPromise = adapter.generate([{ role: 'user', content: 'long' }], {
    params: DEFAULT_GENERATION_PARAMS,
    onToken: () => firstTokenSeen.resolve(),
  });

  await firstTokenSeen.promise;

  // Concurrent generate must fail explicitly instead of sharing the active engine
  await assert.rejects(
    () =>
      adapter.generate([{ role: 'user', content: 'concurrent' }], {
        params: DEFAULT_GENERATION_PARAMS,
        onToken: () => {},
      }),
    (err: unknown) => err instanceof LocalAIError && err.code === 'GENERATION_FAILED' && /already in progress/i.test(err.message)
  );

  // Overlapping unload calls coalesce and MUST wait for stream-exit before engine.unload()
  const unload1 = adapter.unload();
  const unload2 = adapter.unload();
  const [genRes] = await Promise.all([genPromise, unload1, unload2]);

  assert.equal(genRes.stopped, true);
  assert.equal(unloadCalls, 1);
  assert.ok(events.indexOf('interrupt') < events.indexOf('engine-unload'));
  assert.ok(events.indexOf('stream-exit') < events.indexOf('engine-unload'));
  assert.equal(adapter.getStatus().modelId, null);
});

test('WebLLMAdapter surfaces disposed/device-lost errors honestly without retrying and cleans up after stream exits', async () => {
  for (const scenario of [
    { raw: 'Object has already been disposed.', expectedCode: 'RESOURCE_DISPOSED' },
    { raw: 'Device was lost. Detailed error: [object GPUDeviceLostInfo].', expectedCode: 'OUT_OF_MEMORY' },
  ] as const) {
    const adapter = new WebLLMAdapter();
    const events: string[] = [];
    let createCalls = 0;

    attachFakeWebLLMEngine(adapter, {
      chat: {
        completions: {
          create: async () => {
            createCalls += 1;
            return {
              async *[Symbol.asyncIterator]() {
                yield { choices: [{ delta: { content: 'Partial' } }] };
                events.push('throw');
                throw new Error(scenario.raw);
              },
            };
          },
        },
      },
      interruptGenerate: () => {},
      unload: async () => {
        events.push('unload');
      },
    });

    await assert.rejects(
      () =>
        adapter.generate([{ role: 'user', content: 'test' }], {
          params: DEFAULT_GENERATION_PARAMS,
          onToken: () => {},
        }),
      (err: unknown) =>
        err instanceof LocalAIError &&
        err.code === scenario.expectedCode &&
        err.details === scenario.raw
    );

    assert.equal(createCalls, 1, 'must not auto-retry fatal errors');
    assert.deepEqual(events, ['throw', 'unload']);
    assert.equal(adapter.getStatus().state, 'failed');
    assert.ok(adapter.getStatus().errorMessage);
  }
});

test('WebLLMAdapter rejects image input on text-only model without attaching abort listener', async () => {
  const adapter = new WebLLMAdapter();
  attachFakeWebLLMEngine(
    adapter,
    {
      chat: {
        completions: {
          create: async () => ({
            async *[Symbol.asyncIterator]() {},
          }),
        },
      },
      interruptGenerate: () => {},
      unload: async () => {},
    },
    'qwen2.5-0.5b-instruct',
    false
  );

  const tracked = makeTrackedAbortController();
  await assert.rejects(
    () =>
      adapter.generate([{ role: 'user', content: 'describe', images: ['data:image/png;base64,AAAA'] }], {
        params: DEFAULT_GENERATION_PARAMS,
        signal: tracked.controller.signal,
        onToken: () => {},
      }),
    (err: unknown) => err instanceof LocalAIError && err.code === 'UNSUPPORTED_MODEL'
  );
  assert.equal(tracked.added, 0);
  assert.equal(tracked.removed, 0);
});

test('ModelManager prevents concurrent generation and stops/waits before unloading during model switch', async () => {
  const internal = modelManager as unknown as {
    activeAdapter: {
      generate: (msgs: unknown, opts: { onToken: (full: string, delta: string) => void }) => Promise<unknown>;
      stop: () => void;
      unload: () => Promise<void>;
    } | null;
    activeVariant: unknown;
    status: {
      modelId: string | null;
      runtime: 'webllm' | null;
      backend: 'webgpu' | null;
      state: string;
      progress: number;
      progressText: string;
      initTimeMs: number | null;
      errorMessage: string | null;
      usingWorker: boolean;
    };
  };

  const origAdapter = internal.activeAdapter;
  const origVariant = internal.activeVariant;
  const origStatus = { ...internal.status };
  const events: string[] = [];
  const holdGen = createDeferred<void>();
  const startedGen = createDeferred<void>();

  try {
    internal.status = {
      modelId: 'qwen2.5-0.5b-instruct',
      runtime: 'webllm',
      backend: 'webgpu',
      state: 'loaded',
      progress: 1,
      progressText: 'Model ready',
      initTimeMs: 5,
      errorMessage: null,
      usingWorker: true,
    };
    internal.activeAdapter = {
      generate: async (_msgs, opts) => {
        events.push('gen-start');
        opts.onToken('Hi', 'Hi');
        startedGen.resolve();
        await holdGen.promise;
        events.push('gen-end');
        return {
          text: 'Hi',
          stopped: true,
          metrics: { totalTimeMs: 10, outputTokens: 1, finishReason: 'abort' },
        };
      },
      stop: () => {
        events.push('stop');
        holdGen.resolve();
      },
      unload: async () => {
        events.push('unload');
      },
    };

    const genPromise = modelManager.generate([{ role: 'user', content: 'hi' }], DEFAULT_GENERATION_PARAMS, {
      onToken: () => {},
    });
    await startedGen.promise;

    await assert.rejects(
      () =>
        modelManager.generate([{ role: 'user', content: 'second' }], DEFAULT_GENERATION_PARAMS, {
          onToken: () => {},
        }),
      (err: unknown) => err instanceof LocalAIError && err.code === 'GENERATION_FAILED'
    );

    const unloadPromise = modelManager.unloadActiveModel();
    await Promise.all([genPromise, unloadPromise]);

    assert.deepEqual(events, ['gen-start', 'stop', 'gen-end', 'unload']);
    assert.equal(modelManager.isModelLoaded(), false);
  } finally {
    internal.activeAdapter = origAdapter;
    internal.activeVariant = origVariant;
    internal.status = origStatus;
  }
});

test('WebLLMAdapter coordinates stop() with unload() without double-interrupting', async () => {
  const adapter = new WebLLMAdapter();
  let interruptCalls = 0;
  let unloadCalls = 0;
  const gate = createDeferred<void>();
  const started = createDeferred<void>();

  attachFakeWebLLMEngine(adapter, {
    chat: {
      completions: {
        create: async () => ({
          async *[Symbol.asyncIterator]() {
            yield { choices: [{ delta: { content: 'A' } }] };
            started.resolve();
            await gate.promise;
          },
        }),
      },
    },
    interruptGenerate: () => {
      interruptCalls += 1;
    },
    unload: async () => {
      unloadCalls += 1;
    },
  });

  const genPromise = adapter.generate([{ role: 'user', content: 'test' }], {
    params: DEFAULT_GENERATION_PARAMS,
    onToken: () => {},
  });
  await started.promise;

  // Call stop() then immediately unload(); interruptGenerate should only fire once.
  adapter.stop();
  const unloadPromise = adapter.unload();
  assert.equal(unloadCalls, 0, 'unload() must wait for active generation before calling engine.unload()');
  assert.equal(interruptCalls, 1);

  gate.resolve();
  const [res] = await Promise.all([genPromise, unloadPromise]);
  assert.equal(res.stopped, true);
  assert.equal(interruptCalls, 1);
  assert.equal(unloadCalls, 1);
});

test('WebLLMAdapter never calls engine.unload() on timeout while main-thread generation is still active', async () => {
  const adapter = new WebLLMAdapter();
  const internal = adapter as unknown as {
    waitForActiveGenerationToSettle: (timeoutMs?: number) => Promise<'settled' | 'timeout'>;
  };
  const origWait = internal.waitForActiveGenerationToSettle.bind(adapter);
  // Shorten timeout only for this test
  internal.waitForActiveGenerationToSettle = () => origWait(15);

  const events: string[] = [];
  const gate = createDeferred<void>();
  const started = createDeferred<void>();

  attachFakeWebLLMEngine(adapter, {
    chat: {
      completions: {
        create: async () => ({
          async *[Symbol.asyncIterator]() {
            yield { choices: [{ delta: { content: 'B' } }] };
            started.resolve();
            await gate.promise;
            events.push('stream-exit');
          },
        }),
      },
    },
    interruptGenerate: () => {
      events.push('interrupt');
      // Intentionally ignore interrupt past timeout to simulate slow GPU decode/prefill
    },
    unload: async () => {
      events.push('engine-unload');
    },
  });

  const genPromise = adapter.generate([{ role: 'user', content: 'slow' }], {
    params: DEFAULT_GENERATION_PARAMS,
    onToken: () => {},
  });
  await started.promise;

  await adapter.unload();
  assert.ok(!events.includes('engine-unload'), 'engine.unload() MUST NOT run while generation is still active');

  gate.resolve();
  const genRes = await genPromise;
  assert.equal(genRes.stopped, true);
  assert.deepEqual(events, ['interrupt', 'stream-exit', 'engine-unload']);
});

test('idle unload() before load never leaves unloadPromise stuck for subsequent generate()', async () => {
  // Mirrors WebLLMAdapter.initialize() calling await this.unload() on a fresh adapter.
  const adapter = new WebLLMAdapter();
  await adapter.unload();

  attachFakeWebLLMEngine(adapter, {
    chat: {
      completions: {
        create: async () => ({
          async *[Symbol.asyncIterator]() {
            yield { choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] };
          },
        }),
      },
    },
    interruptGenerate: () => {},
    unload: async () => {},
  });

  const adapterRes = await adapter.generate([{ role: 'user', content: 'hi' }], {
    params: DEFAULT_GENERATION_PARAMS,
    onToken: () => {},
  });
  assert.equal(adapterRes.text, 'OK');

  // Mirrors ModelManager.unloadActiveModel() called with no active adapter, then generating once loaded.
  const internal = modelManager as unknown as {
    activeAdapter: {
      generate: (msgs: unknown, opts: { onToken: (full: string, delta: string) => void }) => Promise<unknown>;
      stop: () => void;
      unload: () => Promise<void>;
    } | null;
    status: {
      modelId: string | null;
      runtime: 'webllm' | null;
      backend: 'webgpu' | null;
      state: string;
      progress: number;
      progressText: string;
      initTimeMs: number | null;
      errorMessage: string | null;
      usingWorker: boolean;
    };
  };
  const origAdapter = internal.activeAdapter;
  const origStatus = { ...internal.status };
  try {
    internal.activeAdapter = null;
    await modelManager.unloadActiveModel();

    internal.status = {
      modelId: 'qwen2.5-0.5b-instruct',
      runtime: 'webllm',
      backend: 'webgpu',
      state: 'loaded',
      progress: 1,
      progressText: 'Model ready',
      initTimeMs: 5,
      errorMessage: null,
      usingWorker: true,
    };
    internal.activeAdapter = {
      generate: async () => ({
        text: 'Manager OK',
        stopped: false,
        metrics: { totalTimeMs: 5, outputTokens: 2, finishReason: 'stop' },
      }),
      stop: () => {},
      unload: async () => {},
    };

    const mgrRes = await modelManager.generate([{ role: 'user', content: 'hi' }], DEFAULT_GENERATION_PARAMS, {
      onToken: () => {},
    });
    assert.equal(mgrRes.text, 'Manager OK');
  } finally {
    internal.activeAdapter = origAdapter;
    internal.status = origStatus;
  }
});




