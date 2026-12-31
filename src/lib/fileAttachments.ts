import type { ChatAttachment } from '../types.ts';

export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB per file (safe for 4 GB iPads)
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_CHARS = 32_000; // ~8k tokens cap stored per attachment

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
  'text/*',
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-yaml',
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

/**
 * Reads a text/code/data file strictly in the browser (100% offline).
 * Rejects binary formats and oversized files honestly.
 */
export async function readFileAttachment(file: File): Promise<ChatAttachment> {
  if (!isLikelyTextFile(file)) {
    throw new Error(
      `"${file.name}" is not a supported text/code file. Local text models can read .txt, .md, .json, .csv, .log, and source code files (not images, PDFs, or binary docs yet).`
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
      `"${file.name}" appears to contain binary data and cannot be read by local text-only models.`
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
    ...(truncated ? { truncated: true } : {}),
  };
}

/**
 * Formats a user message with attached file contents placed BEFORE the user's question
 * so if context truncation trims from the front, the user's actual request is preserved.
 */
export function formatMessageWithAttachments(
  content: string,
  attachments?: ChatAttachment[]
): string {
  if (!attachments || attachments.length === 0) {
    return content;
  }

  const blocks = attachments.map((att) => {
    const lang = getFenceLanguage(att.name);
    const header = `[Attached file: ${att.name} (${formatBytesCompact(att.sizeBytes)}${att.truncated ? ', truncated' : ''})]`;
    // Choose a fence longer than any backtick run inside the file content
    const longestBackticks = Math.max(2, ...(att.content.match(/`+/g)?.map((m) => m.length) ?? [0]));
    const fence = '`'.repeat(Math.min(6, longestBackticks + 1));
    return `${header}\n${fence}${lang}\n${att.content}\n${fence}`;
  });

  const trimmed = content.trim();
  if (!trimmed) {
    return blocks.join('\n\n');
  }
  return `${blocks.join('\n\n')}\n\n${trimmed}`;
}
