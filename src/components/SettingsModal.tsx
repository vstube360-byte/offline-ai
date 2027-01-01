import { useState } from 'react';
import type {
  AccentColor,
  AppSettings,
  FontSizeScale,
  GenerationParams,
  HardwareCapabilities,
  MessageDensity,
  RuntimeCapabilities,
  SettingsTab,
  StorageStats,
  ThemeMode,
} from '../types.ts';
import { formatBytes } from '../lib/storage.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import {
  BookmarkIcon,
  ChatBubbleIcon,
  CloseIcon,
  CpuIcon,
  DatabaseIcon,
  InfoCircleIcon,
  SunIcon,
} from './Icons.tsx';

interface SettingsModalProps {
  open: boolean;
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onUpdateGeneration: (patch: Partial<GenerationParams>) => void;
  activeRuntimeCapabilities: RuntimeCapabilities | null;
  capabilities: HardwareCapabilities | null;
  onRefreshCapabilities: () => Promise<void>;
  stats: StorageStats;
  onExportAll: () => void;
  onImportConversations: () => void;
  onExportSettings: () => void;
  onImportSettings: () => void;
  onRequestPersistentStorage: () => Promise<void>;
  onClearAll: () => void;
}

const ACCENT_OPTIONS: { value: AccentColor; label: string }[] = [
  { value: 'indigo', label: 'Indigo' },
  { value: 'emerald', label: 'Emerald' },
  { value: 'amber', label: 'Amber' },
  { value: 'rose', label: 'Rose' },
  { value: 'mono', label: 'Monochrome' },
];

