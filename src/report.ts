import { sumAmounts } from './amounts.js';
import { REJECTION_CODES, type Batch, type RejectionCode } from './types.js';

export type PaymentStatus = 'PAID' | 'FAILED' | 'PENDING' | 'CANCELED';

export interface PaymentOutcome {
  submissionId: string;
  status: PaymentStatus;
}

export type RowStatus = 'rejected' | 'staged' | 'paid' | 'failed' | 'pending' | 'canceled';

export interface ReportRow {
  submissionId: string;
  status: RowStatus;
  amount?: string;
  reason?: RejectionCode;
  detail?: string;
}

export interface Total {
  count: number;
  amount: string;
}

export interface Report {
  name: string;
  createdAt: Date;
  submissions: number;
  rejected: Record<RejectionCode, number>;
  totals: {
    requested: Total;
    staged: Total;
    paid: Total;
    failed: Total;
    pending: Total;
    canceled: Total;
  };
  rows: ReportRow[];
}

const ROW_FOR: Record<PaymentStatus, RowStatus> = {
  PAID: 'paid',
  FAILED: 'failed',
  PENDING: 'pending',
  CANCELED: 'canceled',
};

// rows hold submission ids and amounts only. names, phones and ids stay out so
// a report can go to a donor as it is
export function buildReport(
  batch: Batch,
  outcomes: readonly PaymentOutcome[] = [],
  precision = 2,
): Report {
  const known = new Set(batch.transfers.map((t) => t.beneficiary.submissionId));
  const outcome = new Map<string, PaymentStatus>();
  for (const o of outcomes) {
    if (!known.has(o.submissionId)) {
      throw new RangeError(`payment outcome for ${o.submissionId}, which is not in this batch`);
    }
    outcome.set(o.submissionId, o.status);
  }

  const rows: ReportRow[] = batch.transfers.map((t) => {
    const id = t.beneficiary.submissionId;
    const status = outcome.get(id);
    return { submissionId: id, status: status ? ROW_FOR[status] : 'staged', amount: t.amount };
  });

  const rejected = Object.fromEntries(REJECTION_CODES.map((c) => [c, 0])) as Record<
    RejectionCode,
    number
  >;
  for (const r of batch.rejections) {
    rejected[r.code] += 1;
    const row: ReportRow = { submissionId: r.submissionId, status: 'rejected', reason: r.code };
    if (r.detail !== undefined) row.detail = r.detail;
    rows.push(row);
  }

  const total = (...statuses: RowStatus[]): Total => {
    const amounts = rows
      .filter((r) => statuses.includes(r.status) && r.amount !== undefined)
      .map((r) => r.amount as string);
    return { count: amounts.length, amount: sumAmounts(amounts, precision) };
  };

  return {
    name: batch.name,
    createdAt: batch.createdAt,
    submissions: batch.transfers.length + batch.rejections.length,
    rejected,
    totals: {
      requested: total('staged', 'paid', 'failed', 'pending', 'canceled'),
      staged: total('staged'),
      paid: total('paid'),
      failed: total('failed'),
      pending: total('pending'),
      canceled: total('canceled'),
    },
    rows,
  };
}

