import { getStore } from '@netlify/blobs';
import { strToU8, zipSync } from 'fflate';

const storeName = 'wegood-reports';
const consentVersion = 'mvp-report-v1';
const maxRequestBytes = 4_000_000;
const maxAnswersBytes = 650_000;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const statuses = new Set(['answered', 'skipped', 'unanswered']);
const fieldNames = new Set(['consent', 'reference', 'answers', 'report']);

function respond(status, body) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function validAnswers(document) {
  if (!document || typeof document.nickname !== 'string' || document.nickname.length > 40 ||
      !Array.isArray(document.answers) || document.answers.length < 1 || document.answers.length > 95) {
    return false;
  }
  const ids = new Set();
  let answered = false;
  for (const item of document.answers) {
    if (!item || typeof item.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(item.id) ||
        ids.has(item.id) || typeof item.question !== 'string' || !item.question.trim() ||
        item.question.length > 1000 || typeof item.answer !== 'string' ||
        !item.answer.trim() || item.answer.length > 5000 || !statuses.has(item.status)) {
      return false;
    }
    ids.add(item.id);
    answered ||= item.status === 'answered';
  }
  return answered;
}

export function createReportHandler(openStore = () => getStore(storeName)) {
  return async function submitReport(request) {
    if (request.method !== 'POST') return respond(405, { error: 'Use POST.' });
    if (request.headers.get('Origin') !== new URL(request.url).origin) {
      return respond(403, { error: 'Open the site directly to send a report.' });
    }
    if (!request.headers.get('Content-Type')?.startsWith('multipart/form-data;')) {
      return respond(415, { error: 'Use the report form to send a PDF and answers.' });
    }
    if (Number(request.headers.get('Content-Length')) > maxRequestBytes) {
      return respond(413, { error: 'This report is too large to send. You can still download it.' });
    }

    let fields;
    try {
      fields = await request.formData();
    } catch {
      return respond(400, { error: 'The report could not be read. Please try again.' });
    }
    if ([...fields.keys()].length !== fieldNames.size ||
        [...fieldNames].some(name => fields.getAll(name).length !== 1) ||
        fields.get('consent') !== consentVersion) {
      return respond(400, { error: 'Confirm that you want to share your answers and PDF.' });
    }

    const reference = fields.get('reference');
    const rawAnswers = fields.get('answers');
    const pdf = fields.get('report');
    if (typeof reference !== 'string' || !uuidV4.test(reference) ||
        typeof rawAnswers !== 'string' || !(pdf instanceof File) ||
        pdf.type !== 'application/pdf' || pdf.size < 100) {
      return respond(400, { error: 'The report is missing answers or a PDF.' });
    }
    const answersBytes = Buffer.byteLength(rawAnswers);
    if (answersBytes > maxAnswersBytes || answersBytes + pdf.size > maxRequestBytes) {
      return respond(413, { error: 'This report is too large to send. You can still download it.' });
    }
    if (!(await pdf.slice(0, 8).text()).startsWith('%PDF-') || !(await pdf.slice(-32).text()).trimEnd().endsWith('%%EOF')) {
      return respond(400, { error: 'The PDF could not be read. Please try again.' });
    }

    let document;
    try {
      document = JSON.parse(rawAnswers);
    } catch {
      return respond(400, { error: 'The answers could not be read. Please try again.' });
    }
    if (!validAnswers(document)) {
      return respond(400, { error: 'The report needs at least one valid answer.' });
    }
    const submittedAt = new Date().toISOString();
    const answers = document.answers.map(({ id, question, status, answer }) => ({ id, question, status, answer }));
    const record = { reference, submittedAt, consent: consentVersion, nickname: document.nickname, answers };
    try {
      const archive = zipSync({
        'answers.json': strToU8(JSON.stringify(record, null, 2)),
        'WeGood_Report.pdf': new Uint8Array(await pdf.arrayBuffer()),
      }, { level: 3 });
      const result = await openStore().set(`${reference}.zip`, archive, {
        onlyIfNew: true,
        metadata: { submittedAt },
      });
      return respond(result.modified ? 201 : 200, { reference, saved: true });
    } catch (error) {
      console.error('Report save failed', error instanceof Error ? error.name : 'UnknownError');
      return respond(503, { error: 'Your report could not be saved right now. Try again with this tab open.' });
    }
  };
}

export default createReportHandler();

export const config = {
  path: '/api/submit-report',
  rateLimit: {
    windowLimit: 8,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
