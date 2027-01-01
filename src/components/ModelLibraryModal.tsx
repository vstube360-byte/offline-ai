import { useMemo, useState } from 'react';
import type {
  ActiveModelStatus,
  CompatibilityLevel,
  HardwareCapabilities,
  ModelCategory,
  ModelConfig,
  ModelDownloadState,
  RuntimeId,
} from '../types.ts';
import {
  assessModelCompatibility,
  getModelCategories,
  getModelFamilies,
} from '../lib/ai/registry.ts';
import { modelManager } from '../lib/ai/modelManager.ts';
import { formatBytes } from '../lib/storage.ts';
import { CloseIcon, SearchIcon } from './Icons.tsx';

interface ModelLibraryModalProps {
  open: boolean;
  onClose: () => void;
  models: ModelConfig[];
  activeStatus: ActiveModelStatus;
  capabilities: HardwareCapabilities | null;
  isOnline: boolean;
  onLoadModel: (modelId: string, runtime: RuntimeId) => Promise<void>;
  onUnloadModel: () => Promise<void>;
  onCancelLoad: () => void;
  onDeleteCache: (modelId: string, runtime: RuntimeId) => Promise<void>;
  onRegisterCustomModel: (config: ModelConfig) => Promise<void>;
  onRemoveCustomModel: (modelId: string) => Promise<void>;
  onToast: (message: string) => void;
}

function formatStateLabel(state: ModelDownloadState): string {
  switch (state) {
    case 'not-downloaded':
      return 'Not downloaded';
    case 'downloading':
      return 'Downloading';
    case 'downloaded':
      return 'Downloaded';
    case 'cached':
      return 'Cached';
    case 'loading':
      return 'Loading';
    case 'loaded':
      return 'Loaded';
    case 'failed':
      return 'Failed';
  }
}

function formatCompatLabel(level: CompatibilityLevel): string {
  switch (level) {
    case 'recommended':
      return 'Recommended';
    case 'compatible':
      return 'Compatible';
    case 'caution':
      return 'Memory caution';
    case 'unsupported':
      return 'Unsupported';
  }
}

