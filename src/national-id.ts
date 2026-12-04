import type { CountryCode } from './phone.js';

// returns a problem string if the id fails the country's format check,
// undefined if it passes. countries without a registered format are not checked here
type FormatCheck = (id: string) => string | undefined;

// Kenya: numeric digits only, 1-9 digits
// source: Kenya National Registration Bureau (https://nrb.go.ke/)
// IDs in circulation are 7-9 digits; the range 1-9 covers legacy short numbers
const KE: FormatCheck = (id) =>
  /^\d{1,9}$/.test(id) ? undefined : 'must be 1 to 9 digits for Kenya';

const REGISTRY: Partial<Record<CountryCode, FormatCheck>> = {
  KE,
};

export function checkNationalIdFormat(id: string, country: CountryCode): string | undefined {
  const check = REGISTRY[country];
  return check ? check(id) : undefined;
}
