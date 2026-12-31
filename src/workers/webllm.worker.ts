import { WebWorkerMLCEngineHandler } from '@mlc-ai/web-llm';

const handler = new WebWorkerMLCEngineHandler();

self.onmessage = (msg: MessageEvent) => {
  if (msg.data?.kind === '__localmind_ping__') {
    self.postMessage({ kind: '__localmind_ready__' });
    return;
  }
  handler.onmessage(msg);
};
