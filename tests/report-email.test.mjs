import assert from 'node:assert/strict';
import test from 'node:test';
import { createReportEmailer } from '../netlify/report-email.mjs';

test('sends the PDF only to the configured inbox and retries temporary failures', async () => {
  const calls = [];
  const receipts = [];
  const env = {
    RESEND_API_KEY: 'synthetic-key',
    WEGOOD_REPORT_EMAIL_FROM: 'We Good? <reports@example.com>',
    WEGOOD_REPORT_EMAIL_TO: 'owner@example.com',
  };
  const email = createReportEmailer({
    env,
    wait: async () => {},
    request: async (url, options) => {
      calls.push({ url, options });
      return calls.length === 1 ? Response.json({}, { status: 429 }) : Response.json({ id: 'synthetic-receipt' });
    },
    openStore: () => ({ setJSON: (key, value) => receipts.push({ key, value }) }),
  });
  await email('synthetic-reference', Buffer.from('example PDF bytes'));
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].options.headers['Idempotency-Key'], 'wegood-report/synthetic-reference');
  assert.equal(calls[0].options.body, calls[1].options.body);
  const body = JSON.parse(calls[0].options.body);
  assert.deepEqual(body.to, ['owner@example.com']);
  assert.equal(body.attachments[0].filename, 'WeGood_Report.pdf');
  assert.equal(Buffer.from(body.attachments[0].content, 'base64').toString(), 'example PDF bytes');
  assert.equal(receipts[0].key, 'synthetic-reference.json');
  assert.equal(receipts[0].value.status, 'accepted');
});

test('does not attempt to send with missing email configuration', async () => {
  const email = createReportEmailer({
    env: {},
    request: () => assert.fail('Unexpected request'),
    openStore: () => assert.fail('Unexpected storage access'),
  });
  await email('synthetic-reference', Buffer.from('example PDF bytes'));
});
