import { describe, expect, it } from 'vitest';
import { buildBatch } from '../src/batch.js';
import {
  buildReport,
  renderReportCsv,
  renderReportHtml,
  renderReportJson,
  renderReportMarkdown,
  type PaymentOutcome,
} from '../src/report.js';
import type { Batch, Submission } from '../src/types.js';

const now = new Date('2026-12-01T10:00:00Z');

function sub(id: string, minute: number, fields: Record<string, unknown>): Submission {
  return { id, submittedAt: new Date(Date.UTC(2026, 10, 2, 8, minute)), fields };
}

const batch: Batch = buildBatch(
  [
    sub('s1', 1, { name: 'Amina Okoye', phone: '+254712345671', hh: '1' }),
    sub('s2', 2, { name: 'Brian Okoye', phone: '+254712345672', hh: '2' }),
    sub('s3', 3, { name: 'Chidi Eze', phone: '+254712345673', hh: '3' }),
    sub('s4', 4, { name: 'Dara Eze', phone: '+254712345674', hh: '4' }),
    sub('s5', 5, { name: 'Bad, "Phone"', phone: 'call me', hh: '1' }),
    sub('s6', 6, { name: 'Amina Again', phone: '+254712345671', hh: '1' }),
  ],
  {
    name: 'Dec payout',
    mapping: { name: 'name', phone: 'phone', householdSize: 'hh' },
    validation: { contact: 'PHONE_NUMBER', now },
    amount: { rule: { type: 'per_household', perMember: '10.10' } },
    now,
  },
);

const outcomes: PaymentOutcome[] = [
  { submissionId: 's1', status: 'PAID' },
  { submissionId: 's2', status: 'PAID' },
  { submissionId: 's3', status: 'FAILED' },
];

describe('buildReport', () => {
  it('counts a batch that has only been staged', () => {
    const r = buildReport(batch);
    expect(r.submissions).toBe(6);
    expect(r.totals.requested).toEqual({ count: 4, amount: '101.00' });
    expect(r.totals.staged).toEqual({ count: 4, amount: '101.00' });
    expect(r.totals.paid).toEqual({ count: 0, amount: '0.00' });
  });

  it('splits the money by payment outcome', () => {
    const r = buildReport(batch, outcomes);
    expect(r.totals.paid).toEqual({ count: 2, amount: '30.30' });
    expect(r.totals.failed).toEqual({ count: 1, amount: '30.30' });
    expect(r.totals.staged).toEqual({ count: 1, amount: '40.40' });
    expect(r.totals.requested.amount).toBe('101.00');
  });

  it('counts rejections by reason, with zeros filled in', () => {
    const r = buildReport(batch);
    expect(r.rejected.invalid_phone).toBe(1);
    expect(r.rejected.duplicate).toBe(1);
    expect(r.rejected.missing_contact).toBe(0);
  });

  it('lists transfers first, then rejections, with reasons', () => {
    const rows = buildReport(batch, outcomes).rows;
    expect(rows.map((r) => `${r.submissionId}:${r.status}`)).toEqual([
      's1:paid',
      's2:paid',
      's3:failed',
      's4:staged',
      's5:rejected',
      's6:rejected',
    ]);
    expect(rows[5]).toMatchObject({ reason: 'duplicate', detail: 'same phone as s1' });
  });

  it('takes the last outcome when a submission has several', () => {
    const r = buildReport(batch, [
      { submissionId: 's1', status: 'PENDING' },
      { submissionId: 's1', status: 'PAID' },
    ]);
    expect(r.totals.paid.count).toBe(1);
    expect(r.totals.pending.count).toBe(0);
  });

  it('refuses an outcome from another batch', () => {
    expect(() => buildReport(batch, [{ submissionId: 'zz', status: 'PAID' }])).toThrow(
      /not in this batch/,
    );
    expect(() => buildReport(batch, [{ submissionId: 's5', status: 'PAID' }])).toThrow(
      /not in this batch/,
    );
  });

  it('never carries names, phones or other personal data', () => {
    const text = JSON.stringify(buildReport(batch, outcomes)) + renderReportCsv(buildReport(batch));
    for (const secret of ['Amina', 'Okoye', 'Eze', '254712345671', 'call me']) {
      expect(text).not.toContain(secret);
    }
  });
});

