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

// Invisible format marks that copy-paste and chat apps insert and trim() misses.
const DROPPED_FORMAT = /[\u200B\uFEFF\u200E\u200F]/g;

// Brahmic virama / halant code points where a following U+200D (ZWJ) forms a
// script-specific conjunct or chillu letter, including at the end of a word.
const VIRAMA_CODE_POINTS = new Set([
  0x094d, // Devanagari
  0x09cd, // Bengali
  0x0a4d, // Gurmukhi
  0x0acd, // Gujarati
  0x0b4d, // Oriya
  0x0bcd, // Tamil
  0x0c4d, // Telugu
  0x0ccd, // Kannada
  0x0d4d, // Malayalam
  0x0dca, // Sinhala
  0x1039, // Myanmar
  0x17d2, // Khmer
]);

// Cursive-joining scripts where U+200D (ZWJ) joins neighboring letters or marks.
const CURSIVE_SCRIPT =
  /^(?=[\p{L}\p{M}])[\p{Script_Extensions=Arabic}\p{Script_Extensions=Syriac}\p{Script_Extensions=Nko}\p{Script_Extensions=Mandaic}\p{Script_Extensions=Mongolian}]$/u;

function isScriptJoiner(prev: string | undefined, next: string | undefined): boolean {
  if (prev === undefined) return false;
  const prevCodePoint = prev.codePointAt(0);
  if (prevCodePoint !== undefined && VIRAMA_CODE_POINTS.has(prevCodePoint)) {
    return true;
  }
  return next !== undefined && CURSIVE_SCRIPT.test(prev) && CURSIVE_SCRIPT.test(next);
}

function stripMappedText(value: string, keepScriptJoiners: boolean): string {
  const cleaned = value.replace(DROPPED_FORMAT, '');
  if (!keepScriptJoiners) {
    return cleaned.replaceAll('\u200D', '').trim();
  }
  const chars = [...cleaned];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === undefined) continue;
    if (ch === '\u200D' && !isScriptJoiner(chars[i - 1], chars[i + 1])) {
      continue;
    }
    out += ch;
  }
  return out.trim();
}

function asText(value: unknown, keepScriptJoiners = false): string | undefined {
  if (typeof value === 'string') return stripMappedText(value, keepScriptJoiners) || undefined;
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
    .map((p) => asText(read(p), true))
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
