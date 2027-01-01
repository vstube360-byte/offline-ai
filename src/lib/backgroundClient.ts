import type { SearchMatchResult } from '../types.ts';
import {
  retrieveRelevantPassages,
  runFullTextSearch,
  type SearchableConversation,
  type SearchableMessage,
} from './rag.ts';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

class BackgroundClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private disabled = false;

  private getWorker(): Worker | null {
    if (this.disabled || typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;

    try {
      const w = new Worker(new URL('../workers/background.worker.ts', import.meta.url), {
        type: 'module',
      });
      w.onmessage = (event: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
        const data = event.data;
        if (!data || typeof data.id !== 'number') return;
        const call = this.pending.get(data.id);
        if (!call) return;
        this.pending.delete(data.id);
        if (data.ok) {
          call.resolve(data.result);
        } else {
          call.reject(new Error(data.error || 'Background task failed'));
        }
      };
      w.onerror = () => {
        this.disabled = true;
        this.worker?.terminate();
        this.worker = null;
        for (const call of this.pending.values()) {
          call.reject(new Error('Background worker unavailable'));
        }
        this.pending.clear();
      };
      this.worker = w;
      return w;
    } catch {
      this.disabled = true;
      return null;
    }
  }

  private call<T>(payload: Record<string, unknown>): Promise<T> {
    const worker = this.getWorker();
    if (!worker) {
      return Promise.reject(new Error('Background worker unavailable'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      worker.postMessage({ id, ...payload });
    });
  }

  async search(
    query: string,
    conversations: SearchableConversation[],
    messages: SearchableMessage[]
  ): Promise<{ matchingConversationIds: string[]; matchesByConversation: Record<string, SearchMatchResult> }> {
    try {
      return await this.call({ type: 'search', query, conversations, messages });
    } catch {
      return runFullTextSearch(query, conversations, messages);
    }
  }

  async retrieveRagExcerpts(
    docs: { id: string; text: string }[],
    query: string,
    maxChars = 4800
  ): Promise<
    Record<string, { excerpt: string; usedRag: boolean; totalChunks: number; selectedChunks: number }>
  > {
    if (docs.length === 0) return {};
    try {
      return await this.call({ type: 'rag', docs, query, maxChars });
    } catch {
      const out: Record<
        string,
        { excerpt: string; usedRag: boolean; totalChunks: number; selectedChunks: number }
      > = {};
      for (const doc of docs) {
        out[doc.id] = retrieveRelevantPassages(doc.text, query, maxChars);
      }
      return out;
    }
  }
}

export const backgroundClient = new BackgroundClient();
