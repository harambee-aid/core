import type { ContactType } from './validate.js';
import type { Beneficiary, Rejection } from './types.js';

export interface DedupeOptions {
  contact: ContactType;
}

export interface DedupeResult {
  unique: Beneficiary[];
  rejections: Rejection[];
}

interface Key {
  value: string;
  label: string;
}

// the registration contact has to be unique because the platform refuses a file
// where two rows share one. a national id is the same person registering twice
function keysOf(b: Beneficiary, contact: ContactType): Key[] {
  const keys: Key[] = [];
  if ((contact === 'PHONE_NUMBER' || contact === 'PHONE_NUMBER_AND_WALLET_ADDRESS') && b.phone) {
    keys.push({ value: `phone:${b.phone}`, label: 'phone' });
  }
  if ((contact === 'EMAIL' || contact === 'EMAIL_AND_WALLET_ADDRESS') && b.email) {
    keys.push({ value: `email:${b.email.toLowerCase()}`, label: 'email' });
  }
  if ((contact === 'PHONE_NUMBER_AND_WALLET_ADDRESS' || contact === 'EMAIL_AND_WALLET_ADDRESS') && b.walletAddress) {
    keys.push({ value: `wallet:${b.walletAddress}`, label: 'wallet address' });
  }
  if (b.nationalId) {
    keys.push({ value: `id:${b.nationalId.trim().toLowerCase()}`, label: 'national id' });
  }
  return keys;
}

// expects validated beneficiaries and keeps the first one it sees, so sort
// submissions oldest first before calling. the detail names the submission it
// duplicates and never repeats the contact itself
export function dedupe(list: readonly Beneficiary[], opts: DedupeOptions): DedupeResult {
  const owner = new Map<string, string>();
  const unique: Beneficiary[] = [];
  const rejections: Rejection[] = [];

  for (const b of list) {
    const keys = keysOf(b, opts.contact);
    const hit = keys.find((k) => owner.has(k.value));

    if (hit) {
      const keeper = owner.get(hit.value) as string;
      rejections.push({
        submissionId: b.submissionId,
        code: 'duplicate',
        detail: `same ${hit.label} as ${keeper}`,
      });
      // remember the rejected one's keys too, so a third record that shares
      // only one of them still lands on the original
      for (const k of keys) if (!owner.has(k.value)) owner.set(k.value, keeper);
    } else {
      unique.push(b);
      for (const k of keys) owner.set(k.value, b.submissionId);
    }
  }

  return { unique, rejections };
}
