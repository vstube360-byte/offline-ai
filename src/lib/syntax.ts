export interface SyntaxToken {
  type: 'plain' | 'kw' | 'str' | 'com' | 'num' | 'fn';
  value: string;
}

const KEYWORDS = new Set([
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'else',
  'export',
  'false',
  'finally',
  'for',
  'from',
  'function',
  'if',
  'import',
  'in',
  'let',
  'new',
  'null',
  'of',
  'return',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'var',
  'while',
  'def',
  'elif',
  'None',
  'True',
  'False',
  'interface',
  'boolean',
  'string',
  'number',
]);

const TOKEN_PATTERN =
  /(\/\*[\s\S]*?\*\/|\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

export function tokenizeCode(code: string, language: string): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const allowHashComment = language === 'python' || language === 'bash' || language === 'sh' || language === 'yaml';
  let lastIndex = 0;

  TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_PATTERN.exec(code)) !== null) {
    const start = match.index;
    const text = match[0];

    if (start > lastIndex) {
      tokens.push({ type: 'plain', value: code.slice(lastIndex, start) });
    }

    if (text.startsWith('//') || text.startsWith('/*') || (allowHashComment && text.startsWith('#'))) {
      tokens.push({ type: 'com', value: text });
    } else if (text.startsWith('"') || text.startsWith("'") || text.startsWith('`')) {
      tokens.push({ type: 'str', value: text });
    } else if (/^\d/.test(text)) {
      tokens.push({ type: 'num', value: text });
    } else if (KEYWORDS.has(text)) {
      tokens.push({ type: 'kw', value: text });
    } else {
      const afterChar = code.slice(start + text.length).match(/^\s*\(/);
      if (afterChar) {
        tokens.push({ type: 'fn', value: text });
      } else {
        tokens.push({ type: 'plain', value: text });
      }
    }

    lastIndex = start + text.length;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', value: code.slice(lastIndex) });
  }

  return tokens;
}