describe('renderReportCsv', () => {
  it.each(['=2+2', '+SUM(1)', '-12', '@SUM(1)'])('writes formula-leading values as text: %s', (value) => {
    const report = buildReport({
      name: 'synthetic', createdAt: now, transfers: [],
      rejections: [{ submissionId: value, code: 'duplicate', detail: value }],
    });
    expect(renderReportCsv(report)).toBe(
      `submission_id,status,amount,reason,detail\n'${value},rejected,,duplicate,'${value}\n`,
    );
    expect(report.rows[0]?.submissionId).toBe(value);
    expect(report.rows[0]?.detail).toBe(value);
  });

  it.each(['101', 'p7', 'plain=2+2', "'already-text"])('leaves ordinary values unchanged: %s', (id) => {
    const report = buildReport({
      name: 'synthetic', createdAt: now, transfers: [],
      rejections: [{ submissionId: id, code: 'duplicate' }],
    });
    expect(renderReportCsv(report)).toContain(`\n${id},rejected,,duplicate,\n`);
  });

  it('neutralizes formulas before escaping quotes, commas, and line breaks', () => {
    const report = buildReport({
      name: 'synthetic', createdAt: now, transfers: [],
      rejections: [{ submissionId: '=HYPERLINK("https://example.org","test")', code: 'duplicate', detail: '+line\nbreak' }],
    });
    expect(renderReportCsv(report)).toBe(
      'submission_id,status,amount,reason,detail\n' +
      '"\'=HYPERLINK(""https://example.org"",""test"")",rejected,,duplicate,"\'+line\nbreak"\n',
    );
  });

  it('writes a header and one line per row', () => {
    const csv = renderReportCsv(buildReport(batch, outcomes));
    const lines = csv.trimEnd().split('\n');
    expect(lines[0]).toBe('submission_id,status,amount,reason,detail');
    expect(lines).toHaveLength(7);
    expect(lines[1]).toBe('s1,paid,10.10,,');
    expect(lines[6]).toBe('s6,rejected,,duplicate,same phone as s1');
    expect(csv.endsWith('\n')).toBe(true);
  });

  it('quotes fields that need it', () => {
    const odd: Batch = {
      name: 'x',
      createdAt: now,
      transfers: [],
      rejections: [{ submissionId: 'a,"b"', code: 'duplicate', detail: 'line\nbreak' }],
    };
    expect(renderReportCsv(buildReport(odd))).toContain('"a,""b""",rejected,,duplicate,"line\nbreak"');
  });
});

describe('renderReportMarkdown', () => {
  it('shows the totals and the rejections', () => {
    const md = renderReportMarkdown(buildReport(batch, outcomes));
    expect(md).toContain('# Reconciliation: Dec payout');
    expect(md).toContain('| Requested | 4 | 101.00 |');
    expect(md).toContain('| Paid | 2 | 30.30 |');
    expect(md).toContain('| Invalid phone number | 1 |');
    expect(md).toContain('| s6 | Duplicate registration | same phone as s1 |');
    expect(md).not.toContain('\u2014');
  });

  it('says so when nothing was rejected', () => {
    const clean: Batch = { name: 'x', createdAt: now, transfers: [], rejections: [] };
    expect(renderReportMarkdown(buildReport(clean))).toContain('None.');
  });

  it('translates headings and reason labels into the requested locale', () => {
    const md = renderReportMarkdown(buildReport(batch, outcomes), { locale: 'fr' });
    expect(md).toContain('# Réconciliation: Dec payout');
    expect(md).toContain('Numéro de téléphone invalide');
    expect(md).toContain('Inscription en double');
  });

  it('defaults to English when no locale is given', () => {
    const md = renderReportMarkdown(buildReport(batch, outcomes), {});
    expect(md).toContain('# Reconciliation');
  });
});

describe('renderReportJson', () => {
  it('serializes createdAt as an ISO string', () => {
    const json = JSON.parse(renderReportJson(buildReport(batch, outcomes))) as Record<string, unknown>;
    expect(typeof json['createdAt']).toBe('string');
    expect(json['name']).toBe('Dec payout');
  });

  it('round-trips row data', () => {
    const json = JSON.parse(renderReportJson(buildReport(batch, outcomes))) as { rows: unknown[] };
    expect(json.rows.length).toBeGreaterThan(0);
  });
});

describe('renderReportHtml', () => {
  it('produces valid html with the report name in the title', () => {
    const html = renderReportHtml(buildReport(batch, outcomes));
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Dec payout');
    expect(html).toContain('<table>');
  });

  it('escapes special characters in names and ids', () => {
    const special: Batch = {
      name: 'Q4 <test> & "run"',
      createdAt: now,
      transfers: [],
      rejections: [],
    };
    const html = renderReportHtml(buildReport(special));
    expect(html).not.toContain('<test>');
    expect(html).toContain('&lt;test&gt;');
  });

  it('translates labels when a locale is given', () => {
    const html = renderReportHtml(buildReport(batch, outcomes), { locale: 'fr' });
    expect(html).toContain('Réconciliation');
    expect(html).toContain('lang="fr"');
  });
});
