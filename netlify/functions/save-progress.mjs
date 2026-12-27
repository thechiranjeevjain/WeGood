import { getStore } from '@netlify/blobs';
import { automaticConsent, automaticEmailConsent, maxAnswersBytes, reportRecord, reportReference, respond, validAnswers } from '../report-data.mjs';

const storeName = 'wegood-progress';

export function createProgressHandler(openStore = () => getStore({ name: storeName, consistency: 'strong' })) {
  return async function saveProgress(request) {
    if (request.method !== 'POST') return respond(405, { error: 'Use POST.' });
    if (request.headers.get('Origin') !== new URL(request.url).origin) {
      return respond(403, { error: 'Open the site directly to save progress.' });
    }
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
      return respond(415, { error: 'Expected JSON.' });
    }
    if (Number(request.headers.get('Content-Length')) > maxAnswersBytes) {
      return respond(413, { error: 'Progress exceeds the size limit.' });
    }
    let payload;
    try {
      const body = await request.text();
      if (Buffer.byteLength(body) > maxAnswersBytes) return respond(413, { error: 'Progress exceeds the size limit.' });
      payload = JSON.parse(body);
    } catch {
      return respond(400, { error: 'Progress could not be read.' });
    }
    const { consent, reference, revision, document } = payload ?? {};
    if ((consent !== automaticConsent && consent !== automaticEmailConsent) ||
        typeof reference !== 'string' || !reportReference.test(reference) ||
        !Number.isSafeInteger(revision) || revision < 1 || !validAnswers(document, false)) {
      return respond(400, { error: 'Progress or sharing consent is missing.' });
    }
    const key = `${reference}.json`;
    const record = { ...reportRecord(document, reference, consent), revision, savedAt: new Date().toISOString() };
    try {
      const store = openStore();
      for (let attempt = 0; attempt < 3; attempt++) {
        const current = await store.getWithMetadata(key, { type: 'json' });
        if (current && current.data.revision >= revision) return respond(200, { saved: true, revision });
        const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
        if ((await store.setJSON(key, record, condition)).modified) return respond(200, { saved: true, revision });
      }
    } catch (error) {
      console.error('Progress save failed', error instanceof Error ? error.name : 'UnknownError');
    }
    return respond(503, { error: 'Progress was not saved. Try again with this tab open.' });
  };
}

export default createProgressHandler();
export const config = {
  path: '/api/save-progress',
  rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
