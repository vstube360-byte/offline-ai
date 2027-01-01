/// <reference lib="webworker" />

import {
  retrieveRelevantPassages,
  runFullTextSearch,
  type SearchableConversation,
  type SearchableMessage,
} from '../lib/rag.ts';

type BackgroundRequest =
  | { id: number; type: 'ping' }
  | {
      id: number;
      type: 'search';
      query: string;
      conversations: SearchableConversation[];
      messages: SearchableMessage[];
    }
  | {
      id: number;
      type: 'rag';
      docs: { id: string; text: string }[];
      query: string;
      maxChars: number;
    };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<BackgroundRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg.id !== 'number') return;
  const requestId = msg.id;

  try {
    switch (msg.type) {
      case 'ping':
        ctx.postMessage({ id: requestId, ok: true, result: 'pong' });
        return;

      case 'search': {
        const result = runFullTextSearch(msg.query, msg.conversations, msg.messages);
        ctx.postMessage({ id: requestId, ok: true, result });
        return;
      }

      case 'rag': {
        const results: Record<
          string,
          { excerpt: string; usedRag: boolean; totalChunks: number; selectedChunks: number }
        > = {};
        for (const doc of msg.docs) {
          results[doc.id] = retrieveRelevantPassages(doc.text, msg.query, msg.maxChars);
        }
        ctx.postMessage({ id: requestId, ok: true, result: results });
        return;
      }

      default:
        ctx.postMessage({ id: requestId, ok: false, error: 'Unknown background task type' });
        return;
    }
  } catch (err) {
    ctx.postMessage({
      id: requestId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
