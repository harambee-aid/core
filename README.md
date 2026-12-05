# @harambee-aid/core

The pure logic behind [Harambee](https://github.com/harambee-aid): it turns raw
beneficiary submissions into a clean, priced list of transfers for the
[Stellar Disbursement Platform](https://stellar.org/sdp) (SDP), and explains every
submission it left out.

It does no network or file access. Reading submissions and talking to the SDP is the job
of [`@harambee-aid/connectors`](https://github.com/harambee-aid/connectors), and the
command line is [`cli`](https://github.com/harambee-aid/cli).

## Install

```sh
pnpm add @harambee-aid/core
```

Needs Node 22 or newer. The package is ESM only.

## Using it

In an ES module project (`"type": "module"` or `.mjs`):

```js
import { normalizePhone } from '@harambee-aid/core';

console.log(normalizePhone('0712 345 678', 'KE'));
// { ok: true, e164: '+254712345678' }
```

### From CommonJS

Use a dynamic `import()`, which works on every Node 22+ version:

```cjs
async function main() {
  const { normalizePhone } = await import('@harambee-aid/core');
  console.log(normalizePhone('0712 345 678', 'KE'));
  // { ok: true, e164: '+254712345678' }
}

main();
```

While Node 22.12 and newer can `require()` synchronous ES modules (Node 22.0 to 22.11 throws `ERR_REQUIRE_ESM`), `package.json` only defines the `"import"` export condition, so `require('@harambee-aid/core')` throws `ERR_PACKAGE_PATH_NOT_EXPORTED`. Use dynamic `import()` from CommonJS.

## Example

```ts
import { buildBatch, buildReport, renderReportMarkdown } from '@harambee-aid/core';

const submissions = [
  {
    id: '101',
    submittedAt: new Date('2026-11-02T08:30:00Z'),
    fields: { head: 'Amina', phone: '0712 345 678', dob: '1990-04-12', members: '4' },
  },
  {
    id: '102',
    submittedAt: new Date('2026-11-02T09:10:00Z'),
    fields: { head: 'Amina again', phone: '+254712345678', dob: '1990-04-12', members: '4' },
  },
  {
    id: '103',
    submittedAt: new Date('2026-11-02T09:40:00Z'),
    fields: { head: 'Brian', phone: 'not a number', dob: '1985-01-30', members: '2' },
  },
];

const batch = buildBatch(submissions, {
  name: 'November payout',
  mapping: { name: 'head', phone: 'phone', verification: 'dob', householdSize: 'members' },
  validation: { contact: 'PHONE_NUMBER', defaultCountry: 'KE', verification: 'DATE_OF_BIRTH' },
  amount: { rule: { type: 'per_household', base: '10', perMember: '5' }, cap: '50' },
});

batch.transfers; // [{ beneficiary: { submissionId: '101', phone: '+254712345678', ... }, amount: '30.00' }]
batch.rejections; // [{ submissionId: '102', code: 'duplicate', detail: 'same phone as 101' }, ...]

console.log(renderReportMarkdown(buildReport(batch)));
```

Every submission ends up as exactly one transfer or one rejection, so the numbers always
add up.

## What is in it

| Function | What it does |
|---|---|
| `mapSubmission`, `resolvePath` | Pick fields out of a submission. Handles KoboToolbox group paths (`group/question`) and repeat groups (`members[0]/name`). |
| `normalizePhone` | Turns local formats into E.164 using a default country |
| `isSupportedCountry` | Checks a case-sensitive country code and narrows it to `CountryCode` |
| `validateBeneficiary` | Checks the contact and the verification value, and returns a cleaned copy |
| `dedupe` | Drops repeat registrations, keeping the first |
| `createAmountCalculator`, `parseAmount`, `formatAmount`, `sumAmounts` | Exact decimal money: flat or per-household amounts, a cap, rounding |
| `buildBatch` | Runs the whole pipeline over a list of submissions |
| `sampleIds` | Picks a reproducible random sample, for post-distribution monitoring |
| `buildReport`, `renderReportCsv`, `renderReportMarkdown` | Totals and per-submission rows for donors |

## Rules it enforces

These mirror what the SDP accepts, so a bad row is caught here and not at upload time.

- **Phone:** valid E.164 with 10 to 15 digits, for example `+254712345678`.
- **Email:** trimmed, lowercased and checked against the SDP's pattern.
- **Date of birth:** a real calendar date as `YYYY-MM-DD`, not in the future.
- **Year and month:** a real month as `YYYY-MM`, not in the future.
- **PIN:** 4 to 8 characters.
- **National ID:** at most 50 characters. When the program verifies by national ID and no
  verification value is mapped, the `nationalId` field is used.
- **Amounts:** positive, at most 7 decimals, and within the platform's maximum.

## Design notes

- **Money never touches floats.** Amounts are decimal strings, and arithmetic uses
  integers (BigInt).
- **The oldest registration wins.** Submissions are ordered by time, then by id (numeric
  ids sort as numbers), so the result does not depend on input order. Two submissions are
  the same person when they share the registration contact or a national ID.
- **Reports hold no personal data.** Rows carry a submission id, a status, an amount and a
  rejection reason. There are no names, phone numbers, emails or national IDs, so a report
  can go to a donor as it is.
- **Rejections explain themselves.** Each has a code and, where useful, a detail such as
  `same phone as 101`. The contact itself is never repeated.

| Rejection code | Meaning |
|---|---|
| `missing_contact` | No phone or email for the program's contact type |
| `invalid_phone` | Not a phone number the platform accepts |
| `invalid_email` | Not a valid email address |
| `missing_verification` | The program needs a verification value and there is none |
| `invalid_verification` | The verification value is not valid for its type |
| `duplicate` | Same contact or national ID as an earlier submission |
| `invalid_amount` | No amount could be worked out, for example a missing household size |

For example submissions, exact rejection objects, and correction steps, see
[Rejection codes and executable examples](docs/rejections.md).

## Status

Version 0.x. The API may change before 1.0.

## Development

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

See the [contributing guide](https://github.com/harambee-aid/.github/blob/main/CONTRIBUTING.md).

## Contributing and safety

Pull requests touching `.github/`, `.vscode/`, lockfiles, package scripts, or binaries need a maintainer's review. The safety check blocks risky changes for review; passing it does not replace reading the changes.

## License

Apache-2.0
