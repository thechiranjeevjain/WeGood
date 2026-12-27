import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { createReportHandler } from '../netlify/functions/submit-report.mjs';

const origin = 'https://wegood.example';
const reference = 'cad4af93-27b4-4b30-8a8e-8423075c4c5c';
const answers = [{ id: 'routine', question: 'What helps you settle in?', status: 'answered', answer: 'Quiet time' }];
const pdf = '%PDF-1.4\n' + 'synthetic PDF test payload\n'.repeat(8) + '%%EOF\n';

function request({ consent = 'mvp-report-v1', source = origin, document = { nickname: '', answers }, attachment = pdf, extra = false } = {}) {
  const form = new FormData();
  if (consent) form.set('consent', consent);
  form.set('reference', reference);
  form.set('answers', JSON.stringify(document));
  form.set('report', new Blob([attachment], { type: 'application/pdf' }), 'report.pdf');
  if (extra) form.set('privateNote', 'must stay in the browser');
  return new Request(`${origin}/api/submit-report`, { method: 'POST', headers: { Origin: source }, body: form });
}

test('saves the PDF and answers together and deduplicates a retry', async () => {
  const stored = new Map();
  const handler = createReportHandler(() => ({
    async set(key, bytes, options) {
      assert.equal(options.onlyIfNew, true);
      if (stored.has(key)) return { modified: false };
      stored.set(key, bytes);
      return { modified: true };
    },
  }));
  const first = await handler(request({ document: { nickname: '', answers, privateNote: 'excluded' } }));
  assert.equal(first.status, 201);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await first.json(), { reference, saved: true });
  const files = unzipSync(stored.get(`${reference}.zip`));
  const record = JSON.parse(strFromU8(files['answers.json']));
  assert.equal(record.reference, reference);
  assert.equal(record.consent, 'mvp-report-v1');
  assert.deepEqual(record.answers, answers);
  assert.equal(record.privateNote, undefined);
  assert.equal(strFromU8(files['WeGood_Report.pdf']), pdf);
  assert.equal((await handler(request())).status, 200);
  assert.equal(stored.size, 1);
});

test('rejects missing consent, cross-origin requests, extra fields and invalid reports without saving', async () => {
  const handler = createReportHandler(() => assert.fail('No storage access expected'));
  assert.equal((await handler(new Request(`${origin}/api/submit-report`))).status, 405);
  assert.equal((await handler(request({ source: 'https://other.example' }))).status, 403);
  assert.equal((await handler(request({ consent: '' }))).status, 400);
  assert.equal((await handler(request({ extra: true }))).status, 400);
  assert.equal((await handler(request({ document: { nickname: '', answers: [] } }))).status, 400);
  assert.equal((await handler(request({ attachment: 'not a PDF'.repeat(20) }))).status, 400);
});

test('returns a retryable failure when private storage is unavailable', async () => {
  const handler = createReportHandler(() => ({
    set: async () => { throw new Error('storage unavailable'); },
  }));
  const response = await handler(request());
  assert.equal(response.status, 503);
  assert.equal((await response.json()).saved, undefined);
});

test('emails only a newly saved report with email consent', async () => {
  const saved = new Map();
  const deliveries = [];
  const handler = createReportHandler(() => ({
    async set(key, bytes) {
      if (saved.has(key)) return { modified: false };
      saved.set(key, bytes);
      return { modified: true };
    },
  }), (id, attachment) => {
    assert.ok(saved.has(`${id}.zip`));
    deliveries.push({ id, attachment: strFromU8(attachment) });
  });
  assert.equal((await handler(request({ consent: 'mvp-autosave-v2' }))).status, 201);
  assert.equal((await handler(request({ consent: 'mvp-autosave-v2' }))).status, 200);
  assert.deepEqual(deliveries, [{ id: reference, attachment: pdf }]);

  saved.clear();
  assert.equal((await handler(request({ consent: 'mvp-report-v1' }))).status, 201);
  assert.equal(deliveries.length, 1);
});

test('preserves the submitted report when email fails', async () => {
  const handler = createReportHandler(() => ({
    set: async () => ({ modified: true }),
  }), async () => { throw new Error('Email unavailable'); });
  const response = await handler(request({ consent: 'mvp-report-v2' }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { saved: true, reference });
});
