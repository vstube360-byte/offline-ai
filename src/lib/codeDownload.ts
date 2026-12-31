export interface CodeFileMeta {
  filename: string;
  extension: string;
  mimeType: string;
}

interface LangSpec {
  ext: string;
  defaultBase: string;
  mime: string;
}

const LANG_MAP: Record<string, LangSpec> = {
  html: { ext: 'html', defaultBase: 'index', mime: 'text/html;charset=utf-8' },
  htm: { ext: 'html', defaultBase: 'index', mime: 'text/html;charset=utf-8' },
  css: { ext: 'css', defaultBase: 'styles', mime: 'text/css;charset=utf-8' },
  scss: { ext: 'scss', defaultBase: 'styles', mime: 'text/x-scss;charset=utf-8' },
  sass: { ext: 'sass', defaultBase: 'styles', mime: 'text/x-sass;charset=utf-8' },
  less: { ext: 'less', defaultBase: 'styles', mime: 'text/less;charset=utf-8' },
  javascript: { ext: 'js', defaultBase: 'script', mime: 'text/javascript;charset=utf-8' },
  js: { ext: 'js', defaultBase: 'script', mime: 'text/javascript;charset=utf-8' },
  mjs: { ext: 'mjs', defaultBase: 'script', mime: 'text/javascript;charset=utf-8' },
  cjs: { ext: 'cjs', defaultBase: 'script', mime: 'text/javascript;charset=utf-8' },
  jsx: { ext: 'jsx', defaultBase: 'component', mime: 'text/javascript;charset=utf-8' },
  typescript: { ext: 'ts', defaultBase: 'script', mime: 'text/typescript;charset=utf-8' },
  ts: { ext: 'ts', defaultBase: 'script', mime: 'text/typescript;charset=utf-8' },
  mts: { ext: 'mts', defaultBase: 'script', mime: 'text/typescript;charset=utf-8' },
  cts: { ext: 'cts', defaultBase: 'script', mime: 'text/typescript;charset=utf-8' },
  tsx: { ext: 'tsx', defaultBase: 'component', mime: 'text/typescript;charset=utf-8' },
  json: { ext: 'json', defaultBase: 'data', mime: 'application/json;charset=utf-8' },
  jsonc: { ext: 'jsonc', defaultBase: 'config', mime: 'application/json;charset=utf-8' },
  python: { ext: 'py', defaultBase: 'script', mime: 'text/x-python;charset=utf-8' },
  py: { ext: 'py', defaultBase: 'script', mime: 'text/x-python;charset=utf-8' },
  java: { ext: 'java', defaultBase: 'Main', mime: 'text/x-java-source;charset=utf-8' },
  c: { ext: 'c', defaultBase: 'main', mime: 'text/x-c;charset=utf-8' },
  cpp: { ext: 'cpp', defaultBase: 'main', mime: 'text/x-c++src;charset=utf-8' },
  'c++': { ext: 'cpp', defaultBase: 'main', mime: 'text/x-c++src;charset=utf-8' },
  cc: { ext: 'cc', defaultBase: 'main', mime: 'text/x-c++src;charset=utf-8' },
  cxx: { ext: 'cxx', defaultBase: 'main', mime: 'text/x-c++src;charset=utf-8' },
  h: { ext: 'h', defaultBase: 'header', mime: 'text/x-c;charset=utf-8' },
  hpp: { ext: 'hpp', defaultBase: 'header', mime: 'text/x-c++hdr;charset=utf-8' },
  csharp: { ext: 'cs', defaultBase: 'Program', mime: 'text/x-csharp;charset=utf-8' },
  cs: { ext: 'cs', defaultBase: 'Program', mime: 'text/x-csharp;charset=utf-8' },
  'c#': { ext: 'cs', defaultBase: 'Program', mime: 'text/x-csharp;charset=utf-8' },
  go: { ext: 'go', defaultBase: 'main', mime: 'text/x-go;charset=utf-8' },
  golang: { ext: 'go', defaultBase: 'main', mime: 'text/x-go;charset=utf-8' },
  rust: { ext: 'rs', defaultBase: 'main', mime: 'text/rust;charset=utf-8' },
  rs: { ext: 'rs', defaultBase: 'main', mime: 'text/rust;charset=utf-8' },
  ruby: { ext: 'rb', defaultBase: 'script', mime: 'text/x-ruby;charset=utf-8' },
  rb: { ext: 'rb', defaultBase: 'script', mime: 'text/x-ruby;charset=utf-8' },
  php: { ext: 'php', defaultBase: 'index', mime: 'application/x-httpd-php;charset=utf-8' },
  swift: { ext: 'swift', defaultBase: 'main', mime: 'text/x-swift;charset=utf-8' },
  kotlin: { ext: 'kt', defaultBase: 'Main', mime: 'text/x-kotlin;charset=utf-8' },
  kt: { ext: 'kt', defaultBase: 'Main', mime: 'text/x-kotlin;charset=utf-8' },
  sql: { ext: 'sql', defaultBase: 'query', mime: 'application/sql;charset=utf-8' },
  bash: { ext: 'sh', defaultBase: 'script', mime: 'text/x-shellscript;charset=utf-8' },
  sh: { ext: 'sh', defaultBase: 'script', mime: 'text/x-shellscript;charset=utf-8' },
  shell: { ext: 'sh', defaultBase: 'script', mime: 'text/x-shellscript;charset=utf-8' },
  zsh: { ext: 'sh', defaultBase: 'script', mime: 'text/x-shellscript;charset=utf-8' },
  powershell: { ext: 'ps1', defaultBase: 'script', mime: 'text/plain;charset=utf-8' },
  ps1: { ext: 'ps1', defaultBase: 'script', mime: 'text/plain;charset=utf-8' },
  yaml: { ext: 'yml', defaultBase: 'config', mime: 'text/yaml;charset=utf-8' },
  yml: { ext: 'yml', defaultBase: 'config', mime: 'text/yaml;charset=utf-8' },
  toml: { ext: 'toml', defaultBase: 'config', mime: 'text/plain;charset=utf-8' },
  xml: { ext: 'xml', defaultBase: 'document', mime: 'application/xml;charset=utf-8' },
  svg: { ext: 'svg', defaultBase: 'image', mime: 'image/svg+xml;charset=utf-8' },
  markdown: { ext: 'md', defaultBase: 'document', mime: 'text/markdown;charset=utf-8' },
  md: { ext: 'md', defaultBase: 'document', mime: 'text/markdown;charset=utf-8' },
  csv: { ext: 'csv', defaultBase: 'data', mime: 'text/csv;charset=utf-8' },
  dockerfile: { ext: '', defaultBase: 'Dockerfile', mime: 'text/plain;charset=utf-8' },
  docker: { ext: '', defaultBase: 'Dockerfile', mime: 'text/plain;charset=utf-8' },
  r: { ext: 'r', defaultBase: 'script', mime: 'text/plain;charset=utf-8' },
  dart: { ext: 'dart', defaultBase: 'main', mime: 'text/plain;charset=utf-8' },
  lua: { ext: 'lua', defaultBase: 'script', mime: 'text/plain;charset=utf-8' },
  perl: { ext: 'pl', defaultBase: 'script', mime: 'text/plain;charset=utf-8' },
  pl: { ext: 'pl', defaultBase: 'script', mime: 'text/plain;charset=utf-8' },
  graphql: { ext: 'graphql', defaultBase: 'schema', mime: 'text/plain;charset=utf-8' },
  gql: { ext: 'graphql', defaultBase: 'schema', mime: 'text/plain;charset=utf-8' },
  vue: { ext: 'vue', defaultBase: 'Component', mime: 'text/plain;charset=utf-8' },
  svelte: { ext: 'svelte', defaultBase: 'Component', mime: 'text/plain;charset=utf-8' },
  ini: { ext: 'ini', defaultBase: 'config', mime: 'text/plain;charset=utf-8' },
  env: { ext: 'env', defaultBase: 'app', mime: 'text/plain;charset=utf-8' },
  text: { ext: 'txt', defaultBase: 'snippet', mime: 'text/plain;charset=utf-8' },
  txt: { ext: 'txt', defaultBase: 'snippet', mime: 'text/plain;charset=utf-8' },
  plain: { ext: 'txt', defaultBase: 'snippet', mime: 'text/plain;charset=utf-8' },
};

