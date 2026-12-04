# Rejection codes and executable examples

All values below are invented. Never paste real beneficiary records into issues,
fixtures, or public reports. A rejection identifies a submission and the reason it
was excluded; optional `detail` explains that particular failure. Other inputs
can produce a different detail for the same code.

Each JSON block contains an example input and the exact `rejections` array expected
from `buildBatch`. The test reads these blocks directly, checks that every
`REJECTION_CODES` entry is covered, and executes each example:

```sh
pnpm exec vitest run test/rejections-doc.test.ts
```

To run a block yourself, assign its JSON object to `example` in a TypeScript file
and use this runner (with the package installed). The fixed dates make verification
and duplicate ordering reproducible:

```ts
import { buildBatch, type BatchOptions } from '@harambee-aid/core';

// const example = <one JSON object below>;
const now = new Date('2026-12-01T10:00:00Z');
const result = buildBatch(
  example.submissions.map((submission) => ({
    ...submission,
    submittedAt: new Date('2026-11-02T08:00:00Z'),
  })),
  {
    name: 'Synthetic rejection example',
    mapping: example.mapping,
    validation: { ...example.validation, now },
    amount: example.amount,
    now,
  } as BatchOptions,
);
console.log(result.rejections); // matches example.rejections
```

## missing_contact

The configured contact field is absent or blank after mapping.

```json
{
  "mapping": {
    "phone": "contact"
  },
  "validation": {
    "contact": "PHONE_NUMBER"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {}
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "missing_contact",
      "detail": "no phone number"
    }
  ]
}
```

**How to fix:** Map the correct contact column and supply a non-empty value.

## invalid_phone

The phone value cannot be normalized or validated for the configured country.

```json
{
  "mapping": {
    "phone": "contact"
  },
  "validation": {
    "contact": "PHONE_NUMBER",
    "defaultCountry": "KE"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "not-a-phone"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "invalid_phone",
      "detail": "unparseable"
    }
  ]
}
```

**How to fix:** Correct the phone or provide the matching defaultCountry for a local number.

## invalid_email

The mapped email does not match the platform email format.

```json
{
  "mapping": {
    "email": "contact"
  },
  "validation": {
    "contact": "EMAIL"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "not an email"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "invalid_email"
    }
  ]
}
```

**How to fix:** Correct the email value or the mapped column.

## missing_verification

A verification rule is configured, but no verification value is mapped.

```json
{
  "mapping": {
    "email": "contact",
    "verification": "pin"
  },
  "validation": {
    "contact": "EMAIL",
    "verification": "PIN"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "demo@example.org"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "missing_verification"
    }
  ]
}
```

**How to fix:** Map and supply the required verification value. NATIONAL_ID_NUMBER can also use the mapped nationalId.

## invalid_verification

A verification value is present but violates the configured rule. This PIN is too short.

```json
{
  "mapping": {
    "email": "contact",
    "verification": "pin"
  },
  "validation": {
    "contact": "EMAIL",
    "verification": "PIN"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "demo@example.org",
        "pin": "123"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "invalid_verification",
      "detail": "pin must be 4 to 8 characters"
    }
  ]
}
```

**How to fix:** Supply a value matching the selected rule. PINs require 4 to 8 characters; dates and year-months must be real and not in the future; national IDs have a 50-character limit.

## invalid_address

The mapped wallet address is not a valid Stellar StrKey, or a memo was provided for a contract address.

```json
{
  "mapping": {
    "phone": "contact",
    "walletAddress": "wallet"
  },
  "validation": {
    "contact": "PHONE_NUMBER_AND_WALLET_ADDRESS",
    "defaultCountry": "KE"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "+254712345678",
        "wallet": "not-a-stellar-address"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "invalid_address",
      "detail": "wallet address must be a valid Stellar StrKey (G... or C..., 56 characters)"
    }
  ]
}
```

**How to fix:** Supply a 56-character Stellar StrKey starting with G (account) or C (contract). Remove any memo when using a contract address.


## duplicate

Another submission already owns the same normalized contact or national ID. The oldest registration wins, with submission ID breaking time ties.

```json
{
  "mapping": {
    "email": "contact"
  },
  "validation": {
    "contact": "EMAIL"
  },
  "amount": {
    "rule": {
      "type": "flat",
      "amount": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "demo@example.org"
      }
    },
    {
      "id": "sample-b",
      "fields": {
        "contact": "demo@example.org"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-b",
      "code": "duplicate",
      "detail": "same email as sample-a"
    }
  ]
}
```

**How to fix:** Review the registrations and retain the correct one. Do not invent a different contact to evade deduplication.

## invalid_amount

The configured amount rule cannot produce a positive, representable amount. Here the household-size field is missing.

```json
{
  "mapping": {
    "email": "contact",
    "householdSize": "members"
  },
  "validation": {
    "contact": "EMAIL"
  },
  "amount": {
    "rule": {
      "type": "per_household",
      "perMember": "10"
    }
  },
  "submissions": [
    {
      "id": "sample-a",
      "fields": {
        "contact": "demo@example.org"
      }
    }
  ],
  "rejections": [
    {
      "submissionId": "sample-a",
      "code": "invalid_amount",
      "detail": "household size is missing"
    }
  ]
}
```

**How to fix:** Map a positive household size for per_household rules. Also check rounding and platform limits.

