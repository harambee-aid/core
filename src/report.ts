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

const REASON_TEXT: Record<RejectionCode, string> = {
  missing_contact: 'Missing contact',
  invalid_phone: 'Invalid phone number',
  invalid_email: 'Invalid email address',
  missing_verification: 'Missing verification value',
  invalid_verification: 'Invalid verification value',
  invalid_address: 'Invalid wallet address',
  duplicate: 'Duplicate registration',
  invalid_amount: 'Amount could not be set',
};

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

const pipe = (text: string): string => text.replace(/\|/g, '\\|');

export function renderReportMarkdown(report: Report): string {
  const t = report.totals;
  const out: string[] = [
    `# Reconciliation: ${report.name}`,
    '',
    `Created ${report.createdAt.toISOString()}. ${report.submissions} submissions received.`,
    '',
    '| | Count | Amount |',
    '|---|---:|---:|',
    `| Requested | ${t.requested.count} | ${t.requested.amount} |`,
    `| Staged, not yet started | ${t.staged.count} | ${t.staged.amount} |`,
    `| Pending | ${t.pending.count} | ${t.pending.amount} |`,
    `| Paid | ${t.paid.count} | ${t.paid.amount} |`,
    `| Failed | ${t.failed.count} | ${t.failed.amount} |`,
    `| Canceled | ${t.canceled.count} | ${t.canceled.amount} |`,
    '',
  ];

  const rejected = report.rows.filter((r) => r.status === 'rejected');
  out.push(`## Rejected (${rejected.length})`, '');
  if (rejected.length === 0) {
    out.push('None.', '');
  } else {
    out.push('| Reason | Count |', '|---|---:|');
    for (const code of REJECTION_CODES) {
      if (report.rejected[code] > 0) out.push(`| ${REASON_TEXT[code]} | ${report.rejected[code]} |`);
    }
    out.push('', '| Submission | Reason | Detail |', '|---|---|---|');
    for (const r of rejected) {
      const reason = REASON_TEXT[r.reason as RejectionCode];
      out.push(`| ${pipe(r.submissionId)} | ${reason} | ${pipe(r.detail ?? '')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}