export function SettingsModal({
  open,
  activeTab,
  onTabChange,
  onClose,
  settings,
  onUpdateSetting,
  onUpdateGeneration,
  activeRuntimeCapabilities,
  capabilities,
  onRefreshCapabilities,
  stats,
  onExportAll,
  onImportConversations,
  onExportSettings,
  onImportSettings,
  onRequestPersistentStorage,
  onClearAll,
}: SettingsModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSInstallTip, setShowIOSInstallTip] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState('');

  if (!open) return null;

  const gen = settings.generation;
  const paramSupport = activeRuntimeCapabilities?.supportedParams;

  return (
    <div
      id="settingsModal"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settingsModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-dialog">
        <div className="settings-header">
          <h2 id="settingsModalTitle" className="settings-title">
            Settings
          </h2>
          <button
            id="settingsCloseBtn"
            type="button"
            className="icon-btn"
            aria-label="Close settings"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="settings-body">
          <nav className="settings-nav" aria-label="Settings sections">
            <button
              type="button"
              className={`settings-nav-btn${activeTab === 'appearance' ? ' active' : ''}`}
              onClick={() => onTabChange('appearance')}
            >
              <SunIcon />
              <span>Appearance</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn${activeTab === 'chat' ? ' active' : ''}`}
              onClick={() => onTabChange('chat')}
            >
              <ChatBubbleIcon />
              <span>Chat</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn${activeTab === 'generation' ? ' active' : ''}`}
              onClick={() => onTabChange('generation')}
            >
              <CpuIcon />
              <span>Generation</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn${activeTab === 'memory' ? ' active' : ''}`}
              onClick={() => onTabChange('memory')}
            >
              <BookmarkIcon />
              <span>Memory</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn${activeTab === 'storage' ? ' active' : ''}`}
              onClick={() => onTabChange('storage')}
            >
              <DatabaseIcon />
              <span>Storage</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn${activeTab === 'about' ? ' active' : ''}`}
              onClick={() => onTabChange('about')}
            >
              <InfoCircleIcon />
              <span>About</span>
            </button>
          </nav>

          <div id="settingsContent" className="settings-content">
            {activeTab === 'appearance' && (
              <div className="settings-section">
                <h3 className="settings-section-title">Appearance</h3>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Theme</span>
                    <span className="setting-desc">Switch between dark and light surfaces.</span>
                  </div>
                  <div className="segmented-control" role="group" aria-label="Theme">
                    {(['dark', 'light'] as ThemeMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className={`segmented-btn${settings.theme === mode ? ' active' : ''}`}
                        onClick={() => onUpdateSetting('theme', mode)}
                      >
                        {mode === 'dark' ? 'Dark' : 'Light'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Accent color</span>
                    <span className="setting-desc">Applied to send actions, active chats, and highlights.</span>
                  </div>
                  <div className="accent-swatches" role="group" aria-label="Accent color">
                    {ACCENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`accent-swatch${settings.accent === opt.value ? ' active' : ''}`}
                        data-color={opt.value}
                        aria-label={opt.label}
                        title={opt.label}
                        onClick={() => onUpdateSetting('accent', opt.value)}
                      />
                    ))}
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Font size</span>
                    <span className="setting-desc">Adjust reading scale across conversations.</span>
                  </div>
                  <div className="segmented-control" role="group" aria-label="Font size">
                    {(['small', 'medium', 'large'] as FontSizeScale[]).map((size) => (
                      <button
                        key={size}
                        type="button"
                        className={`segmented-btn${settings.fontSize === size ? ' active' : ''}`}
                        onClick={() => onUpdateSetting('fontSize', size)}
                      >
                        {size.charAt(0).toUpperCase() + size.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Message density</span>
                    <span className="setting-desc">Control spacing between bubbles and replies.</span>
                  </div>
                  <div className="segmented-control" role="group" aria-label="Message density">
                    {(['compact', 'comfortable', 'spacious'] as MessageDensity[]).map((density) => (
                      <button
                        key={density}
                        type="button"
                        className={`segmented-btn${settings.density === density ? ' active' : ''}`}
                        onClick={() => onUpdateSetting('density', density)}
                      >
                        {density.charAt(0).toUpperCase() + density.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'chat' && (
              <div className="settings-section">
                <h3 className="settings-section-title">Chat</h3>

                <ToggleRow
                  label="Enter to send"
                  desc="Press Enter to send messages, or Shift + Enter for a new line."
                  checked={settings.enterToSend}
                  onToggle={() => onUpdateSetting('enterToSend', !settings.enterToSend)}
                />
                <ToggleRow
                  label="Show timestamps"
                  desc="Display message times alongside user and assistant replies."
                  checked={settings.showTimestamps}
                  onToggle={() => onUpdateSetting('showTimestamps', !settings.showTimestamps)}
                />
                <ToggleRow
                  label="Markdown rendering"
                  desc="Format headings, tables, lists, and blockquotes in replies."
                  checked={settings.markdownRendering}
                  onToggle={() =>
                    onUpdateSetting('markdownRendering', !settings.markdownRendering)
                  }
                />
                <ToggleRow
                  label="Syntax highlighting"
                  desc="Colorize keywords, strings, comments, and functions in code blocks."
                  checked={settings.syntaxHighlighting}
                  onToggle={() =>
                    onUpdateSetting('syntaxHighlighting', !settings.syntaxHighlighting)
                  }
                />
                <ToggleRow
                  label="Auto-scroll"
                  desc="Keep the latest streamed tokens in view while generating."
                  checked={settings.autoScroll}
                  onToggle={() => onUpdateSetting('autoScroll', !settings.autoScroll)}
                />
              </div>
            )}

            {activeTab === 'generation' && (
              <div className="settings-section">
                <h3 className="settings-section-title">Generation Parameters</h3>

                <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <div className="setting-info">
                    <span className="setting-label">System prompt</span>
                    <span className="setting-desc">
                      Prepended to the conversation context using the active model&apos;s chat template.
                    </span>
                  </div>
                  <textarea
                    className="search-input"
                    style={{ height: 74, padding: '8px 10px', resize: 'vertical' }}
                    value={gen.systemPrompt}
                    onChange={(e) => onUpdateGeneration({ systemPrompt: e.target.value })}
                    aria-label="System prompt"
                  />
                </div>

                <NumberSliderRow
                  label="Temperature"
                  desc="Controls randomness (0 = deterministic, 2 = highly varied)."
                  value={gen.temperature}
                  min={0}
                  max={2}
                  step={0.05}
                  disabled={paramSupport ? !paramSupport.temperature : false}
                  onChange={(temperature) => onUpdateGeneration({ temperature })}
                />

                <NumberSliderRow
                  label="Top-p"
                  desc="Nucleus sampling probability mass (0.05 – 1.0)."
                  value={gen.topP}
                  min={0.05}
                  max={1}
                  step={0.05}
                  disabled={paramSupport ? !paramSupport.topP : false}
                  onChange={(topP) => onUpdateGeneration({ topP })}
                />

                <NumberSliderRow
                  label="Top-k"
                  desc={
                    activeRuntimeCapabilities?.runtime === 'webllm'
                      ? 'Not exposed by WebLLM chat completions API (applied in Transformers.js).'
                      : 'Restricts sampling to the top K candidate tokens.'
                  }
                  value={gen.topK}
                  min={1}
                  max={200}
                  step={1}
                  disabled={paramSupport ? !paramSupport.topK : false}
                  onChange={(topK) => onUpdateGeneration({ topK })}
                />

                <NumberSliderRow
                  label="Max new tokens"
                  desc="Maximum tokens per reply (1024+ recommended for full HTML/code answers; bounded by Context length)."
                  value={gen.maxNewTokens}
                  min={16}
                  max={4096}
                  step={16}
                  disabled={paramSupport ? !paramSupport.maxNewTokens : false}
                  onChange={(maxNewTokens) => onUpdateGeneration({ maxNewTokens })}
                />

                <NumberSliderRow
                  label="Repetition penalty"
                  desc={
                    activeRuntimeCapabilities?.runtime === 'webllm'
                      ? 'Approximated via frequency_penalty in WebLLM.'
                      : 'Discourages repeating tokens (1.0 = neutral).'
                  }
                  value={gen.repetitionPenalty}
                  min={0.8}
                  max={2}
                  step={0.05}
                  disabled={paramSupport ? !paramSupport.repetitionPenalty : false}
                  onChange={(repetitionPenalty) => onUpdateGeneration({ repetitionPenalty })}
                />

                <NumberSliderRow
                  label="Context length"
                  desc="Sliding window budget (tokens) kept before oldest messages are trimmed."
                  value={gen.contextLength}
                  min={256}
                  max={4096}
                  step={128}
                  disabled={paramSupport ? !paramSupport.contextLength : false}
                  onChange={(contextLength) => onUpdateGeneration({ contextLength })}
                />
              </div>
            )}

            {activeTab === 'memory' && (
              <div className="settings-section">
                <h3 className="settings-section-title">Persistent Memory</h3>

                <ToggleRow
                  label="Use saved memory"
                  desc="Automatically include these facts in OAi's system prompt across new chats."
                  checked={settings.memoryEnabled}
                  onToggle={() => onUpdateSetting('memoryEnabled', !settings.memoryEnabled)}
                />

                <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <span className="setting-label">Add a memory</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="search-input"
                      style={{ flex: 1, padding: '0 10px' }}
                      placeholder="e.g. I prefer TypeScript and concise answers."
                      value={newMemoryText}
                      maxLength={500}
                      onChange={(e) => setNewMemoryText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newMemoryText.trim()) {
                          e.preventDefault();
                          const next = [
                            {
                              id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                              text: newMemoryText.trim(),
                              createdAt: Date.now(),
                            },
                            ...settings.memories,
                          ];
                          onUpdateSetting('memories', next);
                          setNewMemoryText('');
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!newMemoryText.trim()}
                      onClick={() => {
                        const next = [
                          {
                            id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                            text: newMemoryText.trim(),
                            createdAt: Date.now(),
                          },
                          ...settings.memories,
                        ];
                        onUpdateSetting('memories', next);
                        setNewMemoryText('');
                      }}
                    >
                      Save
                    </button>
                  </div>
                </div>

                {settings.memories.length === 0 ? (
                  <div className="sidebar-empty-state" style={{ padding: '18px 12px' }}>
                    No saved memories yet. Everything stays stored locally in this browser.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {settings.memories.map((mem) => (
                      <div key={mem.id} className="setting-row" style={{ gap: 10 }}>
                        <span className="setting-desc" style={{ color: 'var(--text-primary)', flex: 1 }}>
                          {mem.text}
                        </span>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() =>
                            onUpdateSetting(
                              'memories',
                              settings.memories.filter((m) => m.id !== mem.id)
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => onUpdateSetting('memories', [])}
                      >
                        Clear All Memory
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'storage' && (
              <div className="settings-section">
                <h3 className="settings-section-title">Storage</h3>

                <div className="storage-stats-grid">
                  <div className="storage-stat-card">
                    <div className="storage-stat-value">{stats.conversationCount}</div>
                    <div className="storage-stat-label">Conversations</div>
                  </div>
                  <div className="storage-stat-card">
                    <div className="storage-stat-value">{stats.messageCount}</div>
                    <div className="storage-stat-label">Messages</div>
                  </div>
                  <div className="storage-stat-card">
                    <div className="storage-stat-value">{formatBytes(stats.bytesUsed)}</div>
                    <div className="storage-stat-label">Chat DB used</div>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Storage engine &amp; persistence</span>
                    <span className="setting-desc">
                      {stats.usingFallback
                        ? 'Temporary in-memory storage (IndexedDB unavailable).'
                        : 'IndexedDB v2 + Cache API on this device. Cached models: ' + (stats.cachedModelCount ?? 0) + '.'}
                      {stats.quotaBytes ? ` Quota: ${formatBytes(stats.quotaBytes)}` : ''}
                      {stats.usageBytes ? ` · Total site usage: ${formatBytes(stats.usageBytes)}` : ''}
                      {stats.persisted === true
                        ? ' · Protected (persistent storage granted).'
                        : ' · Best-effort (Safari may evict cached website data under storage pressure).'}
                    </span>
                  </div>
                  {stats.persisted !== true && !stats.usingFallback && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void onRequestPersistentStorage()}
                    >
                      Protect Storage
                    </button>
                  )}
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Conversations backup</span>
                    <span className="setting-desc">Export or import chat threads (model weights excluded).</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn-secondary" onClick={onImportConversations}>
                      Import JSON
                    </button>
                    <button type="button" className="btn-secondary" onClick={onExportAll}>
                      Export JSON
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Settings backup</span>
                    <span className="setting-desc">Export or restore theme and generation preferences.</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn-secondary" onClick={onImportSettings}>
                      Import
                    </button>
                    <button type="button" className="btn-secondary" onClick={onExportSettings}>
                      Export
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">Clear all conversations</span>
                    <span className="setting-desc">Removes all chat history without deleting cached models.</span>
                  </div>
                  <button type="button" className="btn-danger" onClick={onClearAll}>
                    Clear All
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'about' && (
              <div className="settings-section">
                <h3 className="settings-section-title">About &amp; Device Diagnostics</h3>

                <div className="setting-row">
                  <div className="setting-info">
                    <span className="setting-label">OAi v0.2.0</span>
                    <span className="setting-desc">
                      Offline-first, multi-model AI workspace running directly in the browser via WebLLM, Transformers.js, and ONNX Runtime Web. No external AI API calls.
                    </span>
                  </div>
                </div>

                {!isInstalled && (isInstallable || isIOS) && (
                  <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="setting-info">
                        <span className="setting-label">Install offline app</span>
                        <span className="setting-desc">
                          {isIOS
                            ? 'Add OAi to your iPad Home Screen for fullscreen offline access.'
                            : 'Install OAi as a standalone offline app.'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          if (isInstallable) {
                            void install();
                          } else {
                            setShowIOSInstallTip((prev) => !prev);
                          }
                        }}
                      >
                        {isIOS ? 'How to Install' : 'Install App'}
                      </button>
                    </div>
                    {showIOSInstallTip && (
                      <span className="setting-desc">
                        1. Tap the Share button in Safari&apos;s toolbar. 2. Choose &ldquo;Add to Home Screen&rdquo;.
                      </span>
                    )}
                  </div>
                )}

                {capabilities && (
                  <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="setting-label">Detected capabilities</span>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void onRefreshCapabilities()}
                      >
                        Re-check
                      </button>
                    </div>
                    <div className="details-list">
                      <div className="details-row">
                        <span className="details-row-label">WebGPU</span>
                        <span className="details-row-val">
                          {capabilities.webgpu.available
                            ? capabilities.webgpu.hasShaderF16
                              ? 'Available (shader-f16)'
                              : 'Available (no shader-f16)'
                            : 'Unavailable'}
                        </span>
                      </div>
                      <div className="details-row">
                        <span className="details-row-label">WebAssembly</span>
                        <span className="details-row-val">
                          {capabilities.wasm.available
                            ? `${capabilities.wasm.simd ? 'SIMD' : 'Basic'} · ${capabilities.wasm.threads ? 'Multi-thread' : 'Single-thread'}`
                            : 'Unavailable'}
                        </span>
                      </div>
                      <div className="details-row">
                        <span className="details-row-label">Workers / SharedArrayBuffer</span>
                        <span className="details-row-val">
                          {capabilities.workerSupported ? 'Workers OK' : 'No Workers'} ·{' '}
                          {capabilities.sharedArrayBuffer ? 'SAB OK' : 'No SAB'}
                        </span>
                      </div>
                      <div className="details-row">
                        <span className="details-row-label">IndexedDB / Cache API</span>
                        <span className="details-row-val">
                          {capabilities.indexedDBSupported ? 'IDB OK' : 'No IDB'} ·{' '}
                          {capabilities.cacheAPISupported ? 'Cache OK' : 'No Cache'}
                        </span>
                      </div>
                      <div className="details-row">
                        <span className="details-row-label">Conservative tab budget</span>
                        <span className="details-row-val">
                          ~{capabilities.estimatedSafeMemoryMB} MB
                          {capabilities.deviceMemoryGB ? ` (${capabilities.deviceMemoryGB} GB reported)` : ''}
                        </span>
                      </div>
                    </div>
                    {capabilities.warnings.map((w, i) => (
                      <span key={i} className="setting-desc" style={{ color: 'var(--status-warning)' }}>
                        {w}
                      </span>
                    ))}
                  </div>
                )}

                <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <span className="setting-label">Keyboard shortcuts</span>
                  <div className="details-list">
                    <div className="details-row">
                      <span className="details-row-label">Search conversations</span>
                      <span className="details-row-val">Cmd / Ctrl + K</span>
                    </div>
                    <div className="details-row">
                      <span className="details-row-label">Find in current chat</span>
                      <span className="details-row-val">Cmd / Ctrl + Shift + F</span>
                    </div>
                    <div className="details-row">
                      <span className="details-row-label">Open settings</span>
                      <span className="details-row-val">Cmd / Ctrl + ,</span>
                    </div>
                    <div className="details-row">
                      <span className="details-row-label">New chat</span>
                      <span className="details-row-val">Cmd / Ctrl + Shift + O</span>
                    </div>
                    <div className="details-row">
                      <span className="details-row-label">Close dialog or menu</span>
                      <span className="details-row-val">Esc</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleRow({ label, desc, checked, onToggle }: ToggleRowProps) {
  return (
    <div className="setting-row">
      <div className="setting-info">
        <span className="setting-label">{label}</span>
        <span className="setting-desc">{desc}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className="toggle-switch"
        onClick={onToggle}
      />
    </div>
  );
}

interface NumberSliderRowProps {
  label: string;
  desc: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function NumberSliderRow({ label, desc, value, min, max, step, disabled, onChange }: NumberSliderRowProps) {
  return (
    <div className="setting-row" style={{ opacity: disabled ? 0.55 : 1 }}>
      <div className="setting-info">
        <span className="setting-label">
          {label}: <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-secondary)' }}>{value}</span>
        </span>
        <span className="setting-desc">{desc}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        style={{ width: 150, accentColor: 'var(--accent)' }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
