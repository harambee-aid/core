import type { Beneficiary, Submission } from './types.js';

export interface FieldMapping {
  name?: string | string[];
  phone?: string;
  email?: string;
  nationalId?: string;
  householdSize?: string;
  verification?: string;
}

const INDEXED = /^(.+?)\[(\d+)\](?:\/(.+))?$/;

function ownProp(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

// kobo keeps group paths as literal keys, so "group/question" is one key.
// repeat groups are arrays, reached with "members[0]/name"
export function resolvePath(fields: Record<string, unknown>, path: string): unknown {
  if (Object.prototype.hasOwnProperty.call(fields, path)) return fields[path];

  const match = INDEXED.exec(path);
  if (!match) return undefined;

  const [, base, index, rest] = match;
  const list = ownProp(fields, base!);
  if (!Array.isArray(list)) return undefined;

  const item: unknown = list[Number(index)];
  if (rest === undefined) return item;
  if (typeof item !== 'object' || item === null) return undefined;

  const record = item as Record<string, unknown>;
  const prefixed = `${base}/${rest}`;
  if (Object.prototype.hasOwnProperty.call(record, prefixed)) return record[prefixed];
  return ownProp(record, rest);
}

function asText(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function asCount(value: unknown): number | undefined {
  const text = asText(value);
  if (!text) return undefined;
  // accept whole numbers written with trailing zeros after a decimal point, e.g. "4.0", "4.00"
  const m = /^(\d+)(?:\.0+)?$/.exec(text);
  if (!m) return undefined;
  const n = Number(m[1]);
  return n > 0 ? n : undefined;
}

export function mapSubmission(submission: Submission, mapping: FieldMapping): Beneficiary {
  const read = (path: string | undefined): unknown =>
    path === undefined ? undefined : resolvePath(submission.fields, path);

  const out: Beneficiary = { submissionId: submission.id };

  // name can be a single field path or an array of field paths joined with a space
  const nameParts = Array.isArray(mapping.name) ? mapping.name : mapping.name ? [mapping.name] : [];
  const nameValue = nameParts
    .map((p) => asText(read(p)))
    .filter((v): v is string => v !== undefined)
    .join(' ')
    .trim();
  if (nameValue) out.name = nameValue;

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

  return out;
}
