import type { ChatAttachment } from '../types.ts';

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB per text file (safe for 4 GB iPads)
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB max PDF/DOCX input (extracted text capped at 250k chars)
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB raw image input (resized locally before saving)
export const MAX_IMAGE_DIMENSION = 1024; // Keep vision tokens & IndexedDB footprint lean
export const IMAGE_ESTIMATED_TOKENS = 768;
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_CHARS = 32_000; // ~8k tokens cap stored per plain text attachment
export const RAG_THRESHOLD_CHARS = 10_000; // Docs longer than this use local BM25 RAG retrieval

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'log', 'rst', 'tex',
  'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'cfg', 'conf', 'svg',
  'html', 'htm', 'css', 'scss', 'sass', 'less',
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx',
  'py', 'rb', 'php', 'java', 'c', 'h', 'cpp', 'cc', 'hpp', 'cs', 'go', 'rs',
  'swift', 'kt', 'kts', 'sql', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd',
  'r', 'lua', 'dart', 'vue', 'svelte', 'graphql', 'gql', 'proto', 'gradle',
  'dockerfile', 'makefile', 'gitignore', 'gitattributes', 'editorconfig', 'prettierrc',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

const IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const KNOWN_TEXT_BASENAMES = new Set([
  'dockerfile',
  'makefile',
  'readme',
  'license',
  'changelog',
  'procfile',
  'gemfile',
  'rakefile',
  '.env',
  '.gitignore',
  '.editorconfig',
  '.prettierrc',
  '.eslintrc',
]);

