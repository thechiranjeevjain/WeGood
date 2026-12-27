export const manualConsent = 'mvp-report-v1';
export const automaticConsent = 'mvp-autosave-v1';
export const manualEmailConsent = 'mvp-report-v2';
export const automaticEmailConsent = 'mvp-autosave-v2';
export const permitsEmail = consent => consent === manualEmailConsent || consent === automaticEmailConsent;
export const maxAnswersBytes = 650_000;
export const reportReference = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const statuses = new Set(['answered', 'skipped', 'unanswered']);

export function respond(status, body) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export function validAnswers(document, requireAnswer = true) {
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
  return answered || !requireAnswer;
}

export function reportRecord(document, reference, consent) {
  const answers = document.answers.map(({ id, question, status, answer }) => ({ id, question, status, answer }));
  return { reference, consent, nickname: document.nickname, answers };
}