function csvField(value: string): string {
  // Treat every formula-leading value as text, including numeric-looking
  // ids such as -12: identifiers must not be interpreted as expressions.
  if (/^[=+\-@]/.test(value)) value = `'${value}`;
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function renderReportCsv(report: Report): string {
  const lines = ['submission_id,status,amount,reason,detail'];
  for (const r of report.rows) {
    lines.push(
      [r.submissionId, r.status, r.amount ?? '', r.reason ?? '', r.detail ?? '']
        .map(csvField)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export const SUPPORTED_LOCALES = ['en', 'fr', 'sw', 'ar', 'pt'] as const;
export type ReportLocale = (typeof SUPPORTED_LOCALES)[number];

interface LocaleStrings {
  reconciliation: string;
  submissionsReceived: (n: number) => string;
  count: string;
  amount: string;
  requested: string;
  staged: string;
  pending: string;
  paid: string;
  failed: string;
  canceled: string;
  rejectedHeading: (n: number) => string;
  none: string;
  reason: string;
  submission: string;
  detail: string;
  reasons: Record<RejectionCode, string>;
}

const STRINGS: Record<ReportLocale, LocaleStrings> = {
  en: {
    reconciliation: 'Reconciliation',
    submissionsReceived: (n) => `${n} submissions received.`,
    count: 'Count',
    amount: 'Amount',
    requested: 'Requested',
    staged: 'Staged, not yet started',
    pending: 'Pending',
    paid: 'Paid',
    failed: 'Failed',
    canceled: 'Canceled',
    rejectedHeading: (n) => `Rejected (${n})`,
    none: 'None.',
    reason: 'Reason',
    submission: 'Submission',
    detail: 'Detail',
    reasons: {
      missing_contact: 'Missing contact',
      invalid_phone: 'Invalid phone number',
      invalid_email: 'Invalid email address',
      missing_verification: 'Missing verification value',
      invalid_verification: 'Invalid verification value',
      duplicate: 'Duplicate registration',
      invalid_amount: 'Amount could not be set',
    },
  },
  fr: {
    reconciliation: 'Réconciliation',
    submissionsReceived: (n) => `${n} soumissions reçues.`,
    count: 'Nombre',
    amount: 'Montant',
    requested: 'Demandé',
    staged: 'En attente de démarrage',
    pending: 'En cours',
    paid: 'Payé',
    failed: 'Échoué',
    canceled: 'Annulé',
    rejectedHeading: (n) => `Rejeté (${n})`,
    none: 'Aucun.',
    reason: 'Raison',
    submission: 'Soumission',
    detail: 'Détail',
    reasons: {
      missing_contact: 'Contact manquant',
      invalid_phone: 'Numéro de téléphone invalide',
      invalid_email: 'Adresse email invalide',
      missing_verification: 'Valeur de vérification manquante',
      invalid_verification: 'Valeur de vérification invalide',
      duplicate: 'Inscription en double',
      invalid_amount: 'Montant non défini',
    },
  },
  sw: {
    reconciliation: 'Upatanisho',
    submissionsReceived: (n) => `Maombi ${n} yamepokelewa.`,
    count: 'Idadi',
    amount: 'Kiasi',
    requested: 'Iliyoombwa',
    staged: 'Imewekwa, bado haijaanza',
    pending: 'Inasubiri',
    paid: 'Imelipwa',
    failed: 'Imeshindwa',
    canceled: 'Imefutwa',
    rejectedHeading: (n) => `Iliyokataliwa (${n})`,
    none: 'Hakuna.',
    reason: 'Sababu',
    submission: 'Ombi',
    detail: 'Maelezo',
    reasons: {
      missing_contact: 'Mawasiliano yanakosekana',
      invalid_phone: 'Nambari ya simu si sahihi',
      invalid_email: 'Anwani ya barua pepe si sahihi',
      missing_verification: 'Thamani ya uthibitisho inakosekana',
      invalid_verification: 'Thamani ya uthibitisho si sahihi',
      duplicate: 'Usajili uliopo tayari',
      invalid_amount: 'Kiasi hakikuweza kuwekwa',
    },
  },
  ar: {
    reconciliation: 'تسوية',
    submissionsReceived: (n) => `تم استلام ${n} طلبات.`,
    count: 'العدد',
    amount: 'المبلغ',
    requested: 'المطلوب',
    staged: 'مرحلي، لم يبدأ بعد',
    pending: 'قيد الانتظار',
    paid: 'مدفوع',
    failed: 'فشل',
    canceled: 'ملغى',
    rejectedHeading: (n) => `مرفوض (${n})`,
    none: 'لا شيء.',
    reason: 'السبب',
    submission: 'الطلب',
    detail: 'التفاصيل',
    reasons: {
      missing_contact: 'معلومات الاتصال مفقودة',
      invalid_phone: 'رقم الهاتف غير صالح',
      invalid_email: 'عنوان البريد الإلكتروني غير صالح',
      missing_verification: 'قيمة التحقق مفقودة',
      invalid_verification: 'قيمة التحقق غير صالحة',
      duplicate: 'تسجيل مكرر',
      invalid_amount: 'تعذر تحديد المبلغ',
    },
  },
  pt: {
    reconciliation: 'Reconciliação',
    submissionsReceived: (n) => `${n} submissões recebidas.`,
    count: 'Contagem',
    amount: 'Valor',
    requested: 'Solicitado',
    staged: 'Em fila, ainda não iniciado',
    pending: 'Pendente',
    paid: 'Pago',
    failed: 'Falhou',
    canceled: 'Cancelado',
    rejectedHeading: (n) => `Rejeitado (${n})`,
    none: 'Nenhum.',
    reason: 'Motivo',
    submission: 'Submissão',
    detail: 'Detalhe',
    reasons: {
      missing_contact: 'Contacto em falta',
      invalid_phone: 'Número de telefone inválido',
      invalid_email: 'Endereço de email inválido',
      missing_verification: 'Valor de verificação em falta',
      invalid_verification: 'Valor de verificação inválido',
      duplicate: 'Registo duplicado',
      invalid_amount: 'Não foi possível definir o valor',
    },
  },
};

export interface RenderMarkdownOptions {
  locale?: ReportLocale;
}

const pipe = (text: string): string => text.replace(/\|/g, '\\|');

export function renderReportMarkdown(report: Report, opts: RenderMarkdownOptions = {}): string {
  const s = STRINGS[opts.locale ?? 'en'];
  const t = report.totals;
  const out: string[] = [
    `# ${s.reconciliation}: ${report.name}`,
    '',
    `Created ${report.createdAt.toISOString()}. ${s.submissionsReceived(report.submissions)}`,
    '',
    `| | ${s.count} | ${s.amount} |`,
    '|---|---:|---:|',
    `| ${s.requested} | ${t.requested.count} | ${t.requested.amount} |`,
    `| ${s.staged} | ${t.staged.count} | ${t.staged.amount} |`,
    `| ${s.pending} | ${t.pending.count} | ${t.pending.amount} |`,
    `| ${s.paid} | ${t.paid.count} | ${t.paid.amount} |`,
    `| ${s.failed} | ${t.failed.count} | ${t.failed.amount} |`,
    `| ${s.canceled} | ${t.canceled.count} | ${t.canceled.amount} |`,
    '',
  ];

  const rejected = report.rows.filter((r) => r.status === 'rejected');
  out.push(`## ${s.rejectedHeading(rejected.length)}`, '');
  if (rejected.length === 0) {
    out.push(s.none, '');
  } else {
    out.push(`| ${s.reason} | ${s.count} |`, '|---|---:|');
    for (const code of REJECTION_CODES) {
      if (report.rejected[code] > 0) out.push(`| ${s.reasons[code]} | ${report.rejected[code]} |`);
    }
    out.push('', `| ${s.submission} | ${s.reason} | ${s.detail} |`, '|---|---|---|');
    for (const r of rejected) {
      const reason = s.reasons[r.reason as RejectionCode];
      out.push(`| ${pipe(r.submissionId)} | ${reason} | ${pipe(r.detail ?? '')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

// JSON representation: same shape as Report but createdAt is an ISO string
export interface ReportJson {
  name: string;
  createdAt: string;
  submissions: number;
  rejected: Record<RejectionCode, number>;
  totals: Report['totals'];
  rows: ReportRow[];
}

export function renderReportJson(report: Report): string {
  const out: ReportJson = {
    name: report.name,
    createdAt: report.createdAt.toISOString(),
    submissions: report.submissions,
    rejected: report.rejected,
    totals: report.totals,
    rows: report.rows,
  };
  return JSON.stringify(out, null, 2);
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// printable HTML summary; self-contained with inline styles so it can be
// attached as a file and opened in any browser
export function renderReportHtml(report: Report, opts: RenderMarkdownOptions = {}): string {
  const s = STRINGS[opts.locale ?? 'en'];
  const t = report.totals;

  const totalRow = (label: string, total: Total): string =>
    `<tr><td>${esc(label)}</td><td class="n">${total.count}</td><td class="n">${esc(total.amount)}</td></tr>`;

  const rejected = report.rows.filter((r) => r.status === 'rejected');

  const rejectedRows = rejected
    .map(
      (r) =>
        `<tr><td>${esc(r.submissionId)}</td><td>${esc(s.reasons[r.reason as RejectionCode])}</td><td>${esc(r.detail ?? '')}</td></tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${opts.locale ?? 'en'}">
<head>
<meta charset="utf-8">
<title>${esc(s.reconciliation)}: ${esc(report.name)}</title>
<style>
  body { font-family: sans-serif; max-width: 900px; margin: 2rem auto; color: #222; }
  h1 { font-size: 1.4rem; }
  h2 { font-size: 1.1rem; margin-top: 2rem; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 1rem; }
  th, td { border: 1px solid #ccc; padding: 0.4rem 0.6rem; text-align: left; }
  th { background: #f4f4f4; }
  .n { text-align: right; }
  p.meta { color: #555; font-size: 0.9rem; }
</style>
</head>
<body>
<h1>${esc(s.reconciliation)}: ${esc(report.name)}</h1>
<p class="meta">Created ${esc(report.createdAt.toISOString())}. ${esc(s.submissionsReceived(report.submissions))}</p>
<table>
<thead><tr><th></th><th class="n">${esc(s.count)}</th><th class="n">${esc(s.amount)}</th></tr></thead>
<tbody>
${totalRow(s.requested, t.requested)}
${totalRow(s.staged, t.staged)}
${totalRow(s.pending, t.pending)}
${totalRow(s.paid, t.paid)}
${totalRow(s.failed, t.failed)}
${totalRow(s.canceled, t.canceled)}
</tbody>
</table>
<h2>${esc(s.rejectedHeading(rejected.length))}</h2>
${
  rejected.length === 0
    ? `<p>${esc(s.none)}</p>`
    : `<table>
<thead><tr><th>${esc(s.submission)}</th><th>${esc(s.reason)}</th><th>${esc(s.detail)}</th></tr></thead>
<tbody>
${rejectedRows}
</tbody>
</table>`
}
</body>
</html>
`;
}