export const ATTACH_ACCEPT = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/*',
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-yaml',
  '.png,.jpg,.jpeg,.webp,.gif,.pdf,.docx',
  '.txt,.md,.markdown,.csv,.tsv,.log,.rst,.json,.jsonl,.xml,.yaml,.yml,.toml,.ini,.env,.cfg,.conf,.svg',
  '.html,.htm,.css,.scss,.sass,.less,.js,.jsx,.mjs,.cjs,.ts,.tsx,.py,.rb,.php,.java,.c,.h,.cpp,.cc,.hpp,.cs,.go,.rs,.swift,.kt,.kts,.sql,.sh,.bash,.zsh,.ps1,.bat,.r,.lua,.dart,.vue,.svelte,.graphql,.proto',
].join(',');

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.00$/, '')} MB`;
}

export function getFileExtension(fileName: string): string {
  const base = fileName.trim().toLowerCase();
  const lastDot = base.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === base.length - 1) return '';
  return base.slice(lastDot + 1);
}

export function isVisionImageFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (IMAGE_MIME_TYPES.has(mime)) return true;
  const ext = getFileExtension(file.name);
  return ext ? IMAGE_EXTENSIONS.has(ext) : false;
}

export function isLikelyTextFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/ld+json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript' ||
    mime === 'application/x-javascript' ||
    mime === 'application/x-yaml' ||
    mime === 'application/yaml' ||
    mime === 'application/sql' ||
    mime === 'application/x-sh' ||
    mime === 'image/svg+xml'
  ) {
    return true;
  }

  const base = file.name.trim().toLowerCase();
  if (KNOWN_TEXT_BASENAMES.has(base)) return true;

  const ext = getFileExtension(base);
  if (ext && TEXT_EXTENSIONS.has(ext)) return true;

  return false;
}

function estimateAttachmentTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function createAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `att_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getFenceLanguage(fileName: string): string {
  const ext = getFileExtension(fileName);
  if (!ext) {
    const base = fileName.trim().toLowerCase();
    if (base === 'dockerfile') return 'dockerfile';
    if (base === 'makefile') return 'makefile';
    return '';
  }
  const map: Record<string, string> = {
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'jsx',
    ts: 'typescript',
    tsx: 'tsx',
    py: 'python',
    rb: 'ruby',
    yml: 'yaml',
    sh: 'bash',
    zsh: 'bash',
    md: 'markdown',
    htm: 'html',
    cc: 'cpp',
    hpp: 'cpp',
    h: 'c',
    gql: 'graphql',
  };
  return map[ext] ?? ext;
}

function containsBinaryBytes(sample: Uint8Array): boolean {
  const len = Math.min(sample.length, 4096);
  for (let i = 0; i < len; i++) {
    if (sample[i] === 0) return true;
  }
  return false;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to encode image as data URL.'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(blob);
    });
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = blob.type || 'image/png';
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image file.'));
    img.src = src;
  });
}

async function readImageAttachment(file: File): Promise<ChatAttachment> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty.`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(
      `"${file.name}" (${formatBytesCompact(file.size)}) exceeds the ${formatBytesCompact(MAX_IMAGE_BYTES)} image limit.`
    );
  }

  const rawDataUrl = await blobToDataUrl(file);
  let finalDataUrl = rawDataUrl;
  let width: number | undefined;
  let height: number | undefined;
  let mimeType = file.type || 'image/png';
  let truncated = false;

  // Downscale large images strictly in the browser to keep IndexedDB storage and VRAM usage lean.
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const img = await loadImageElement(rawDataUrl);
      width = img.naturalWidth || undefined;
      height = img.naturalHeight || undefined;

      const maxEdge = Math.max(img.naturalWidth, img.naturalHeight);
      const shouldResize = maxEdge > MAX_IMAGE_DIMENSION;
      const shouldCompress = file.size > 600 * 1024 && mimeType !== 'image/gif';

      if (shouldResize || shouldCompress) {
        const scale = shouldResize ? MAX_IMAGE_DIMENSION / maxEdge : 1;
        const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
        const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const outputMime = mimeType === 'image/png' && !shouldCompress ? 'image/png' : 'image/jpeg';
          const encoded = canvas.toDataURL(outputMime, 0.85);
          if (encoded.startsWith('data:image/')) {
            finalDataUrl = encoded;
            mimeType = outputMime;
            width = targetW;
            height = targetH;
            truncated = shouldResize;
          }
        }
      }
    } catch {
      // Keep original data URL if canvas resize is unavailable
    }
  }

  return {
    id: createAttachmentId(),
    name: file.name.slice(0, 160),
    sizeBytes: file.size,
    mimeType,
    content: '',
    estimatedTokens: IMAGE_ESTIMATED_TOKENS,
    kind: 'image',
    dataUrl: finalDataUrl,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(truncated ? { truncated: true } : {}),
  };
}

/**
 * Reads a text/code/data file, PDF, Word (.docx), or image strictly in the browser (100% offline).
 * Rejects unsupported binary formats and oversized files honestly.
 */