const DEFAULT_SPEC: LangSpec = {
  ext: 'txt',
  defaultBase: 'code',
  mime: 'text/plain;charset=utf-8',
};

function sanitizeFilename(raw: string): string | null {
  const base = raw.split(/[/\\]/).pop()?.trim() ?? '';
  if (!base) return null;
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '').replace(/^\.+/, '');
  if (!cleaned || cleaned.length > 64) return null;
  return cleaned;
}

function extractCommentFilename(code: string | undefined, expectedExt: string): string | null {
  if (!code) return null;
  const firstLine = code.trimStart().split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (!firstLine) return null;

  // Match common single-line header comments like:
  // <!-- index.html -->, // app.js, /* styles.css */, # script.py, -- query.sql
  const match =
    firstLine.match(/^<!--\s*([a-zA-Z0-9._/-]+\.[a-zA-Z0-9]{1,8})\s*-->$/) ??
    firstLine.match(/^(?:\/\/|#|\/\*|--)\s*(?:file:\s*)?([a-zA-Z0-9._/-]+\.[a-zA-Z0-9]{1,8})\s*(?:\*\/)?$/i);
  if (!match?.[1]) return null;

  const candidate = sanitizeFilename(match[1]);
  if (!candidate) return null;
  if (!expectedExt) return candidate;
  const lowerCand = candidate.toLowerCase();
  if (lowerCand.endsWith(`.${expectedExt.toLowerCase()}`)) {
    return candidate;
  }
  return null;
}

export function getCodeFileMeta(language: string, code?: string): CodeFileMeta {
  const normalized = (language || '').trim().toLowerCase();
  const spec = LANG_MAP[normalized] ?? DEFAULT_SPEC;
  const fromComment = extractCommentFilename(code, spec.ext);
  if (fromComment) {
    return {
      filename: fromComment,
      extension: spec.ext,
      mimeType: spec.mime,
    };
  }

  const filename = spec.ext ? `${spec.defaultBase}.${spec.ext}` : spec.defaultBase;
  return {
    filename,
    extension: spec.ext,
    mimeType: spec.mime,
  };
}
