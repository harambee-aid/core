import type { Beneficiary, Submission } from './types.js';

export interface FieldMapping {
  name?: string | string[];
  phone?: string;
  email?: string;
  nationalId?: string;
  householdSize?: string;
  verification?: string;
  walletAddress?: string;
  walletAddressMemo?: string;
}

const INDEXED = /^(.+?)\[(\d+)\](?:\/(.+))?$/;

// kobo keeps group paths as literal keys, so "group/question" is one key.
// repeat groups are arrays, reached with "members[0]/name"
export function resolvePath(fields: Record<string, unknown>, path: string): unknown {
  if (path in fields) return fields[path];

  const match = INDEXED.exec(path);
  if (!match) return undefined;

  const [, base, index, rest] = match;
  const list = fields[base!];
  if (!Array.isArray(list)) return undefined;

  const item: unknown = list[Number(index)];
  if (rest === undefined) return item;
  if (typeof item !== 'object' || item === null) return undefined;

  const record = item as Record<string, unknown>;
  return record[`${base}/${rest}`] ?? record[rest];
}

function asText(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function asCount(value: unknown): number | undefined {
  const text = asText(value);
  if (!text || !/^\d+$/.test(text)) return undefined;
  const n = Number(text);
  return n > 0 ? n : undefined;
}

export function mapSubmission(submission: Submission, mapping: FieldMapping): Beneficiary {
  const read = (path: string | undefined): unknown =>
    path === undefined ? undefined : resolvePath(submission.fields, path);

  const out: Beneficiary = { submissionId: submission.id };

  const namePaths = Array.isArray(mapping.name) ? mapping.name : [mapping.name];
  const name = namePaths.reduce<string | undefined>((found, p) => found ?? asText(read(p)), undefined);
  if (name) out.name = name;
  const phone = asText(read(mapping.phone));
  if (phone) out.phone = phone;
  const email = asText(read(mapping.email));
  if (email) out.email = email;
  const nationalId = asText(read(mapping.nationalId));
  if (nationalId) out.nationalId = nationalId;
  const verification = asText(read(mapping.verification));
  if (verification) out.verification = verification;
  const householdSize = asCount(read(mapping.householdSize));
  if (householdSize) out.householdSize = householdSize;
  const walletAddress = asText(read(mapping.walletAddress));
  if (walletAddress) out.walletAddress = walletAddress;
  const walletAddressMemo = asText(read(mapping.walletAddressMemo));
  if (walletAddressMemo) out.walletAddressMemo = walletAddressMemo;

  return out;
}
