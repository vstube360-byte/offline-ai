import type { ChatAttachment, ChatMessage } from '../../types.ts';
import { formatMessageWithAttachments } from '../fileAttachments.ts';

export interface FormattedChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ContextBuildResult {
  messages: FormattedChatMessage[];
  estimatedInputTokens: number;
  maxPromptTokens: number;
  droppedMessageCount: number;
  truncated: boolean;
  utilizationRatio: number; // 0..1
}

/**
 * Lightweight, model-independent token estimator (~4 chars/token + per-message overhead).
 * Clearly labeled as an estimate in UI when exact tokenizer count isn't exposed.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateConversationTokens(
  messages: { role: string; content: string; attachments?: ChatAttachment[] }[]
): number {
  let total = 0;
  for (const m of messages) {
    const combined = m.role === 'user' ? formatMessageWithAttachments(m.content, m.attachments) : m.content;
    total += estimateTokens(combined) + 4; // chat template role framing overhead
  }
  return total + 2; // assistant reply priming overhead
}

/**
 * Builds the message array for inference while respecting the active context window
 * and preserving the system prompt + most recent turns without silently hiding drops.
 */
export function buildContextWindow({
  history,
  systemPrompt,
  contextLength,
  maxNewTokens,
}: {
  history: ChatMessage[];
  systemPrompt?: string;
  contextLength: number;
  maxNewTokens: number;
}): ContextBuildResult {
  const safeContext = Math.max(256, contextLength);
  const reserveForOutput = Math.min(Math.max(64, maxNewTokens), Math.floor(safeContext * 0.5));
  const maxPromptTokens = Math.max(128, safeContext - reserveForOutput);

  const cleanHistory = history
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        m.status !== 'error' &&
        (m.content.trim().length > 0 || (m.attachments && m.attachments.length > 0))
    )
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.role === 'user' ? formatMessageWithAttachments(m.content, m.attachments) : m.content,
    }));

  const trimmedSystem = systemPrompt?.trim();
  const systemTokens = trimmedSystem ? estimateTokens(trimmedSystem) + 4 : 0;

  let usedTokens = systemTokens + 2;
  const keptReversed: FormattedChatMessage[] = [];
  let droppedMessageCount = 0;

  for (let i = cleanHistory.length - 1; i >= 0; i--) {
    const msg = cleanHistory[i];
    const msgTokens = estimateTokens(msg.content) + 4;

    if (usedTokens + msgTokens <= maxPromptTokens) {
      keptReversed.push(msg);
      usedTokens += msgTokens;
    } else if (keptReversed.length === 0 && msg.role === 'user') {
      // Always keep at least the latest user turn, truncated safely if it alone overflows
      const remainingChars = Math.max(120, (maxPromptTokens - systemTokens - 12) * 4);
      const clipped = msg.content.slice(-remainingChars);
      keptReversed.push({ role: 'user', content: clipped });
      usedTokens = systemTokens + estimateTokens(clipped) + 6;
      droppedMessageCount = i;
      break;
    } else {
      droppedMessageCount = i + 1;
      break;
    }
  }

  const finalMessages: FormattedChatMessage[] = [];
  if (trimmedSystem) {
    finalMessages.push({ role: 'system', content: trimmedSystem });
  }
  finalMessages.push(...keptReversed.reverse());

  return {
    messages: finalMessages,
    estimatedInputTokens: usedTokens,
    maxPromptTokens,
    droppedMessageCount,
    truncated: droppedMessageCount > 0,
    utilizationRatio: Math.min(1, usedTokens / Math.max(1, maxPromptTokens)),
  };
}
