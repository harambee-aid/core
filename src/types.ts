export interface Submission {
  id: string;
  submittedAt: Date;
  fields: Record<string, unknown>;
}

export interface Beneficiary {
  submissionId: string;
  name?: string;
  phone?: string;
  email?: string;
  nationalId?: string;
  householdSize?: number;
  verification?: string;
  walletAddress?: string;
  walletAddressMemo?: string;
}

export const REJECTION_CODES = [
  'missing_contact',
  'invalid_phone',
  'invalid_email',
  'missing_verification',
  'invalid_verification',
  'invalid_address',
  'duplicate',
  'invalid_amount',
] as const;

export type RejectionCode = (typeof REJECTION_CODES)[number];

export interface Rejection {
  submissionId: string;
  code: RejectionCode;
  detail?: string;
}

// amounts stay decimal strings so nothing ever passes through a float
export interface Transfer {
  beneficiary: Beneficiary;
  amount: string;
}

export interface Batch {
  name: string;
  createdAt: Date;
  transfers: Transfer[];
  rejections: Rejection[];
}
