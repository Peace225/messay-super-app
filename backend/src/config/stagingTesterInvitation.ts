import { createHash, randomBytes } from 'node:crypto';

export const STAGING_INVITATION_PREFIX = 'MSY-STG-';

export const STAGING_INVITATION_DEFAULT_TTL_HOURS = 72;

export const STAGING_INVITATION_MAX_TTL_HOURS = 168;

const TOKEN_PATTERN = /^MSY-STG-[A-Za-z0-9_-]{43}$/;

const PHONE_PATTERN = /^\+2250[157]\d{8}$/;

export function isValidStagingInvitationToken(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    value.length === 51 &&
    TOKEN_PATTERN.test(value)
  );
}

export function isValidStagingInvitationPhone(
  value: unknown
): value is string {
  return (
    typeof value === 'string' &&
    value.length === 14 &&
    PHONE_PATTERN.test(value)
  );
}

export function hashStagingInvitationToken(
  token: string
): string {
  if (!isValidStagingInvitationToken(token)) {
    throw new Error('Format invitation invalide.');
  }

  return createHash('sha256')
    .update(token, 'utf8')
    .digest('hex');
}

export function generateStagingInvitationToken(): {
  token: string;
  tokenHash: string;
} {
  const token =
    STAGING_INVITATION_PREFIX +
    randomBytes(32).toString('base64url');

  return {
    token,
    tokenHash: hashStagingInvitationToken(token),
  };
}

export function getStagingInvitationExpiry(
  ttlHours: number = STAGING_INVITATION_DEFAULT_TTL_HOURS,
  now: Date = new Date()
): Date {
  if (
    !Number.isInteger(ttlHours) ||
    ttlHours < 1 ||
    ttlHours > STAGING_INVITATION_MAX_TTL_HOURS
  ) {
    throw new Error('Duree invitation invalide.');
  }

  if (
    !(now instanceof Date) ||
    !Number.isFinite(now.getTime())
  ) {
    throw new Error('Date de reference invalide.');
  }

  const expiresAt = new Date(
    now.getTime() + ttlHours * 60 * 60 * 1000
  );

  if (!Number.isFinite(expiresAt.getTime())) {
    throw new Error('Date expiration invalide.');
  }

  return expiresAt;
}
