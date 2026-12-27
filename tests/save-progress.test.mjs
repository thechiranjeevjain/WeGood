import assert from 'node:assert/strict';
import test from 'node:test';
import { createProgressHandler } from '../netlify/functions/save-progress.mjs';

const origin = 'https://wegood.example';
const reference = 'cad4af93-27b4-4b30-8a8e-8423075c4c5c';
const document = {
  nickname: '',
  privateNote: 'keep local',
  answers: [{ id: 'routine', question: 'What helps you settle in?', status: 'answered', answer: 'Quiet time' }],
};

function request(overrides = {}) {
  return new Request(origin + '/api/save-progress', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ consent: 'mvp-autosave-v1', reference, revision: 1, document, ...overrides }),
  });
}

test('saves partial progress under the report reference and rejects out-of-order writes', async () => {
  const store = new Map();
  const handler = createProgressHandler(() => ({
    async getWithMetadata(key) { return store.get(key); },
    async setJSON(key, value, options) {
      const current = store.get(key);
      assert.ok(current ? options.onlyIfMatch === current.etag : options.onlyIfNew);
      store.set(key, { data: value, etag: String(value.revision) });
      return { modified: true };
    },
  }));
  assert.equal((await handler(request())).status, 200);
  assert.equal((await handler(request({ revision: 3 }))).status, 200);
  assert.equal((await handler(request({ revision: 2 }))).status, 200);
  const saved = store.get(`${reference}.json`).data;
  assert.equal(saved.revision, 3);
  assert.equal(saved.privateNote, undefined);
  assert.deepEqual(saved.answers, document.answers);
});

test('rejects missing consent and public reads before accessing storage', async () => {
  const handler = createProgressHandler(() => assert.fail('Unexpected storage access'));
  assert.equal((await handler(request({ consent: '' }))).status, 400);
  assert.equal((await handler(request({ revision: -1 }))).status, 400);
  assert.equal((await handler(new Request(origin + '/api/save-progress'))).status, 405);
});