export async function readFileAttachment(file: File): Promise<ChatAttachment> {
  if (isVisionImageFile(file)) {
    return readImageAttachment(file);
  }

  const lowerName = file.name.trim().toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isDocx =
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lowerName.endsWith('.docx');

  if (isPdf || isDocx) {
    if (file.size === 0) {
      throw new Error(`"${file.name}" is empty.`);
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new Error(
        `"${file.name}" (${formatBytesCompact(file.size)}) exceeds the ${formatBytesCompact(MAX_DOCUMENT_BYTES)} document limit.`
      );
    }
    const { extractTextFromDocx, extractTextFromPdf } = await import('./documentParsers.ts');
    if (isPdf) {
      const parsed = await extractTextFromPdf(file);
      return {
        id: createAttachmentId(),
        name: file.name.slice(0, 160),
        sizeBytes: file.size,
        mimeType: 'application/pdf',
        content: parsed.text,
        estimatedTokens: Math.min(2000, estimateAttachmentTokens(parsed.text)),
        kind: 'document',
        pageCount: parsed.pageCount,
        ...(parsed.truncated ? { truncated: true } : {}),
      };
    }
    const parsed = await extractTextFromDocx(file);
    return {
      id: createAttachmentId(),
      name: file.name.slice(0, 160),
      sizeBytes: file.size,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      content: parsed.text,
      estimatedTokens: Math.min(2000, estimateAttachmentTokens(parsed.text)),
      kind: 'document',
      ...(parsed.truncated ? { truncated: true } : {}),
    };
  }

  if (!isLikelyTextFile(file)) {
    throw new Error(
      `"${file.name}" is not a supported text, code, document, or image file. Supported: .pdf, .docx, images (.png, .jpg, .webp, .gif), .txt, .md, .json, .csv, .log, and source code files.`
    );
  }

  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty.`);
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `"${file.name}" (${formatBytesCompact(file.size)}) exceeds the ${formatBytesCompact(MAX_ATTACHMENT_BYTES)} per-file limit.`
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (containsBinaryBytes(bytes)) {
    throw new Error(
      `"${file.name}" appears to contain binary data and cannot be read as text.`
    );
  }

  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/\r\n?/g, '\n');
  const trimmedTrailing = decoded.replace(/\s+$/g, '');
  if (!trimmedTrailing.trim()) {
    throw new Error(`"${file.name}" contains only whitespace.`);
  }

  const truncated = trimmedTrailing.length > MAX_ATTACHMENT_CHARS;
  const content = truncated ? trimmedTrailing.slice(0, MAX_ATTACHMENT_CHARS) : trimmedTrailing;

  return {
    id: createAttachmentId(),
    name: file.name.slice(0, 160),
    sizeBytes: file.size,
    mimeType: file.type || 'text/plain',
    content,
    estimatedTokens: estimateAttachmentTokens(content),
    kind: 'text',
    ...(truncated ? { truncated: true } : {}),
  };
}

/**
 * Formats a user message with attached text file contents placed BEFORE the user's question
 * so if context truncation trims from the front, the user's actual request is preserved.
 * Image attachments are passed separately via `FormattedChatMessage.images`.
 */
export function formatMessageWithAttachments(
  content: string,
  attachments?: ChatAttachment[],
  ragOverrides?: Record<string, { excerpt: string; totalChunks: number; selectedChunks: number }>
): string {
  const textAttachments = (attachments ?? []).filter(
    (att) => att.kind !== 'image' && att.content.trim().length > 0
  );
  if (textAttachments.length === 0) {
    return content;
  }

  const blocks = textAttachments.map((att) => {
    const rag = ragOverrides?.[att.id];
    const body = rag ? rag.excerpt : att.content;
    const lang = att.kind === 'document' ? '' : getFenceLanguage(att.name);
    const metaParts = [formatBytesCompact(att.sizeBytes)];
    if (att.pageCount) metaParts.push(`${att.pageCount}p`);
    if (rag) metaParts.push(`${rag.selectedChunks}/${rag.totalChunks} relevant excerpts`);
    else if (att.truncated) metaParts.push('truncated');
    const header = `[Attached ${att.kind === 'document' ? 'document' : 'file'}: ${att.name} (${metaParts.join(', ')})]`;
    // Choose a fence longer than any backtick run inside the file content
    const longestBackticks = Math.max(2, ...(body.match(/`+/g)?.map((m) => m.length) ?? [0]));
    const fence = '`'.repeat(Math.min(6, longestBackticks + 1));
    return `${header}\n${fence}${lang}\n${body}\n${fence}`;
  });

  const trimmed = content.trim();
  if (!trimmed) {
    return blocks.join('\n\n');
  }
  return `${blocks.join('\n\n')}\n\n${trimmed}`;
}

export function extractImageDataUrls(attachments?: ChatAttachment[]): string[] {
  if (!attachments || attachments.length === 0) return [];
  return attachments
    .filter((att) => att.kind === 'image' && typeof att.dataUrl === 'string' && att.dataUrl.startsWith('data:image/'))
    .map((att) => att.dataUrl as string);
}
