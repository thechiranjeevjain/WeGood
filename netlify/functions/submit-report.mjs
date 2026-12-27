import { getStore } from '@netlify/blobs';
import { strToU8, zipSync } from 'fflate';
import { automaticConsent, manualConsent, maxAnswersBytes, permitsEmail, reportRecord, reportReference, respond, validAnswers } from '../report-data.mjs';
import { createReportEmailer } from '../report-email.mjs';

const storeName = 'wegood-reports';
const maxRequestBytes = 4_000_000;
const fieldNames = new Set(['consent', 'reference', 'answers', 'report']);

export function createReportHandler(openStore = () => getStore(storeName), emailReport = createReportEmailer()) {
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
    const consent = fields.get('consent');
    if ([...fields.keys()].length !== fieldNames.size ||
        [...fieldNames].some(name => fields.getAll(name).length !== 1) ||
        (consent !== manualConsent && consent !== automaticConsent && !permitsEmail(consent))) {
      return respond(400, { error: 'Confirm that you want to share your answers and PDF.' });
    }

    const reference = fields.get('reference');
    const rawAnswers = fields.get('answers');
    const pdf = fields.get('report');
    if (typeof reference !== 'string' || !reportReference.test(reference) ||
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
    const record = { ...reportRecord(document, reference, consent), submittedAt };
    let result;
    let pdfBytes;
    try {
      pdfBytes = new Uint8Array(await pdf.arrayBuffer());
      const archive = zipSync({
        'answers.json': strToU8(JSON.stringify(record, null, 2)),
        'WeGood_Report.pdf': pdfBytes,
      }, { level: 3 });
      result = await openStore().set(`${reference}.zip`, archive, {
        onlyIfNew: true,
        metadata: { submittedAt },
      });
    } catch (error) {
      console.error('Report save failed', error instanceof Error ? error.name : 'UnknownError');
      return respond(503, { error: 'Your report could not be saved right now. Try again with this tab open.' });
    }
    if (result.modified && permitsEmail(consent)) {
      try {
        await emailReport(reference, pdfBytes);
      } catch {
        console.warn('Report email status could not be recorded');
      }
    }
    return respond(result.modified ? 201 : 200, { reference, saved: true });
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
