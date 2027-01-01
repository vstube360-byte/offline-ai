import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveModelStatus,
  AppSettings,
  ChatAttachment,
  ChatMessage,
  ConfirmDialogState,
  Conversation,
  ConversationDetailsInfo,
  DropdownMenuItem,
  GenerationParams,
  HardwareCapabilities,
  MessageFeedback,
  ModelConfig,
  RuntimeId,
  SettingsTab,
  StorageStats,
  ToastItem,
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
  loadSettings,
  requestPersistentStorage,
  saveConversation,
  saveMessage,
  saveSettings,
  slugifyFilename,
  validateGenerationParams,
  validateSettingsImport,
} from './lib/storage.ts';
import { buildContextWindow, estimateConversationTokens, estimateTokens } from './lib/ai/contextManager.ts';
import { formatErrorForUser, normalizeAIError } from './lib/ai/errorHandler.ts';
import { modelManager } from './lib/ai/modelManager.ts';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  readFileAttachment,
} from './lib/fileAttachments.ts';
import { deriveConversationTitle } from './lib/title.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { Sidebar } from './components/Sidebar.tsx';
import { Header } from './components/Header.tsx';
import { EmptyState } from './components/EmptyState.tsx';
import { MessageList } from './components/MessageList.tsx';
import { Composer } from './components/Composer.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { ModelLibraryModal } from './components/ModelLibraryModal.tsx';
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
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composerValue, setComposerValue] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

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
  const activeConversationIdRef = useRef<string | null>(null);
  const importConvsInputRef = useRef<HTMLInputElement | null>(null);
  const importSettingsInputRef = useRef<HTMLInputElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const streamRafRef = useRef<number | null>(null);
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
      const loadedSettings = await loadSettings();
      const loadedConversations = await getAllConversations();
      if (cancelled) return;

      setSettings(loadedSettings);
      setConversations(loadedConversations);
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
    };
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
    async (id: string) => {
      if (id === activeConversationId) {
        if (isNarrowViewport) setSidebarCollapsed(true);
        return;
      }
      stopGeneration();
      setActiveConversationId(id);
      const loaded = await getMessagesForConversation(id);
      setMessages(loaded);
      if (isNarrowViewport) setSidebarCollapsed(true);
    },
    [activeConversationId, isNarrowViewport, stopGeneration]
  );

  const runInferenceStream = useCallback(
    async ({
      conversation,
      assistantMsg,
      historyForPrompt,
      baseContent = '',
      previousOutputTokens = 0,
    }: {
      conversation: Conversation;
      assistantMsg: ChatMessage;
      historyForPrompt: ChatMessage[];
      baseContent?: string;
      previousOutputTokens?: number;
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

      const context = buildContextWindow({
        history: historyForPrompt,
        systemPrompt: settings.generation.systemPrompt,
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
      const cancelStreamFrame = () => {
        if (streamRafRef.current !== null) {
          window.cancelAnimationFrame(streamRafRef.current);
          streamRafRef.current = null;
        }
        pendingFrameContent = null;
      };

      try {
        const result = await modelManager.generate(context.messages, effectiveParams, {
          signal: controller.signal,
          onToken: (partial) => {
            partialContent = partial;
            pendingFrameContent = baseContent + partial;
            if (streamRafRef.current !== null) return;
            streamRafRef.current = window.requestAnimationFrame(() => {
              streamRafRef.current = null;
              const merged = pendingFrameContent;
              pendingFrameContent = null;
              if (merged === null) return;
              if (activeConversationIdRef.current === conversation.id) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantMsg.id
                      ? { ...m, content: merged, status: 'streaming' }
                      : m
                  )
                );
              }
            });
          },
        });
        cancelStreamFrame();

        const finalText = baseContent + result.text;
        const turnTokens = result.metrics.outputTokens ?? 0;
        const totalOutputTokens = previousOutputTokens + turnTokens;
        const mergedMetrics = {
          ...result.metrics,
          outputTokens: totalOutputTokens > 0 ? totalOutputTokens : undefined,
        };

        const finalMsg: ChatMessage = {
          ...assistantMsg,
          content: finalText,
          status: result.stopped ? 'stopped' : 'complete',
          modelId: statusSnap.modelId ?? undefined,
          runtime: statusSnap.runtime ?? undefined,
          metrics: mergedMetrics,
          estimatedTokens: estimateTokens(finalText),
        };
        await saveMessage(finalMsg);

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
          const stoppedMsg: ChatMessage = {
            ...assistantMsg,
            content: mergedPartial,
            status: 'stopped',
            modelId: statusSnap.modelId ?? undefined,
            runtime: statusSnap.runtime ?? undefined,
            estimatedTokens: estimateTokens(mergedPartial),
          };
          await saveMessage(stoppedMsg);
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
    [refreshStats, settings.generation, showToast, stopGeneration]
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
        await deleteMessagesFromTimestamp(activeConversationId, subsequent[0].createdAt);
      }
      await saveMessage(updatedUserMsg);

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
    [activeConversationId, conversations, isGenerating, messages, runInferenceStream]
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

      const statusSnap = modelManager.getActiveStatus();
      const resetAssistantMsg: ChatMessage = {
        ...messages[idx],
        content: '',
        status: 'streaming',
        errorMessage: undefined,
        feedback: null,
        createdAt: Date.now(),
        modelId: statusSnap.modelId ?? undefined,
        runtime: statusSnap.runtime ?? undefined,
      };
      await saveMessage(resetAssistantMsg);
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMessageId ? resetAssistantMsg : m))
      );

      await runInferenceStream({
        conversation: targetConversation,
        assistantMsg: resetAssistantMsg,
        historyForPrompt,
      });
    },
    [activeConversationId, conversations, isGenerating, messages, runInferenceStream]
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
        const refreshed = await getAllConversations();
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

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenu();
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
  }, [closeMenu, confirmState.open, detailsInfo, handleNewChat, modelLibraryOpen, settingsOpen]);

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
        activeConversationId={activeConversationId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        storageBytes={stats.bytesUsed}
        activeModelLabel={sidebarModelLabel}
        activeModelLoaded={activeModelStatus.state === 'loaded'}
        isOnline={isOnline}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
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
        />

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
              onCopyMessage={handleCopyMessage}
              onEditUserMessage={handleEditUserMessageCb}
              onContinue={handleContinueCb}
              onRegenerate={handleRegenerateCb}
              onRetry={handleRegenerateCb}
              onFeedback={handleFeedbackCb}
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

      <DropdownMenu state={dropdown} onClose={closeMenu} />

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
