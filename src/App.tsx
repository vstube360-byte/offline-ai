import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveModelStatus,
  AppSettings,
  CanvasDocument,
  ChatAttachment,
  ChatMessage,
  ConfirmDialogState,
  Conversation,
  ConversationDetailsInfo,
  DropdownMenuItem,
  Folder,
  GenerationParams,
  HardwareCapabilities,
  MessageFeedback,
  MessageVersion,
  ModelConfig,
  RuntimeId,
  SearchMatchResult,
  SettingsTab,
  StorageStats,
  ToastItem,
  ToolExecutionRecord,
} from './types.ts';
import {
  clearAllData,
  createId,
  DEFAULT_SETTINGS,
  deleteConversation,
  deleteMessagesForConversation,
  deleteMessagesFromTimestamp,
  downloadFile,
  formatFullDateTime,
  getAllConversations,
  getAllMessages,
  getMessagesForConversation,
  getStorageStats,
  importConversationsData,
  initStorage,
  loadFolders,
  loadSettings,
  requestPersistentStorage,
  saveConversation,
  saveFolders,
  saveMessage,
  saveSettings,
  slugifyFilename,
  validateGenerationParams,
  validateSettingsImport,
} from './lib/storage.ts';
import {
  assemblePromptLayers,
  composeSystemPrompt,
  estimateConversationTokens,
  estimateTokens,
} from './lib/ai/contextManager.ts';
import {
  executeToolCall,
  parseModelToolCalls,
  planToolCallsForTurn,
} from './lib/ai/toolExecutor.ts';
import { formatErrorForUser, normalizeAIError } from './lib/ai/errorHandler.ts';
import { modelManager } from './lib/ai/modelManager.ts';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  RAG_THRESHOLD_CHARS,
  readFileAttachment,
} from './lib/fileAttachments.ts';
import { backgroundClient } from './lib/backgroundClient.ts';
import { deriveConversationTitle } from './lib/title.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { Header } from './components/Header.tsx';
import { EmptyState } from './components/EmptyState.tsx';
import { MessageList } from './components/MessageList.tsx';
import { Composer } from './components/Composer.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { ModelLibraryModal } from './components/ModelLibraryModal.tsx';
import { CanvasPanel } from './components/CanvasPanel.tsx';
import { FolderModal } from './components/FolderModal.tsx';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon, SearchIcon } from './components/Icons.tsx';
import {
  ConfirmModal,
  DetailsModal,
  DropdownMenu,
  ToastContainer,
  type DropdownState,
} from './components/Modals.tsx';

const CLOSED_CONFIRM: ConfirmDialogState = {
  open: false,
  title: 'Confirm',
  message: '',
  confirmLabel: 'Confirm',
  danger: false,
  onConfirm: null,
};

const CLOSED_DROPDOWN: DropdownState = {
  open: false,
  anchorRect: null,
  anchorId: undefined,
  items: [],
};

const MOBILE_BREAKPOINT = 900;

