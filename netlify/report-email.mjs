import { getStore } from '@netlify/blobs';

const retryableStatus = status => status === 429 || status >= 500;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createReportEmailer({
  env = process.env,
  request = fetch,
  openStore = () => getStore('wegood-email-status'),
  wait = delay,
} = {}) {
  return async function emailReport(reference, pdf) {
    const key = env.RESEND_API_KEY?.trim();
    const from = env.WEGOOD_REPORT_EMAIL_FROM?.trim();
    const to = env.WEGOOD_REPORT_EMAIL_TO?.trim();
    if (!key || !from || !to || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return;

    const body = JSON.stringify({
      from,
      to: [to],
      subject: 'New We Good? reflection report',
      text: `A tester agreed to share this completed reflection. The PDF is attached.\n\nReference: ${reference}\n\nPlease keep the report private.`,
      attachments: [{ filename: 'WeGood_Report.pdf', content: Buffer.from(pdf).toString('base64') }],
    });
    let outcome = { status: 'failed', reason: 'network' };
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await request('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `wegood-report/${reference}`,
          },
          body,
          signal: AbortSignal.timeout(4000),
          redirect: 'error',
        });
        if (response.ok) {
          const result = await response.json();
          if (!result.id) throw new Error('Missing delivery receipt');
          outcome = { status: 'accepted', providerId: result.id };
          break;
        }
        outcome = { status: 'failed', reason: `http-${response.status}` };
        if (!retryableStatus(response.status)) break;
      } catch {
        outcome = { status: 'failed', reason: 'network' };
      }
      if (attempt < 2) await wait(250 * (attempt + 1));
    }

    await openStore().setJSON(`${reference}.json`, { ...outcome, updatedAt: new Date().toISOString() });
    if (outcome.status === 'failed') console.warn('Report email could not be sent', outcome.reason);
  };
}