export function ModelLibraryModal({
  open,
  onClose,
  models,
  activeStatus,
  capabilities,
  isOnline,
  onLoadModel,
  onUnloadModel,
  onCancelLoad,
  onDeleteCache,
  onRegisterCustomModel,
  onRemoveCustomModel,
  onToast,
}: ModelLibraryModalProps) {
  const [search, setSearch] = useState('');
  const [familyFilter, setFamilyFilter] = useState<string>('all');
  const [runtimeFilter, setRuntimeFilter] = useState<string>('all');
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [selectedDetailsId, setSelectedDetailsId] = useState<string | null>(null);
  const [selectedRuntimes, setSelectedRuntimes] = useState<Record<string, RuntimeId>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [customId, setCustomId] = useState('');
  const [customName, setCustomName] = useState('');
  const [customFamily, setCustomFamily] = useState('');
  const [customRuntime, setCustomRuntime] = useState<RuntimeId>('transformers');
  const [customRuntimeModelId, setCustomRuntimeModelId] = useState('');
  const [customSourceUrl, setCustomSourceUrl] = useState('');
  const [customDownloadMB, setCustomDownloadMB] = useState('400');
  const [customMemoryMB, setCustomMemoryMB] = useState('800');
  const [customError, setCustomError] = useState<string | null>(null);

  const families = useMemo(() => getModelFamilies(), [models]);
  const categories = useMemo(() => getModelCategories(), []);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (q) {
        const hay = `${m.name} ${m.family} ${m.description} ${m.parameterCount} ${m.categories.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (familyFilter !== 'all' && m.family !== familyFilter) return false;
      if (runtimeFilter !== 'all' && !m.variants.some((v) => v.runtime === runtimeFilter)) return false;
      if (sizeFilter === 'under-500m' && m.parametersMillions > 550) return false;
      if (sizeFilter === '500m-1.2b' && (m.parametersMillions <= 550 || m.parametersMillions > 1300)) return false;
      if (sizeFilter === '1.5b-4b' && (m.parametersMillions <= 1300 || m.parametersMillions > 4500)) return false;
      if (sizeFilter === '7b-plus' && m.parametersMillions <= 4500) return false;
      if (categoryFilter !== 'all' && !m.categories.includes(categoryFilter as ModelCategory)) return false;
      if (downloadedOnly) {
        const rec = modelManager.getModelBestRecord(m.id);
        if (!rec || (rec.state !== 'cached' && rec.state !== 'downloaded' && rec.state !== 'loaded')) {
          return false;
        }
      }
      return true;
    });
  }, [models, search, familyFilter, runtimeFilter, sizeFilter, categoryFilter, downloadedOnly]);

  if (!open) return null;

  const detailModel = selectedDetailsId ? models.find((m) => m.id === selectedDetailsId) ?? null : null;

  const handleAddCustom = async () => {
    setCustomError(null);
    try {
      const dl = Math.max(10, Number(customDownloadMB) || 400);
      const mem = Math.max(50, Number(customMemoryMB) || 800);
      await onRegisterCustomModel({
        id: customId.trim(),
        name: customName.trim(),
        family: customFamily.trim() || 'Custom',
        description: 'User-registered local model configuration.',
        parameterCount: 'Custom',
        parametersMillions: 500,
        quantization: 'q4',
        contextWindow: 4096,
        categories: ['experimental'],
        chatTemplate: 'chatml',
        tokenizerInfo: 'Model repository tokenizer',
        sourceUrl: customSourceUrl.trim() || `https://huggingface.co/${customRuntimeModelId.trim()}`,
        supportedFeatures: {
          streaming: true,
          systemPrompt: true,
          temperature: true,
          topP: true,
          topK: customRuntime === 'transformers',
          repetitionPenalty: true,
        },
        variants: [
          {
            runtime: customRuntime,
            backend: customRuntime === 'webllm' ? 'webgpu' : 'wasm',
            runtimeModelId: customRuntimeModelId.trim(),
            sourceUrl: customSourceUrl.trim() || `https://huggingface.co/${customRuntimeModelId.trim()}`,
            quantization: 'q4',
            approxDownloadMB: dl,
            approxMemoryMB: mem,
          },
        ],
        isCustom: true,
      });
      setCustomId('');
      setCustomName('');
      setCustomFamily('');
      setCustomRuntimeModelId('');
      setCustomSourceUrl('');
      setShowAddForm(false);
      onToast('Custom model registered');
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Unable to register model.');
    }
  };

  return (
    <div
      id="modelLibraryModal"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modelLibraryTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-dialog" style={{ maxWidth: 760, maxHeight: 'min(88dvh, 760px)' }}>
        <div className="settings-header">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h2 id="modelLibraryTitle" className="settings-title">
              Model Library
            </h2>
            <span className="setting-desc">
              {isOnline ? 'Online — downloads available' : 'Offline — only cached models can load'}
              {capabilities
                ? ` · WebGPU: ${capabilities.webgpu.available ? (capabilities.webgpu.hasShaderF16 ? 'Ready (f16)' : 'Ready (no f16)') : 'Unavailable'} · Est. budget: ~${capabilities.estimatedSafeMemoryMB} MB`
                : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSelectedDetailsId(null);
                setShowAddForm((prev) => !prev);
              }}
            >
              {showAddForm ? 'Back to List' : 'Add Model'}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close model library"
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
        </div>

        <div className="settings-content" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {activeStatus.state === 'downloading' || activeStatus.state === 'loading' ? (
            <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="setting-label">
                  {activeStatus.state === 'downloading' ? 'Downloading' : 'Initializing'}{' '}
                  {models.find((m) => m.id === activeStatus.modelId)?.name ?? activeStatus.modelId}
                  {' '}({Math.round(activeStatus.progress * 100)}%)
                </span>
                <button type="button" className="btn-danger" onClick={onCancelLoad}>
                  Cancel
                </button>
              </div>
              <div
                style={{
                  width: '100%',
                  height: 6,
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--bg-surface-3)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(2, Math.round(activeStatus.progress * 100))}%`,
                    height: '100%',
                    background: 'var(--accent)',
                    transition: 'width 160ms ease',
                  }}
                />
              </div>
              <span className="setting-desc">{activeStatus.progressText}</span>
            </div>
          ) : null}

          {showAddForm ? (
            <div className="settings-section">
              <h3 className="settings-section-title">Register Custom Model</h3>
              <p className="setting-desc" style={{ margin: 0 }}>
                Add a verified WebLLM prebuilt ID or Hugging Face ONNX repository ID for Transformers.js without modifying code.
              </p>

              <div className="setting-row">
                <span className="setting-label">Unique ID</span>
                <input
                  type="text"
                  className="search-input"
                  style={{ width: 260, padding: '0 10px' }}
                  placeholder="my-custom-model"
                  value={customId}
                  onChange={(e) => setCustomId(e.target.value)}
                />
              </div>
              <div className="setting-row">
                <span className="setting-label">Display Name</span>
                <input
                  type="text"
                  className="search-input"
                  style={{ width: 260, padding: '0 10px' }}
                  placeholder="My Compact Model"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                />
              </div>
              <div className="setting-row">
                <span className="setting-label">Family</span>
                <input
                  type="text"
                  className="search-input"
                  style={{ width: 260, padding: '0 10px' }}
                  placeholder="Qwen2.5 / SmolLM2 / Custom"
                  value={customFamily}
                  onChange={(e) => setCustomFamily(e.target.value)}
                />
              </div>
              <div className="setting-row">
                <span className="setting-label">Runtime</span>
                <div className="segmented-control">
                  {(['transformers', 'webllm'] as RuntimeId[]).map((rt) => (
                    <button
                      key={rt}
                      type="button"
                      className={`segmented-btn${customRuntime === rt ? ' active' : ''}`}
                      onClick={() => setCustomRuntime(rt)}
                    >
                      {rt === 'webllm' ? 'WebLLM' : 'Transformers.js'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <span className="setting-label">Runtime Model ID / Repo</span>
                <input
                  type="text"
                  className="search-input"
                  style={{ width: 260, padding: '0 10px' }}
                  placeholder="onnx-community/SmolLM2-360M-Instruct-ONNX"
                  value={customRuntimeModelId}
                  onChange={(e) => setCustomRuntimeModelId(e.target.value)}
                />
              </div>
              <div className="setting-row">
                <span className="setting-label">Source URL (https)</span>
                <input
                  type="url"
                  className="search-input"
                  style={{ width: 260, padding: '0 10px' }}
                  placeholder="https://huggingface.co/..."
                  value={customSourceUrl}
                  onChange={(e) => setCustomSourceUrl(e.target.value)}
                />
              </div>
              <div className="setting-row">
                <span className="setting-label">Approx. Download / Memory (MB)</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="number"
                    className="search-input"
                    style={{ width: 120, padding: '0 10px' }}
                    value={customDownloadMB}
                    onChange={(e) => setCustomDownloadMB(e.target.value)}
                    aria-label="Approximate download MB"
                  />
                  <input
                    type="number"
                    className="search-input"
                    style={{ width: 120, padding: '0 10px' }}
                    value={customMemoryMB}
                    onChange={(e) => setCustomMemoryMB(e.target.value)}
                    aria-label="Approximate memory MB"
                  />
                </div>
              </div>

              {customError && (
                <div className="message-error-box">
                  <span>{customError}</span>
                </div>
              )}

              <div className="confirm-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowAddForm(false)}>
                  Cancel
                </button>
                <button type="button" className="btn-secondary" onClick={() => void handleAddCustom()}>
                  Register Model
                </button>
              </div>
            </div>
          ) : detailModel ? (
            <div className="settings-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="settings-section-title" style={{ margin: 0 }}>
                  {detailModel.name}
                </h3>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setSelectedDetailsId(null)}
                >
                  Back to Models
                </button>
              </div>
              <p className="setting-desc" style={{ margin: 0 }}>{detailModel.description}</p>
              <div className="details-list">
                <div className="details-row">
                  <span className="details-row-label">Family</span>
                  <span className="details-row-val">{detailModel.family}</span>
                </div>
                <div className="details-row">
                  <span className="details-row-label">Parameters</span>
                  <span className="details-row-val">{detailModel.parameterCount}</span>
                </div>
                <div className="details-row">
                  <span className="details-row-label">Context window</span>
                  <span className="details-row-val">{detailModel.contextWindow.toLocaleString()} tokens</span>
                </div>
                <div className="details-row">
                  <span className="details-row-label">Tokenizer</span>
                  <span className="details-row-val">{detailModel.tokenizerInfo}</span>
                </div>
                <div className="details-row">
                  <span className="details-row-label">Chat template</span>
                  <span className="details-row-val">{detailModel.chatTemplate}</span>
                </div>
                {detailModel.license && (
                  <div className="details-row">
                    <span className="details-row-label">License</span>
                    <span className="details-row-val">{detailModel.license}</span>
                  </div>
                )}
                <div className="details-row">
                  <span className="details-row-label">Repository</span>
                  <a
                    href={detailModel.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="details-row-val"
                  >
                    Open source
                  </a>
                </div>
              </div>

              <h4 className="settings-section-title" style={{ margin: 0 }}>
                Verified Runtime Variants
              </h4>
              {detailModel.variants.map((v) => {
                const compat = capabilities ? assessModelCompatibility(detailModel, capabilities) : null;
                const va = compat?.variantAssessments.find(
                  (a) => a.variant.runtime === v.runtime && a.variant.runtimeModelId === v.runtimeModelId
                );
                return (
                  <div key={`${v.runtime}-${v.runtimeModelId}`} className="setting-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8 }}>
                      <span className="setting-label">
                        {v.runtime === 'webllm' ? 'WebLLM' : v.runtime === 'transformers' ? 'Transformers.js' : 'ONNX Runtime'} · {v.backend.toUpperCase()} · {v.quantization}
                      </span>
                      <span className="setting-desc">
                        ~{v.approxDownloadMB} MB download · ~{v.approxMemoryMB} MB RAM
                      </span>
                    </div>
                    <span className="setting-desc" style={{ wordBreak: 'break-all' }}>{v.runtimeModelId}</span>
                    {v.notes && <span className="setting-desc">{v.notes}</span>}
                    {va && <span className="setting-desc">{formatCompatLabel(va.level)}: {va.reasons[0]}</span>}
                  </div>
                );
              })}

              {detailModel.isCustom && (
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={async () => {
                      await onRemoveCustomModel(detailModel.id);
                      setSelectedDetailsId(null);
                    }}
                  >
                    Remove Custom Model
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="search-box">
                  <SearchIcon className="search-box-icon" />
                  <input
                    type="search"
                    className="search-input"
                    placeholder="Search models by name, family, size, or category..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search models"
                  />
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <select
                    aria-label="Filter by family"
                    className="search-input"
                    style={{ width: 'auto', minWidth: 118, padding: '0 10px' }}
                    value={familyFilter}
                    onChange={(e) => setFamilyFilter(e.target.value)}
                  >
                    <option value="all">All families</option>
                    {families.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by size"
                    className="search-input"
                    style={{ width: 'auto', minWidth: 118, padding: '0 10px' }}
                    value={sizeFilter}
                    onChange={(e) => setSizeFilter(e.target.value)}
                  >
                    <option value="all">All sizes</option>
                    <option value="under-500m">Under 0.5B</option>
                    <option value="500m-1.2b">0.5B – 1.2B</option>
                    <option value="1.5b-4b">1.5B – 4B</option>
                    <option value="7b-plus">7B+</option>
                  </select>

                  <select
                    aria-label="Filter by runtime"
                    className="search-input"
                    style={{ width: 'auto', minWidth: 132, padding: '0 10px' }}
                    value={runtimeFilter}
                    onChange={(e) => setRuntimeFilter(e.target.value)}
                  >
                    <option value="all">All runtimes</option>
                    <option value="webllm">WebLLM (WebGPU)</option>
                    <option value="transformers">Transformers.js</option>
                  </select>

                  <select
                    aria-label="Filter by capability"
                    className="search-input"
                    style={{ width: 'auto', minWidth: 124, padding: '0 10px' }}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">All categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className={downloadedOnly ? 'segmented-btn active' : 'btn-secondary'}
                    style={{ minHeight: 36 }}
                    onClick={() => setDownloadedOnly((prev) => !prev)}
                  >
                    Downloaded only
                  </button>
                </div>
              </div>

              {filteredModels.length === 0 ? (
                <div className="sidebar-empty-state">
                  No models match the active filters.
                </div>
              ) : (
                <div className="settings-section" style={{ gap: 12 }}>
                  {filteredModels.map((model) => {
                    const compat = capabilities ? assessModelCompatibility(model, capabilities) : null;
                    const availableRuntimes = Array.from(new Set(model.variants.map((v) => v.runtime)));
                    const chosenRuntime =
                      selectedRuntimes[model.id] ??
                      compat?.recommendedVariant?.runtime ??
                      availableRuntimes[0];
                    const chosenVariant =
                      model.variants.find((v) => v.runtime === chosenRuntime) ?? model.variants[0];
                    const record = modelManager.getRecord(model.id, chosenRuntime);
                    const isLoaded =
                      activeStatus.modelId === model.id &&
                      activeStatus.runtime === chosenRuntime &&
                      activeStatus.state === 'loaded';
                    const isBusy =
                      activeStatus.state === 'loading' || activeStatus.state === 'downloading';
                    const isThisBusy =
                      isBusy &&
                      activeStatus.modelId === model.id &&
                      activeStatus.runtime === chosenRuntime;
                    const isCached = record?.state === 'cached' || record?.state === 'downloaded';
                    const displayState: ModelDownloadState = isLoaded
                      ? 'loaded'
                      : isThisBusy
                        ? activeStatus.state
                        : record?.state ?? 'not-downloaded';

                    return (
                      <div
                        key={model.id}
                        className="setting-row"
                        style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                          <div className="setting-info" style={{ flex: '1 1 280px' }}>
                            <span className="setting-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>
                                {model.name}
                                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                  {' '}· {model.parameterCount} · {model.family}
                                </span>
                              </span>
                              {model.supportedFeatures.vision && (
                                <span className="model-badge" title="Supports local image uploads">
                                  Vision
                                </span>
                              )}
                            </span>
                            <span className="setting-desc">{model.description}</span>
                            <span className="setting-desc" style={{ marginTop: 2 }}>
                              ~{chosenVariant.approxDownloadMB} MB download · ~{chosenVariant.approxMemoryMB} MB RAM · {model.contextWindow.toLocaleString()} ctx · {formatStateLabel(displayState)}
                              {compat ? ` · ${formatCompatLabel(compat.level)}` : ''}
                              {record?.downloadedBytes && record.downloadedBytes > 0 && isCached
                                ? ` (${formatBytes(record.downloadedBytes)})`
                                : ''}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {availableRuntimes.length > 1 && (
                              <div className="segmented-control" role="group" aria-label={`Runtime for ${model.name}`}>
                                {availableRuntimes.map((rt) => (
                                  <button
                                    key={rt}
                                    type="button"
                                    className={`segmented-btn${chosenRuntime === rt ? ' active' : ''}`}
                                    onClick={() =>
                                      setSelectedRuntimes((prev) => ({ ...prev, [model.id]: rt }))
                                    }
                                  >
                                    {rt === 'webllm' ? 'WebLLM' : rt === 'transformers' ? 'TF.js' : 'ONNX'}
                                  </button>
                                ))}
                              </div>
                            )}

                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => setSelectedDetailsId(model.id)}
                            >
                              Details
                            </button>

                            {isLoaded ? (
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => void onUnloadModel()}
                              >
                                Unload
                              </button>
                            ) : isThisBusy ? (
                              <button
                                type="button"
                                className="btn-danger"
                                onClick={onCancelLoad}
                              >
                                Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={isBusy || (!isOnline && !isCached) || (compat ? !compat.usable : false)}
                                onClick={() => void onLoadModel(model.id, chosenRuntime)}
                              >
                                {isCached
                                  ? activeStatus.state === 'loaded'
                                    ? 'Switch'
                                    : 'Load'
                                  : 'Download & Load'}
                              </button>
                            )}

                            {isCached && !isLoaded && (
                              <button
                                type="button"
                                className="btn-danger"
                                onClick={() => void onDeleteCache(model.id, chosenRuntime)}
                              >
                                Delete Cache
                              </button>
                            )}
                          </div>
                        </div>

                        {compat && compat.level === 'caution' && (
                          <span className="setting-desc" style={{ color: 'var(--status-warning)' }}>
                            {compat.summary}
                          </span>
                        )}
                        {compat && compat.level === 'unsupported' && (
                          <span className="setting-desc" style={{ color: 'var(--status-danger)' }}>
                            {compat.summary}
                          </span>
                        )}
                        {record?.state === 'failed' && record.errorMessage && (
                          <span className="setting-desc" style={{ color: 'var(--status-danger)' }}>
                            Last error: {record.errorMessage}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