export default function App() {
  const isOnline = useOnlineStatus();

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composerValue, setComposerValue] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [searchRevision, setSearchRevision] = useState(0);
  const [searchResults, setSearchResults] = useState<{
    matchingIds: string[] | null;
    matchesByConv: Record<string, SearchMatchResult>;
  }>({ matchingIds: null, matchesByConv: {} });
  const [isGenerating, setIsGenerating] = useState(false);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [canvasDoc, setCanvasDoc] = useState<CanvasDocument | null>(null);

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatchIndex, setFindMatchIndex] = useState(0);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  const [models, setModels] = useState<ModelConfig[]>(() => modelManager.getModels());
  const [activeModelStatus, setActiveModelStatus] = useState<ActiveModelStatus>(() =>
    modelManager.getActiveStatus()
  );
  const [capabilities, setCapabilities] = useState<HardwareCapabilities | null>(() =>
    modelManager.getCapabilities()
  );
  const [modelLibraryOpen, setModelLibraryOpen] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT : false
  );
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= MOBILE_BREAKPOINT : false
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [stats, setStats] = useState<StorageStats>({
    conversationCount: 0,
    messageCount: 0,
    bytesUsed: 0,
    usingFallback: false,
  });

  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(CLOSED_CONFIRM);
  const [detailsInfo, setDetailsInfo] = useState<ConversationDetailsInfo | null>(null);
  const [dropdown, setDropdown] = useState<DropdownState>(CLOSED_DROPDOWN);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const importConvsInputRef = useRef<HTMLInputElement | null>(null);
  const importSettingsInputRef = useRef<HTMLInputElement | null>(null);
  const allMessagesRef = useRef<{ id: string; conversationId: string; content: string }[]>([]);
  const highlightTimerRef = useRef<number | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const streamRafRef = useRef<number | null>(null);
  const lastStreamFrameCostRef = useRef(0);
  const skipNextStreamFrameRef = useRef(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  const showToast = useCallback((message: string) => {
    const id = createId('toast');
    setToasts((prev) => [...prev, { id, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, exiting: true } : t)));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 180);
    }, 2600);
  }, []);

  const refreshStats = useCallback(async () => {
    const nextStats = await getStorageStats();
    setStats(nextStats);
  }, []);

  // Subscribe to ModelManager updates
  useEffect(() => {
    const sync = () => {
      setModels(modelManager.getModels());
      setActiveModelStatus(modelManager.getActiveStatus());
      setCapabilities(modelManager.getCapabilities());
    };
    const unsubscribe = modelManager.subscribe(sync);
    sync();
    return unsubscribe;
  }, []);

  // Apply theme & display attributes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-accent', settings.accent);
    root.setAttribute('data-font-size', settings.fontSize);
    root.setAttribute('data-density', settings.density);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#101010' : '#fafafa');
    }
  }, [settings]);

  // Track viewport width for slide-over backdrop mode
  useEffect(() => {
    const handleResize = () => {
      setIsNarrowViewport(window.innerWidth <= MOBILE_BREAKPOINT);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Initial storage, model manager, and capability hydration
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const initResult = await initStorage();
      const [loadedSettings, loadedConversations, loadedFolders, allMsgs] = await Promise.all([
        loadSettings(),
        getAllConversations(),
        loadFolders(),
        getAllMessages(),
      ]);
      if (cancelled) return;

      allMessagesRef.current = allMsgs.map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        content: m.content,
      }));
      setSettings(loadedSettings);
      setConversations(loadedConversations);
      setFolders(loadedFolders);
      if (loadedConversations.length > 0) {
        const firstId = loadedConversations[0].id;
        setActiveConversationId(firstId);
        const initialMsgs = await getMessagesForConversation(firstId);
        if (!cancelled) setMessages(initialMsgs);
      }

      const detected = await modelManager.init();
      if (!cancelled) {
        setCapabilities(detected);
        setModels(modelManager.getModels());
        setActiveModelStatus(modelManager.getActiveStatus());
      }

      await refreshStats();

      if (initResult.fallback) {
        showToast('Using temporary memory storage (IndexedDB unavailable)');
      }

      // Restore the last used cached model automatically on refresh (zero network required)
      if (!cancelled && loadedSettings.selectedModelId && loadedSettings.selectedRuntime) {
        const rec = modelManager.getRecord(
          loadedSettings.selectedModelId,
          loadedSettings.selectedRuntime
        );
        const isCached = rec?.state === 'cached' || rec?.state === 'downloaded';
        if (isCached && !modelManager.isModelLoaded()) {
          const compat = modelManager.getCompatibility(loadedSettings.selectedModelId);
          if (compat && (compat.level === 'recommended' || compat.level === 'compatible')) {
            try {
              await modelManager.loadModel(
                loadedSettings.selectedModelId,
                loadedSettings.selectedRuntime,
                { contextLength: loadedSettings.generation.contextLength }
              );
              if (!cancelled) {
                await refreshStats();
              }
            } catch (err) {
              if (!cancelled) {
                const normalized = normalizeAIError(err);
                if (normalized.code !== 'ABORTED') {
                  showToast(`Cached model ready — tap header to reload (${normalized.message})`);
                }
              }
            }
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshStats, showToast]);

  // Only auto-scroll while the user hasn't scrolled away from the bottom (batched per animation frame)
  useEffect(() => {
    if (!settings.autoScroll || !shouldAutoScrollRef.current) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      if (!shouldAutoScrollRef.current) return;
      const container = scrollContainerRef.current;
      if (!container) return;
      container.scrollTop = container.scrollHeight;
      lastScrollTopRef.current = container.scrollTop;
    });
  }, [messages, settings.autoScroll]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
      if (streamRafRef.current !== null) window.cancelAnimationFrame(streamRafRef.current);
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  // Run full-text search across all chats off the UI thread via background.worker.ts
  useEffect(() => {
    const q = deferredSearchQuery.trim();
    if (!q) {
      setSearchResults({ matchingIds: null, matchesByConv: {} });
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const convSnap = conversations.map((c) => ({
        id: c.id,
        title: c.title,
        preview: c.preview,
      }));
      void backgroundClient
        .search(q, convSnap, allMessagesRef.current)
        .then((res) => {
          if (cancelled) return;
          startTransition(() => {
            setSearchResults({
              matchingIds: res.matchingConversationIds,
              matchesByConv: res.matchesByConversation,
            });
          });
        });
    }, 110);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [deferredSearchQuery, conversations, searchRevision]);

  const upsertSearchIndexMessage = useCallback((msg: ChatMessage) => {
    const entry = { id: msg.id, conversationId: msg.conversationId, content: msg.content };
    const idx = allMessagesRef.current.findIndex((m) => m.id === msg.id);
    if (idx === -1) {
      allMessagesRef.current.push(entry);
    } else {
      allMessagesRef.current[idx] = entry;
    }
    setSearchRevision((r) => r + 1);
  }, []);

  const flashHighlightMessage = useCallback((messageId: string) => {
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedMessageId(messageId);
    window.setTimeout(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(messageId)
        : messageId.replace(/"/g, '\\"');
      const target = container.querySelector<HTMLElement>(`[data-message-id="${escaped}"]`);
      if (target) {
        shouldAutoScrollRef.current = false;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 50);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedMessageId((cur) => (cur === messageId ? null : cur));
      highlightTimerRef.current = null;
    }, 2400);
  }, []);

  const handleChatScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const currentTop = el.scrollTop;
    const distanceFromBottom = el.scrollHeight - currentTop - el.clientHeight;
    const scrolledUp = currentTop < lastScrollTopRef.current - 2;
    lastScrollTopRef.current = currentTop;

    if (distanceFromBottom <= 80) {
      shouldAutoScrollRef.current = true;
      setShowScrollToBottom(false);
    } else if (scrolledUp || distanceFromBottom > 120) {
      shouldAutoScrollRef.current = false;
      setShowScrollToBottom(true);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    shouldAutoScrollRef.current = true;
    setShowScrollToBottom(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  const stopGeneration = useCallback(() => {
    modelManager.stop();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const openMenu = useCallback(
    (anchor: HTMLElement, items: DropdownMenuItem[], anchorId?: string) => {
      setDropdown((prev) => {
        if (prev.open && anchorId && prev.anchorId === anchorId) {
          return CLOSED_DROPDOWN;
        }
        return {
          open: true,
          anchorRect: anchor.getBoundingClientRect(),
          anchorId,
          items,
        };
      });
    },
    []
  );

  const closeMenu = useCallback(() => {
    setDropdown(CLOSED_DROPDOWN);
  }, []);

  const handleUpdateSetting = useCallback(
    <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value };
        void saveSettings(next);
        return next;
      });
    },
    []
  );

  const handleUpdateGeneration = useCallback((patch: Partial<GenerationParams>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        generation: validateGenerationParams({ ...prev.generation, ...patch }),
      };
      void saveSettings(next);
      return next;
    });
  }, []);

  const handleLoadModel = useCallback(
    async (modelId: string, runtime: RuntimeId) => {
      const model = modelManager.getModel(modelId);
      const compat = modelManager.getCompatibility(modelId);
      const doLoad = async () => {
        stopGeneration();
        try {
          await modelManager.loadModel(modelId, runtime, {
            contextLength: settings.generation.contextLength,
          });
          setSettings((prev) => {
            const next = { ...prev, selectedModelId: modelId, selectedRuntime: runtime };
            void saveSettings(next);
            return next;
          });
          await refreshStats();
          showToast(`Loaded ${model?.name ?? modelId}`);
        } catch (err) {
          const normalized = normalizeAIError(err);
          if (normalized.code !== 'ABORTED') {
            showToast(normalized.message);
          }
          await refreshStats();
        }
      };

      if (compat && compat.level === 'caution') {
        setConfirmState({
          open: true,
          title: `Memory warning: ${model?.name ?? modelId}`,
          message: `${compat.summary} Loading a model larger than the browser tab memory budget may crash the page on 4 GB iPads. Continue anyway?`,
          confirmLabel: 'Load Anyway',
          danger: true,
          onConfirm: doLoad,
        });
        return;
      }

      await doLoad();
    },
    [refreshStats, settings.generation.contextLength, showToast, stopGeneration]
  );

  const handleUnloadModel = useCallback(async () => {
    stopGeneration();
    await modelManager.unloadActiveModel();
    await refreshStats();
    showToast('Model unloaded');
  }, [refreshStats, showToast, stopGeneration]);

  const handleDeleteModelCache = useCallback(
    (modelId: string, runtime: RuntimeId) => {
      const model = modelManager.getModel(modelId);
      setConfirmState({
        open: true,
        title: 'Delete cached model?',
        message: `Remove cached ${runtime.toUpperCase()} weights for "${model?.name ?? modelId}" from browser storage? Conversations will be preserved.`,
        confirmLabel: 'Delete Cache',
        danger: true,
        onConfirm: async () => {
          try {
            await modelManager.deleteCachedModel(modelId, runtime);
            await refreshStats();
            showToast('Model cache removed');
          } catch (err) {
            showToast(formatErrorForUser(err));
          }
        },
      });
    },
    [refreshStats, showToast]
  );

  const handleAddFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const availableSlots = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - pendingAttachments.length);
      if (availableSlots === 0) {
        showToast(`Maximum ${MAX_ATTACHMENTS_PER_MESSAGE} files per message`);
        return;
      }

      const toProcess = incoming.slice(0, availableSlots);
      const added: ChatAttachment[] = [];
      let truncatedCount = 0;

      for (const file of toProcess) {
        try {
          const att = await readFileAttachment(file);
          added.push(att);
          if (att.truncated) truncatedCount += 1;
        } catch (err) {
          showToast(err instanceof Error ? err.message : `Unable to read "${file.name}"`);
        }
      }

      if (added.length > 0) {
        setPendingAttachments((prev) => [...prev, ...added].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
        if (truncatedCount > 0) {
          showToast(
            `Attached ${added.length} file(s); ${truncatedCount} truncated to fit local memory`
          );
        } else if (incoming.length > availableSlots) {
          showToast(
            `Attached ${added.length} file(s) (limit ${MAX_ATTACHMENTS_PER_MESSAGE} per message)`
          );
        } else {
          showToast(`Attached ${added.length} file(s) locally`);
        }
      }
    },
    [pendingAttachments.length, showToast]
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleNewChat = useCallback(() => {
    stopGeneration();
    setActiveConversationId(null);
    setMessages([]);
    setComposerValue('');
    setPendingAttachments([]);
    if (isNarrowViewport) setSidebarCollapsed(true);
  }, [isNarrowViewport, stopGeneration]);

  const handleSelectConversation = useCallback(
    async (id: string, targetMessageId?: string) => {
      if (id !== activeConversationId) {
        stopGeneration();
        setActiveConversationId(id);
        const loaded = await getMessagesForConversation(id);
        setMessages(loaded);
      }
      if (isNarrowViewport) setSidebarCollapsed(true);
      if (targetMessageId) {
        flashHighlightMessage(targetMessageId);
      }
    },
    [activeConversationId, flashHighlightMessage, isNarrowViewport, stopGeneration]
  );

  const runInferenceStream = useCallback(
    async ({
      conversation,
      assistantMsg,
      historyForPrompt,
      baseContent = '',
      previousOutputTokens = 0,
      preserveVersionsFrom,
    }: {
      conversation: Conversation;
      assistantMsg: ChatMessage;
      historyForPrompt: ChatMessage[];
      baseContent?: string;
      previousOutputTokens?: number;
      preserveVersionsFrom?: MessageVersion[];
    }) => {
      stopGeneration();

      if (!modelManager.isModelLoaded()) {
        const errorMsg: ChatMessage = {
          ...assistantMsg,
          content: baseContent,
          status: 'error',
          errorMessage:
            'No local AI model is loaded. Open the model selector in the header to download and load a model before generating responses.',
        };
        await saveMessage(errorMsg);
        if (activeConversationIdRef.current === conversation.id) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsg.id ? errorMsg : m))
          );
        }
        setModelLibraryOpen(true);
        await refreshStats();
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsGenerating(true);

      const statusSnap = modelManager.getActiveStatus();
      const activeModel = statusSnap.modelId ? modelManager.getModel(statusSnap.modelId) : undefined;
      const contextBudget = Math.min(
        settings.generation.contextLength,
        activeModel?.contextWindow ?? settings.generation.contextLength
      );

      // Collect attachments across the conversation for Layer 3 (Document context) & Layer 4 (Tool execution)
      const latestUserQuery =
        [...historyForPrompt].reverse().find((m) => m.role === 'user')?.content ?? '';
      const conversationAttachments: ChatAttachment[] = [];
      const seenAttIds = new Set<string>();
      for (const m of historyForPrompt) {
        if (m.role !== 'user' || !m.attachments) continue;
        for (const att of m.attachments) {
          if (!seenAttIds.has(att.id)) {
            seenAttIds.add(att.id);
            conversationAttachments.push(att);
          }
        }
      }

      // Layer 4 — Tool execution: run deterministic local file/search/calc tools when requested
      const toolContext = {
        attachments: conversationAttachments,
        conversations: conversations.map((c) => ({
          id: c.id,
          title: c.title,
          preview: c.preview,
        })),
        messages: allMessagesRef.current,
        searchConversationsFn: (
          q: string,
          convs: { id: string; title: string; preview: string }[],
          msgs: { id: string; conversationId: string; content: string }[]
        ) => backgroundClient.search(q, convs, msgs),
        ragSearchFn: (docs: { id: string; text: string }[], q: string, maxChars: number) =>
          backgroundClient.retrieveRagExcerpts(docs, q, maxChars),
      };

      const plannedCalls = planToolCallsForTurn(latestUserQuery, conversationAttachments);
      const executedTools: ToolExecutionRecord[] = [];
      for (const call of plannedCalls) {
        executedTools.push(await executeToolCall(call, toolContext));
        if (controller.signal.aborted) {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setIsGenerating(false);
          return;
        }
      }
      if (executedTools.length > 0 && activeConversationIdRef.current === conversation.id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id ? { ...m, toolResults: executedTools } : m
          )
        );
      }

      // Layer 3 — Document context: offload BM25 passage ranking for large docs to background.worker.ts
      const largeDocs = conversationAttachments
        .filter((att) => att.kind !== 'image' && att.content.length > RAG_THRESHOLD_CHARS)
        .map((att) => ({ id: att.id, text: att.content }));

      let ragOverrides:
        | Record<string, { excerpt: string; totalChunks: number; selectedChunks: number }>
        | undefined;
      if (largeDocs.length > 0) {
        const ragBudgetChars = Math.max(1800, Math.min(6000, Math.floor(contextBudget * 2.2)));
        const retrieved = await backgroundClient.retrieveRagExcerpts(
          largeDocs,
          latestUserQuery,
          ragBudgetChars
        );
        if (controller.signal.aborted) {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setIsGenerating(false);
          return;
        }
        const usedAny = Object.values(retrieved).some((r) => r.usedRag);
        if (usedAny) {
          ragOverrides = retrieved;
          showToast('Smart file search selected the most relevant passages locally');
        }
      }

      // Layer 1 — System prompt (identity & behavior only)
      const activeFolder = conversation.folderId
        ? folders.find((f) => f.id === conversation.folderId)
        : undefined;
      const systemPromptLayer = composeSystemPrompt({
        basePrompt: settings.generation.systemPrompt,
        folderPrompt: activeFolder?.systemPrompt,
        memories: settings.memoryEnabled ? settings.memories.map((m) => m.text) : [],
      });

      // Assemble all 4 separated layers: System Prompt + Conversation History + Document Context + Tool Results
      const context = assemblePromptLayers({
        systemPrompt: systemPromptLayer,
        history: historyForPrompt,
        ragOverrides,
        toolResults: executedTools,
        contextLength: contextBudget,
        maxNewTokens: settings.generation.maxNewTokens,
      });

      if (context.truncated) {
        showToast(
          `Context limit reached: omitted ${context.droppedMessageCount} older message(s) from prompt.`
        );
      }

      // Clamp maxNewTokens to remaining context headroom to prevent silent cutoffs or overflow errors
      const remainingForOutput = Math.max(64, contextBudget - context.estimatedInputTokens - 16);
      const effectiveParams = {
        ...settings.generation,
        maxNewTokens: Math.min(settings.generation.maxNewTokens, remainingForOutput),
      };

      let partialContent = '';
      let pendingFrameContent: string | null = null;
      lastStreamFrameCostRef.current = 0;
      skipNextStreamFrameRef.current = false;

      const cancelStreamFrame = () => {
        if (streamRafRef.current !== null) {
          window.cancelAnimationFrame(streamRafRef.current);
          streamRafRef.current = null;
        }
        pendingFrameContent = null;
      };

      const scheduleStreamCommit = () => {
        if (streamRafRef.current !== null) return;
        streamRafRef.current = window.requestAnimationFrame(() => {
          streamRafRef.current = null;
          // Adaptive throttle: if the previous commit exceeded a 16ms frame budget,
          // coalesce tokens for one extra frame (~30fps) so scrolling & gestures stay smooth.
          if (skipNextStreamFrameRef.current) {
            skipNextStreamFrameRef.current = false;
            if (pendingFrameContent !== null) scheduleStreamCommit();
            return;
          }
          const merged = pendingFrameContent;
          pendingFrameContent = null;
          if (merged === null) return;
          if (activeConversationIdRef.current === conversation.id) {
            const startMs = typeof performance !== 'undefined' ? performance.now() : 0;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsg.id
                  ? { ...m, content: merged, status: 'streaming' }
                  : m
              )
            );
            if (typeof performance !== 'undefined') {
              const elapsed = performance.now() - startMs;
              lastStreamFrameCostRef.current = elapsed;
              if (elapsed > 16) {
                skipNextStreamFrameRef.current = true;
              }
            }
          }
        });
      };

      try {
        const result = await modelManager.generate(context.messages, effectiveParams, {
          signal: controller.signal,
          onToken: (partial) => {
            partialContent = partial;
            pendingFrameContent = baseContent + partial;
            scheduleStreamCommit();
          },
        });
        cancelStreamFrame();

        let activeResult = result;
        let allToolResults = executedTools;

        // Optional single round-trip if a local model emits <tool_call>{...}</tool_call>
        if (!result.stopped && executedTools.length === 0) {
          const requestedToolCalls = parseModelToolCalls(result.text);
          if (requestedToolCalls.length > 0 && !controller.signal.aborted) {
            const followUpTools: ToolExecutionRecord[] = [];
            for (const call of requestedToolCalls) {
              followUpTools.push(await executeToolCall(call, toolContext));
            }
            allToolResults = followUpTools;
            if (activeConversationIdRef.current === conversation.id) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsg.id ? { ...m, content: '', toolResults: allToolResults } : m
                )
              );
            }
            const refreshedContext = assemblePromptLayers({
              systemPrompt: systemPromptLayer,
              history: historyForPrompt,
              ragOverrides,
              toolResults: allToolResults,
              contextLength: contextBudget,
              maxNewTokens: settings.generation.maxNewTokens,
            });
            const refreshedMaxNew = Math.max(
              64,
              Math.min(
                settings.generation.maxNewTokens,
                contextBudget - refreshedContext.estimatedInputTokens - 16
              )
            );
            activeResult = await modelManager.generate(
              refreshedContext.messages,
              { ...settings.generation, maxNewTokens: refreshedMaxNew },
              {
                signal: controller.signal,
                onToken: (partial) => {
                  partialContent = partial;
                  pendingFrameContent = baseContent + partial;
                  scheduleStreamCommit();
                },
              }
            );
            cancelStreamFrame();
          }
        }

        const finalText = baseContent + activeResult.text;
        const turnTokens = activeResult.metrics.outputTokens ?? 0;
        const totalOutputTokens = previousOutputTokens + turnTokens;
        const mergedMetrics = {
          ...activeResult.metrics,
          outputTokens: totalOutputTokens > 0 ? totalOutputTokens : undefined,
        };

        const versionPatch =
          preserveVersionsFrom && preserveVersionsFrom.length > 0
            ? (() => {
                const nextStatus = activeResult.stopped ? 'stopped' : 'complete';
                const nextVersions: MessageVersion[] = [
                  ...preserveVersionsFrom,
                  {
                    content: finalText,
                    status: nextStatus,
                    modelId: statusSnap.modelId ?? undefined,
                    runtime: statusSnap.runtime ?? undefined,
                    metrics: mergedMetrics,
                    createdAt: Date.now(),
                    ...(allToolResults.length > 0 ? { toolResults: allToolResults } : {}),
                  },
                ];
                return { versions: nextVersions, activeVersionIndex: nextVersions.length - 1 };
              })()
            : {};

        const finalMsg: ChatMessage = {
          ...assistantMsg,
          content: finalText,
          status: activeResult.stopped ? 'stopped' : 'complete',
          modelId: statusSnap.modelId ?? undefined,
          runtime: statusSnap.runtime ?? undefined,
          metrics: mergedMetrics,
          estimatedTokens: estimateTokens(finalText),
          ...(allToolResults.length > 0 ? { toolResults: allToolResults } : {}),
          ...versionPatch,
        };
        await saveMessage(finalMsg);
        upsertSearchIndexMessage(finalMsg);

        if (!result.stopped && result.metrics.finishReason === 'length') {
          showToast(
            `Reached max length (${effectiveParams.maxNewTokens} tok). Click Continue or raise Max new tokens in Settings.`
          );
        }

        const updatedConv: Conversation = {
          ...conversation,
          updatedAt: Date.now(),
          modelId: statusSnap.modelId,
          runtime: statusSnap.runtime,
          preview: finalText.replace(/[#*`>_~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 72),
        };
        await saveConversation(updatedConv);
        setConversations((prev) =>
          [updatedConv, ...prev.filter((c) => c.id !== updatedConv.id)].sort(
            (a, b) => b.updatedAt - a.updatedAt
          )
        );

        if (activeConversationIdRef.current === conversation.id) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsg.id ? finalMsg : m))
          );
        }
      } catch (err) {
        cancelStreamFrame();
        const normalized = normalizeAIError(err, 'GENERATION_FAILED');
        const mergedPartial = baseContent + partialContent;
        if (normalized.code === 'ABORTED') {
          const stoppedVersions =
            preserveVersionsFrom && preserveVersionsFrom.length > 0 && mergedPartial.trim()
              ? (() => {
                  const nextVersions: MessageVersion[] = [
                    ...preserveVersionsFrom,
                    {
                      content: mergedPartial,
                      status: 'stopped',
                      modelId: statusSnap.modelId ?? undefined,
                      runtime: statusSnap.runtime ?? undefined,
                      createdAt: Date.now(),
                    },
                  ];
                  return { versions: nextVersions, activeVersionIndex: nextVersions.length - 1 };
                })()
              : {};
          const stoppedMsg: ChatMessage = {
            ...assistantMsg,
            content: mergedPartial,
            status: 'stopped',
            modelId: statusSnap.modelId ?? undefined,
            runtime: statusSnap.runtime ?? undefined,
            estimatedTokens: estimateTokens(mergedPartial),
            ...stoppedVersions,
          };
          await saveMessage(stoppedMsg);
          upsertSearchIndexMessage(stoppedMsg);
          if (activeConversationIdRef.current === conversation.id) {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsg.id ? stoppedMsg : m))
            );
          }
        } else {
          const errorMsg: ChatMessage = {
            ...assistantMsg,
            content: mergedPartial,
            status: 'error',
            errorMessage: normalized.message,
            modelId: statusSnap.modelId ?? undefined,
            runtime: statusSnap.runtime ?? undefined,
          };
          await saveMessage(errorMsg);
          if (activeConversationIdRef.current === conversation.id) {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsg.id ? errorMsg : m))
            );
          }
          showToast(normalized.message);
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsGenerating(false);
        await refreshStats();
      }
    },
    [
      conversations,
      folders,
      refreshStats,
      settings.generation,
      settings.memories,
      settings.memoryEnabled,
      showToast,
      stopGeneration,
      upsertSearchIndexMessage,
    ]
  );

  const handleSendMessage = useCallback(
    async (text: string, overrideAttachments?: ChatAttachment[]) => {
      const attachedFiles = overrideAttachments ?? pendingAttachments;
      const trimmed = text.trim();
      if ((!trimmed && attachedFiles.length === 0) || isGenerating) return;

      const hasOnlyImages =
        attachedFiles.length > 0 && attachedFiles.every((a) => a.kind === 'image');
      const displayPrompt =
        trimmed ||
        (hasOnlyImages
          ? `Describe the attached image${attachedFiles.length > 1 ? 's' : ''}.`
          : `Please review the attached file${attachedFiles.length > 1 ? 's' : ''}.`);

      setComposerValue('');
      if (!overrideAttachments) {
        setPendingAttachments([]);
      }
      const now = Date.now();
      const statusSnap = modelManager.getActiveStatus();
      let targetConversation = conversations.find((c) => c.id === activeConversationId) ?? null;

      const titleSeed =
        trimmed || (attachedFiles.length > 0 ? attachedFiles[0].name : 'New Chat');

      if (!targetConversation) {
        targetConversation = {
          id: createId('conv'),
          title: deriveConversationTitle(titleSeed),
          createdAt: now,
          updatedAt: now,
          preview: displayPrompt.slice(0, 72),
          modelId: statusSnap.modelId,
          runtime: statusSnap.runtime,
        };
        await saveConversation(targetConversation);
        setActiveConversationId(targetConversation.id);
        activeConversationIdRef.current = targetConversation.id;
        setConversations((prev) => [targetConversation!, ...prev]);
      } else {
        const touched: Conversation = {
          ...targetConversation,
          updatedAt: now,
          title:
            targetConversation.title === 'New Chat'
              ? deriveConversationTitle(titleSeed)
              : targetConversation.title,
          preview: displayPrompt.slice(0, 72),
          modelId: statusSnap.modelId ?? targetConversation.modelId,
          runtime: statusSnap.runtime ?? targetConversation.runtime,
        };
        targetConversation = touched;
        await saveConversation(touched);
        setConversations((prev) =>
          [touched, ...prev.filter((c) => c.id !== touched.id)].sort(
            (a, b) => b.updatedAt - a.updatedAt
          )
        );
      }

      const userMsg: ChatMessage = {
        id: createId('msg'),
        conversationId: targetConversation.id,
        role: 'user',
        content: displayPrompt,
        createdAt: now,
        status: 'complete',
        estimatedTokens:
          estimateTokens(displayPrompt) +
          attachedFiles.reduce((sum, a) => sum + a.estimatedTokens, 0),
        ...(attachedFiles.length > 0 ? { attachments: attachedFiles } : {}),
      };

      const assistantMsg: ChatMessage = {
        id: createId('msg'),
        conversationId: targetConversation.id,
        role: 'assistant',
        content: '',
        createdAt: now + 1,
        status: 'streaming',
        modelId: statusSnap.modelId ?? undefined,
        runtime: statusSnap.runtime ?? undefined,
      };

      const historyForPrompt = [...messages, userMsg];

      await saveMessage(userMsg);
      await saveMessage(assistantMsg);
      upsertSearchIndexMessage(userMsg);
      shouldAutoScrollRef.current = true;
      setShowScrollToBottom(false);
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      await refreshStats();

      await runInferenceStream({
        conversation: targetConversation,
        assistantMsg,
        historyForPrompt,
      });
    },
    [
      activeConversationId,
      conversations,
      isGenerating,
      messages,
      pendingAttachments,
      refreshStats,
      runInferenceStream,
      upsertSearchIndexMessage,
    ]
  );

  const handleEditUserMessage = useCallback(
    async (userMessageId: string, newContent: string) => {
      if (isGenerating || !activeConversationId) return;
      const targetConversation = conversations.find((c) => c.id === activeConversationId);
      if (!targetConversation) return;

      const idx = messages.findIndex((m) => m.id === userMessageId);
      if (idx === -1) return;

      const original = messages[idx];
      const updatedUserMsg: ChatMessage = {
        ...original,
        content: newContent,
        estimatedTokens:
          estimateTokens(newContent) +
          (original.attachments?.reduce((sum, a) => sum + a.estimatedTokens, 0) ?? 0),
      };

      // Remove messages strictly after this edited user message and regenerate from the edited turn
      const subsequent = messages.slice(idx + 1);
      if (subsequent.length > 0) {
        const dropIds = new Set(subsequent.map((m) => m.id));
        allMessagesRef.current = allMessagesRef.current.filter((m) => !dropIds.has(m.id));
        await deleteMessagesFromTimestamp(activeConversationId, subsequent[0].createdAt);
      }
      await saveMessage(updatedUserMsg);
      upsertSearchIndexMessage(updatedUserMsg);

      const statusSnap = modelManager.getActiveStatus();
      const newAssistantMsg: ChatMessage = {
        id: createId('msg'),
        conversationId: activeConversationId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        status: 'streaming',
        modelId: statusSnap.modelId ?? undefined,
        runtime: statusSnap.runtime ?? undefined,
      };
      await saveMessage(newAssistantMsg);

      const historyForPrompt = [...messages.slice(0, idx), updatedUserMsg];
      setMessages([...historyForPrompt, newAssistantMsg]);

      await runInferenceStream({
        conversation: targetConversation,
        assistantMsg: newAssistantMsg,
        historyForPrompt,
      });
    },
    [activeConversationId, conversations, isGenerating, messages, runInferenceStream, upsertSearchIndexMessage]
  );

  const handleRegenerateOrRetry = useCallback(
    async (assistantMessageId: string) => {
      if (isGenerating || !activeConversationId) return;
      const targetConversation = conversations.find((c) => c.id === activeConversationId);
      if (!targetConversation) return;

      const idx = messages.findIndex((m) => m.id === assistantMessageId);
      if (idx === -1) return;

      const historyForPrompt = messages.slice(0, idx);
      const hasUserTurn = historyForPrompt.some((m) => m.role === 'user');
      if (!hasUserTurn) return;

      const existing = messages[idx];
      const priorVersions: MessageVersion[] =
        existing.versions && existing.versions.length > 0
          ? [...existing.versions]
          : existing.content.trim().length > 0 && existing.status !== 'error'
            ? [
                {
                  content: existing.content,
                  status: existing.status,
                  modelId: existing.modelId,
                  runtime: existing.runtime,
                  metrics: existing.metrics,
                  createdAt: existing.createdAt,
                  ...(existing.toolResults?.length ? { toolResults: existing.toolResults } : {}),
                },
              ]
            : [];

      const statusSnap = modelManager.getActiveStatus();
      const resetAssistantMsg: ChatMessage = {
        ...existing,
        content: '',
        status: 'streaming',
        errorMessage: undefined,
        feedback: null,
        createdAt: Date.now(),
        modelId: statusSnap.modelId ?? undefined,
        runtime: statusSnap.runtime ?? undefined,
        ...(priorVersions.length > 0
          ? { versions: priorVersions, activeVersionIndex: priorVersions.length }
          : {}),
      };
      await saveMessage(resetAssistantMsg);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMessageId ? resetAssistantMsg : m))
      );

      await runInferenceStream({
        conversation: targetConversation,
        assistantMsg: resetAssistantMsg,
        historyForPrompt,
        preserveVersionsFrom: priorVersions.length > 0 ? priorVersions : undefined,
      });
    },
    [activeConversationId, conversations, isGenerating, messages, runInferenceStream]
  );

  const handleSwitchVersion = useCallback(
    async (assistantMessageId: string, nextIndex: number) => {
      if (isGenerating) return;
      const target = messages.find((m) => m.id === assistantMessageId);
      if (!target || !target.versions || target.versions.length === 0) return;
      const clamped = Math.max(0, Math.min(target.versions.length - 1, nextIndex));
      const chosen = target.versions[clamped];
      const updated: ChatMessage = {
        ...target,
        content: chosen.content,
        modelId: chosen.modelId,
        runtime: chosen.runtime,
        metrics: chosen.metrics,
        toolResults: chosen.toolResults,
        estimatedTokens: estimateTokens(chosen.content),
        activeVersionIndex: clamped,
      };
      await saveMessage(updated);
      upsertSearchIndexMessage(updated);
      setMessages((prev) => prev.map((m) => (m.id === assistantMessageId ? updated : m)));
    },
    [isGenerating, messages, upsertSearchIndexMessage]
  );

  const handleContinueMessage = useCallback(
    async (assistantMessageId: string) => {
      if (isGenerating || !activeConversationId) return;
      const targetConversation = conversations.find((c) => c.id === activeConversationId);
      if (!targetConversation) return;

      const idx = messages.findIndex((m) => m.id === assistantMessageId);
      if (idx === -1) return;

      const existing = messages[idx];
      if (existing.role !== 'assistant' || !existing.content.trim()) return;

      const continuationPrompt: ChatMessage = {
        id: createId('msg_cont'),
        conversationId: activeConversationId,
        role: 'user',
        content:
          'Continue seamlessly from the exact end of your previous reply. Do not repeat any text or code you already wrote.',
        createdAt: Date.now(),
        status: 'complete',
      };

      const streamingMsg: ChatMessage = {
        ...existing,
        status: 'streaming',
        errorMessage: undefined,
      };
      await saveMessage(streamingMsg);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMessageId ? streamingMsg : m))
      );

      await runInferenceStream({
        conversation: targetConversation,
        assistantMsg: streamingMsg,
        historyForPrompt: [...messages.slice(0, idx + 1), continuationPrompt],
        baseContent: existing.content,
        previousOutputTokens: existing.metrics?.outputTokens ?? 0,
      });
    },
    [activeConversationId, conversations, isGenerating, messages, runInferenceStream]
  );

  const handleFeedback = useCallback(
    async (assistantMessageId: string, feedback: MessageFeedback) => {
      const target = messages.find((m) => m.id === assistantMessageId);
      if (!target) return;
      const updated = { ...target, feedback };
      await saveMessage(updated);
      setMessages((prev) => prev.map((m) => (m.id === assistantMessageId ? updated : m)));
    },
    [messages]
  );

  const handleCopyMessage = useCallback(
    async (content: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(content);
        showToast('Copied to clipboard');
        return true;
      } catch {
        showToast('Unable to copy text');
        return false;
      }
    },
    [showToast]
  );

  const handleRenameConversation = useCallback(
    async (id: string, title: string) => {
      const conv = conversations.find((c) => c.id === id);
      if (!conv) return;
      const updated = { ...conv, title, updatedAt: Date.now() };
      await saveConversation(updated);
      setConversations((prev) =>
        [updated, ...prev.filter((c) => c.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt)
      );
      showToast('Conversation renamed');
    },
    [conversations, showToast]
  );

  const requestDeleteConversation = useCallback(
    (id: string) => {
      const conv = conversations.find((c) => c.id === id);
      setConfirmState({
        open: true,
        title: 'Delete conversation?',
        message: `This will permanently remove "${conv?.title ?? 'this conversation'}" from local storage. Downloaded models will not be deleted.`,
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          if (activeConversationIdRef.current === id) {
            stopGeneration();
            setActiveConversationId(null);
            setMessages([]);
          }
          await deleteConversation(id);
          allMessagesRef.current = allMessagesRef.current.filter((m) => m.conversationId !== id);
          setSearchRevision((r) => r + 1);
          setConversations((prev) => prev.filter((c) => c.id !== id));
          await refreshStats();
          showToast('Conversation deleted');
        },
      });
    },
    [conversations, refreshStats, showToast, stopGeneration]
  );

  const handleClearCurrentConversation = useCallback(() => {
    if (!activeConversationId || messages.length === 0) {
      showToast('Conversation is already empty');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Clear conversation?',
      message: 'All messages in this conversation will be permanently removed. Downloaded models remain cached.',
      confirmLabel: 'Clear',
      danger: true,
      onConfirm: async () => {
        stopGeneration();
        await deleteMessagesForConversation(activeConversationId);
        const conv = conversations.find((c) => c.id === activeConversationId);
        if (conv) {
          const resetConv = { ...conv, preview: '', updatedAt: Date.now() };
          await saveConversation(resetConv);
          setConversations((prev) =>
            [resetConv, ...prev.filter((c) => c.id !== resetConv.id)].sort(
              (a, b) => b.updatedAt - a.updatedAt
            )
          );
        }
        setMessages([]);
        allMessagesRef.current = allMessagesRef.current.filter(
          (m) => m.conversationId !== activeConversationId
        );
        setSearchRevision((r) => r + 1);
        await refreshStats();
        showToast('Conversation cleared');
      },
    });
  }, [activeConversationId, conversations, messages.length, refreshStats, showToast, stopGeneration]);

  const handleExportCurrent = useCallback(
    (format: 'markdown' | 'json') => {
      const conv = conversations.find((c) => c.id === activeConversationId);
      if (!conv || messages.length === 0) {
        showToast('Nothing to export yet');
        return;
      }
      const slug = slugifyFilename(conv.title);
      if (format === 'markdown') {
        const lines = [
          `# ${conv.title}`,
          '',
          `Exported: ${formatFullDateTime(Date.now())}`,
          '',
          ...messages.map((m) => {
            const heading = m.role === 'user' ? '## You' : `## ${m.modelId ? `OAi (${m.modelId})` : 'OAi'}`;
            const attNote =
              m.attachments && m.attachments.length > 0
                ? `*Attached: ${m.attachments.map((a) => a.name).join(', ')}*\n\n`
                : '';
            return `${heading}\n\n${attNote}${m.content || (m.errorMessage ?? '')}\n`;
          }),
        ];
        downloadFile(`${slug}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
        showToast('Exported as Markdown');
      } else {
        const payload = JSON.stringify({ conversation: conv, messages }, null, 2);
        downloadFile(`${slug}.json`, payload, 'application/json;charset=utf-8');
        showToast('Exported as JSON');
      }
    },
    [activeConversationId, conversations, messages, showToast]
  );

  const handleExportAll = useCallback(async () => {
    const allConversations = await getAllConversations();
    const allMessages = await getAllMessages();
    if (allConversations.length === 0) {
      showToast('No conversations to export');
      return;
    }
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), conversations: allConversations, messages: allMessages },
      null,
      2
    );
    downloadFile('oai-export.json', payload, 'application/json;charset=utf-8');
    showToast('Exported all conversations');
  }, [showToast]);

  const handleExportSettings = useCallback(() => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), settings },
      null,
      2
    );
    downloadFile('oai-settings.json', payload, 'application/json;charset=utf-8');
    showToast('Settings exported');
  }, [settings, showToast]);

  const handleImportConversationsFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        const result = await importConversationsData(parsed);
        const [refreshed, allMsgs] = await Promise.all([
          getAllConversations(),
          getAllMessages(),
        ]);
        allMessagesRef.current = allMsgs.map((m) => ({
          id: m.id,
          conversationId: m.conversationId,
          content: m.content,
        }));
        setSearchRevision((r) => r + 1);
        setConversations(refreshed);
        if (refreshed.length > 0 && !activeConversationIdRef.current) {
          setActiveConversationId(refreshed[0].id);
          setMessages(await getMessagesForConversation(refreshed[0].id));
        }
        await refreshStats();
        showToast(`Imported ${result.conversationCount} chat(s) and ${result.messageCount} message(s)`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to import conversations file');
      }
    },
    [refreshStats, showToast]
  );

  const handleImportSettingsFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        const validated = validateSettingsImport(parsed);
        setSettings(validated);
        await saveSettings(validated);
        showToast('Settings imported');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to import settings file');
      }
    },
    [showToast]
  );

  const handleClearAll = useCallback(() => {
    setConfirmState({
      open: true,
      title: 'Clear all conversations?',
      message: 'This permanently deletes every locally saved conversation and message. Cached models are preserved.',
      confirmLabel: 'Clear All',
      danger: true,
      onConfirm: async () => {
        stopGeneration();
        await clearAllData();
        setConversations([]);
        setActiveConversationId(null);
        setMessages([]);
        allMessagesRef.current = [];
        setSearchRevision((r) => r + 1);
        await refreshStats();
        showToast('All conversations cleared');
      },
    });
  }, [refreshStats, showToast, stopGeneration]);

  const handleShowDetails = useCallback(() => {
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv) {
      showToast('Start a conversation to view details');
      return;
    }
    const characterCount = messages.reduce((sum, m) => sum + m.content.length, 0);
    setDetailsInfo({
      title: conv.title,
      createdAt: formatFullDateTime(conv.createdAt),
      updatedAt: formatFullDateTime(conv.updatedAt),
      messageCount: messages.length,
      characterCount,
      estimatedTokens: estimateConversationTokens(messages),
      modelId: conv.modelId,
      runtime: conv.runtime,
    });
  }, [activeConversationId, conversations, messages, showToast]);

  // Folder, pin, memory, Canvas, and in-chat Find handlers
  const handleNewFolder = useCallback(() => {
    setEditingFolder(null);
    setFolderModalOpen(true);
  }, []);

  const handleEditFolder = useCallback((folder: Folder) => {
    setEditingFolder(folder);
    setFolderModalOpen(true);
  }, []);

  const handleSaveFolder = useCallback(
    async (name: string, systemPrompt: string, existingId?: string) => {
      const now = Date.now();
      let nextFolders: Folder[];
      if (existingId) {
        nextFolders = folders.map((f) =>
          f.id === existingId
            ? {
                ...f,
                name,
                updatedAt: now,
                ...(systemPrompt ? { systemPrompt } : { systemPrompt: undefined }),
              }
            : f
        );
      } else {
        const newFolder: Folder = {
          id: createId('folder'),
          name,
          createdAt: now,
          updatedAt: now,
          ...(systemPrompt ? { systemPrompt } : {}),
        };
        nextFolders = [...folders, newFolder];
      }
      setFolders(nextFolders);
      await saveFolders(nextFolders);
      setFolderModalOpen(false);
      setEditingFolder(null);
      showToast(existingId ? 'Folder updated' : 'Folder created');
    },
    [folders, showToast]
  );

  const handleDeleteFolder = useCallback(
    async (folderId: string) => {
      const nextFolders = folders.filter((f) => f.id !== folderId);
      setFolders(nextFolders);
      await saveFolders(nextFolders);
      const affected = conversations.filter((c) => c.folderId === folderId);
      if (affected.length > 0) {
        const updatedConvs = conversations.map((c) =>
          c.folderId === folderId ? { ...c, folderId: undefined } : c
        );
        setConversations(updatedConvs);
        for (const c of affected) {
          await saveConversation({ ...c, folderId: undefined });
        }
      }
      setFolderModalOpen(false);
      setEditingFolder(null);
      showToast('Folder deleted (chats kept)');
    },
    [conversations, folders, showToast]
  );

  const handleTogglePin = useCallback(
    async (conversationId: string) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const nextPinned = !conv.pinned;
      const updated: Conversation = {
        ...conv,
        pinned: nextPinned ? true : undefined,
      };
      await saveConversation(updated);
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
      showToast(nextPinned ? 'Conversation pinned' : 'Conversation unpinned');
    },
    [conversations, showToast]
  );

  const handleMoveToFolder = useCallback(
    async (conversationId: string, folderId: string | null) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const updated: Conversation = {
        ...conv,
        folderId: folderId ?? undefined,
      };
      await saveConversation(updated);
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
      if (folderId) {
        const folderName = folders.find((f) => f.id === folderId)?.name ?? 'folder';
        showToast(`Moved to "${folderName}"`);
      } else {
        showToast('Removed from folder');
      }
    },
    [conversations, folders, showToast]
  );

  const handleSaveMemory = useCallback(
    (text: string) => {
      const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 400);
      if (!cleaned) return;
      setSettings((prev) => {
        if (prev.memories.some((m) => m.text.toLowerCase() === cleaned.toLowerCase())) {
          showToast('Already saved in memory');
          return prev;
        }
        const next: AppSettings = {
          ...prev,
          memories: [
            ...prev.memories,
            { id: createId('mem'), text: cleaned, createdAt: Date.now() },
          ].slice(-50),
        };
        void saveSettings(next);
        showToast('Saved to memory');
        return next;
      });
    },
    [showToast]
  );

  const handleOpenCanvas = useCallback(
    (title: string, language: string, code: string, mode: 'edit' | 'preview') => {
      setCanvasDoc({
        id: createId('canvas'),
        title: title || 'snippet.txt',
        language: language || 'text',
        content: code,
        mode,
      });
    },
    []
  );

  const handleToggleCanvas = useCallback(() => {
    setCanvasDoc((prev) => {
      if (prev) return null;
      const lastAssistant = [...messages]
        .reverse()
        .find((m) => m.role === 'assistant' && m.content.trim().length > 0);
      return {
        id: createId('canvas'),
        title: lastAssistant ? 'response.md' : 'notes.md',
        language: 'markdown',
        content: lastAssistant?.content ?? '',
        mode: 'edit',
      };
    });
  }, [messages]);

  const handleCanvasSendToChat = useCallback(
    (prompt: string) => {
      if (isNarrowViewport) setCanvasDoc(null);
      void handleSendMessage(prompt);
    },
    [handleSendMessage, isNarrowViewport]
  );

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => m.content.toLowerCase().includes(q)).map((m) => m.id);
  }, [findQuery, messages]);

  useEffect(() => {
    setFindMatchIndex(0);
    if (findOpen && findMatches.length > 0) {
      flashHighlightMessage(findMatches[0]);
    }
  }, [findOpen, findQuery, findMatches.length, flashHighlightMessage]);

  const handleToggleFind = useCallback(() => {
    setFindOpen((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => findInputRef.current?.focus(), 40);
      }
      return next;
    });
  }, []);

  const handleFindStep = useCallback(
    (delta: number) => {
      if (findMatches.length === 0) return;
      const nextIdx = (findMatchIndex + delta + findMatches.length) % findMatches.length;
      setFindMatchIndex(nextIdx);
      flashHighlightMessage(findMatches[nextIdx]);
    },
    [findMatchIndex, findMatches, flashHighlightMessage]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
        if (findOpen) setFindOpen(false);
        if (folderModalOpen) setFolderModalOpen(false);
        if (modelLibraryOpen) setModelLibraryOpen(false);
        if (settingsOpen) setSettingsOpen(false);
        if (confirmState.open) setConfirmState(CLOSED_CONFIRM);
        if (detailsInfo) setDetailsInfo(null);
      }

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarCollapsed(false);
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        window.setTimeout(() => findInputRef.current?.focus(), 40);
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsTab('appearance');
        setSettingsOpen(true);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleNewChat();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    closeMenu,
    confirmState.open,
    detailsInfo,
    findOpen,
    folderModalOpen,
    handleNewChat,
    modelLibraryOpen,
    settingsOpen,
  ]);

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;
  const headerTitle = activeConversation?.title ?? 'New Chat';
  const activeModel = activeModelStatus.modelId
    ? models.find((m) => m.id === activeModelStatus.modelId) ?? null
    : null;
  const cachedReadyEntry = useMemo(() => {
    if (activeModelStatus.state === 'loaded') return null;
    if (settings.selectedModelId && settings.selectedRuntime) {
      const rec = modelManager.getRecord(settings.selectedModelId, settings.selectedRuntime);
      if (rec && (rec.state === 'cached' || rec.state === 'downloaded')) {
        const model = models.find((m) => m.id === settings.selectedModelId);
        if (model) {
          return { model, runtime: settings.selectedRuntime };
        }
      }
    }
    const allCached = modelManager.getCachedModels();
    if (allCached.length > 0) {
      return { model: allCached[0].model, runtime: allCached[0].runtime };
    }
    return null;
  }, [activeModelStatus.state, models, settings.selectedModelId, settings.selectedRuntime]);
  const activeRuntimeCapabilities = useMemo(() => {
    if (!activeModelStatus.runtime) return null;
    return modelManager.getRuntimeCapabilities(activeModelStatus.runtime);
  }, [activeModelStatus.runtime]);

  const contextInfoText = useMemo(() => {
    if (messages.length === 0) return null;
    const est = estimateConversationTokens(messages);
    return `~${est.toLocaleString()} / ${settings.generation.contextLength.toLocaleString()} ctx tok`;
    // Intentionally recompute only when generation finishes or message list length changes
    // so streaming frames don't re-tokenize the entire conversation history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, isGenerating, settings.generation.contextLength]);

  const handleToggleSidebar = useCallback(() => setSidebarCollapsed((prev) => !prev), []);
  const handleCollapseSidebar = useCallback(() => setSidebarCollapsed(true), []);
  const handleOpenSettingsAppearance = useCallback(() => {
    setSettingsTab('appearance');
    setSettingsOpen(true);
    void refreshStats();
  }, [refreshStats]);
  const handleOpenModelLibrary = useCallback(() => {
    void modelManager.refreshCapabilities();
    setModelLibraryOpen(true);
  }, []);
  const handleOpenModelLibraryQuick = useCallback(() => {
    setModelLibraryOpen(true);
  }, []);
  const handleLoadCachedModel = useCallback(
    (modelId: string, runtime: RuntimeId) => {
      void handleLoadModel(modelId, runtime);
    },
    [handleLoadModel]
  );
  const handleUnloadModelCb = useCallback(() => {
    void handleUnloadModel();
  }, [handleUnloadModel]);
  const handleExportMarkdownCb = useCallback(() => handleExportCurrent('markdown'), [handleExportCurrent]);
  const handleExportJsonCb = useCallback(() => handleExportCurrent('json'), [handleExportCurrent]);
  const handleTriggerImportConvs = useCallback(() => importConvsInputRef.current?.click(), []);
  const handleSelectPromptCb = useCallback((prompt: string) => void handleSendMessage(prompt), [handleSendMessage]);
  const handleSendFromComposer = useCallback((text: string) => void handleSendMessage(text), [handleSendMessage]);
  const handleEditUserMessageCb = useCallback((id: string, text: string) => void handleEditUserMessage(id, text), [handleEditUserMessage]);
  const handleContinueCb = useCallback((id: string) => void handleContinueMessage(id), [handleContinueMessage]);
  const handleRegenerateCb = useCallback((id: string) => void handleRegenerateOrRetry(id), [handleRegenerateOrRetry]);
  const handleFeedbackCb = useCallback((id: string, fb: MessageFeedback) => void handleFeedback(id, fb), [handleFeedback]);
  const handleInsertPromptCb = useCallback((text: string) => setComposerValue(text), []);
  const handleToggleTimestampsCb = useCallback(() => {
    handleUpdateSetting('showTimestamps', !settings.showTimestamps);
    showToast(settings.showTimestamps ? 'Timestamps hidden' : 'Timestamps shown');
  }, [handleUpdateSetting, settings.showTimestamps, showToast]);
  const handleAddFilesCb = useCallback(
    (files: FileList | File[]) => {
      void handleAddFiles(files);
    },
    [handleAddFiles]
  );

  const sidebarModelLabel =
    activeModelStatus.state === 'loaded' && activeModel
      ? `${activeModel.name} · ${activeModelStatus.backend?.toUpperCase() ?? ''}`
      : activeModelStatus.state === 'downloading' || activeModelStatus.state === 'loading'
        ? `Loading ${Math.round(activeModelStatus.progress * 100)}%`
        : cachedReadyEntry
          ? `${cachedReadyEntry.model.name} (Cached)`
          : 'No model connected';

  return (
    <div id="appShell" className={`app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <input
        ref={importConvsInputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportConversationsFile(file);
          e.target.value = '';
        }}
      />
      <input
        ref={importSettingsInputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportSettingsFile(file);
          e.target.value = '';
        }}
      />

      <div
        id="sidebarBackdrop"
        className={`sidebar-backdrop${isNarrowViewport && !sidebarCollapsed ? ' visible' : ''}`}
        aria-hidden="true"
        onClick={() => setSidebarCollapsed(true)}
      />

      <Sidebar
        conversations={conversations}
        folders={folders}
        activeConversationId={activeConversationId}
        searchQuery={searchQuery}
        searchMatchingIds={searchResults.matchingIds}
        searchMatchesByConv={searchResults.matchesByConv}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        storageBytes={stats.bytesUsed}
        activeModelLabel={sidebarModelLabel}
        activeModelLoaded={activeModelStatus.state === 'loaded'}
        isOnline={isOnline}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onNewFolder={handleNewFolder}
        onEditFolder={handleEditFolder}
        onMoveToFolder={handleMoveToFolder}
        onTogglePin={handleTogglePin}
        onCollapse={handleCollapseSidebar}
        onOpenSettings={handleOpenSettingsAppearance}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={requestDeleteConversation}
        onOpenMenu={openMenu}
      />

      <main className="main-area">
        <Header
          title={headerTitle}
          activeModelName={activeModel?.name ?? null}
          activeStatus={activeModelStatus}
          cachedModelName={cachedReadyEntry?.model.name ?? null}
          cachedModelId={cachedReadyEntry?.model.id ?? null}
          cachedRuntime={cachedReadyEntry?.runtime ?? null}
          onLoadCachedModel={handleLoadCachedModel}
          onToggleSidebar={handleToggleSidebar}
          onNewChat={handleNewChat}
          onOpenModelLibrary={handleOpenModelLibrary}
          onUnloadModel={handleUnloadModelCb}
          onOpenMenu={openMenu}
          onExportMarkdown={handleExportMarkdownCb}
          onExportJson={handleExportJsonCb}
          onImportConversations={handleTriggerImportConvs}
          onShowDetails={handleShowDetails}
          onClearConversation={handleClearCurrentConversation}
          onToggleFind={handleToggleFind}
          onToggleCanvas={handleToggleCanvas}
          canvasOpen={Boolean(canvasDoc)}
        />

        {findOpen && (
          <div className="find-bar" role="search" aria-label="Find in current conversation">
            <SearchIcon />
            <input
              ref={findInputRef}
              type="text"
              className="find-bar-input"
              placeholder="Find in this chat..."
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFindStep(e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  setFindOpen(false);
                }
              }}
            />
            <span className="find-bar-count">
              {findQuery.trim()
                ? findMatches.length > 0
                  ? `${findMatchIndex + 1} / ${findMatches.length}`
                  : '0 matches'
                : ''}
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous match"
              disabled={findMatches.length === 0}
              onClick={() => handleFindStep(-1)}
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next match"
              disabled={findMatches.length === 0}
              onClick={() => handleFindStep(1)}
            >
              <ChevronRightIcon />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close find bar"
              onClick={() => setFindOpen(false)}
            >
              <CloseIcon />
            </button>
          </div>
        )}

        <div
          ref={scrollContainerRef}
          id="chatScrollContainer"
          className="chat-scroll-container"
          onScroll={handleChatScroll}
        >
          {messages.length === 0 ? (
            <EmptyState onSelectPrompt={handleSelectPromptCb} />
          ) : (
            <MessageList
              messages={messages}
              showTimestamps={settings.showTimestamps}
              markdownRendering={settings.markdownRendering}
              syntaxHighlighting={settings.syntaxHighlighting}
              maxNewTokens={settings.generation.maxNewTokens}
              isGenerating={isGenerating}
              highlightedMessageId={highlightedMessageId}
              onCopyMessage={handleCopyMessage}
              onEditUserMessage={handleEditUserMessageCb}
              onContinue={handleContinueCb}
              onRegenerate={handleRegenerateCb}
              onRetry={handleRegenerateCb}
              onFeedback={handleFeedbackCb}
              onSwitchVersion={handleSwitchVersion}
              onOpenCanvas={handleOpenCanvas}
              onSaveMemory={handleSaveMemory}
              onToast={showToast}
            />
          )}
        </div>

        {showScrollToBottom && messages.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: -40, marginBottom: 8, position: 'relative', zIndex: 10, pointerEvents: 'none' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ pointerEvents: 'auto', minHeight: 32, padding: '0 14px', boxShadow: '0 4px 14px rgba(0,0,0,0.35)' }}
              onClick={scrollToBottom}
            >
              ↓ Scroll to bottom
            </button>
          </div>
        )}

        <Composer
          value={composerValue}
          onChange={setComposerValue}
          attachments={pendingAttachments}
          onAddFiles={handleAddFilesCb}
          onRemoveAttachment={handleRemoveAttachment}
          enterToSend={settings.enterToSend}
          isGenerating={isGenerating}
          activeStatus={activeModelStatus}
          activeModelName={activeModel?.name ?? null}
          activeModelSupportsVision={Boolean(activeModel?.supportedFeatures.vision)}
          isOnline={isOnline}
          contextInfoText={contextInfoText}
          onSend={handleSendFromComposer}
          onStop={stopGeneration}
          onOpenModelLibrary={handleOpenModelLibraryQuick}
          onImportConversations={handleTriggerImportConvs}
          onInsertPrompt={handleInsertPromptCb}
          onToggleTimestamps={handleToggleTimestampsCb}
          onOpenMenu={openMenu}
        />
      </main>

      <CanvasPanel
        doc={canvasDoc}
        onChange={setCanvasDoc}
        onClose={() => setCanvasDoc(null)}
        onSendToChat={handleCanvasSendToChat}
        onToast={showToast}
      />

      <DropdownMenu state={dropdown} onClose={closeMenu} />

      <FolderModal
        open={folderModalOpen}
        editingFolder={editingFolder}
        onClose={() => {
          setFolderModalOpen(false);
          setEditingFolder(null);
        }}
        onSave={handleSaveFolder}
        onDelete={handleDeleteFolder}
      />

      <ModelLibraryModal
        open={modelLibraryOpen}
        onClose={() => setModelLibraryOpen(false)}
        models={models}
        activeStatus={activeModelStatus}
        capabilities={capabilities}
        isOnline={isOnline}
        onLoadModel={handleLoadModel}
        onUnloadModel={handleUnloadModel}
        onCancelLoad={() => modelManager.cancelLoadOrDownload()}
        onDeleteCache={async (modelId, runtime) => {
          handleDeleteModelCache(modelId, runtime);
        }}
        onRegisterCustomModel={async (cfg) => {
          await modelManager.registerModel(cfg);
          await refreshStats();
        }}
        onRemoveCustomModel={async (id) => {
          await modelManager.unregisterCustomModel(id);
          await refreshStats();
          showToast('Custom model removed');
        }}
        onToast={showToast}
      />

      <SettingsModal
        open={settingsOpen}
        activeTab={settingsTab}
        onTabChange={(tab) => {
          setSettingsTab(tab);
          if (tab === 'storage') void refreshStats();
          if (tab === 'about') void modelManager.refreshCapabilities();
        }}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSetting={handleUpdateSetting}
        onUpdateGeneration={handleUpdateGeneration}
        activeRuntimeCapabilities={activeRuntimeCapabilities}
        capabilities={capabilities}
        onRefreshCapabilities={async () => {
          await modelManager.refreshCapabilities();
          showToast('Hardware capabilities refreshed');
        }}
        stats={stats}
        onExportAll={() => void handleExportAll()}
        onImportConversations={() => importConvsInputRef.current?.click()}
        onExportSettings={handleExportSettings}
        onImportSettings={() => importSettingsInputRef.current?.click()}
        onRequestPersistentStorage={async () => {
          const granted = await requestPersistentStorage();
          await refreshStats();
          showToast(
            granted
              ? 'Persistent storage enabled to protect cached models'
              : 'Browser declined persistent storage (export important chats regularly)'
          );
        }}
        onClearAll={handleClearAll}
      />

      <ConfirmModal
        state={confirmState}
        onCancel={() => setConfirmState(CLOSED_CONFIRM)}
        onConfirm={async () => {
          const fn = confirmState.onConfirm;
          setConfirmState(CLOSED_CONFIRM);
          if (fn) await fn();
        }}
      />

      <DetailsModal info={detailsInfo} onClose={() => setDetailsInfo(null)} />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
