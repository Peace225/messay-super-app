/**
 * Autorisation centralisee des comptes MESSAY STAGING.
 * Aucun changement des roles ou permissions de production.
 */
import prisma from './database';

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export class StagingAccessUnavailableError extends Error {
  constructor() {
    super('Controle des autorisations STAGING indisponible.');
    this.name = 'StagingAccessUnavailableError';
  }
}

function isLegacyAccountAllowed(userId: string): boolean {
  const ids = new Set(
    (process.env.MESSAY_STAGING_TEST_USER_IDS ?? '')
      .split(',')
      .map(id => id.trim().toLowerCase())
      .filter(id => UUID.test(id))
  );

  return ids.has(userId.toLowerCase());
}

export async function isMessayStagingAccountAllowed(
  userId: string
): Promise<boolean> {
  if (process.env.MESSAY_DEPLOY_ENV !== 'staging') {
    return true;
  }

  if (typeof userId !== 'string' || !UUID.test(userId) || userId !== userId.toLowerCase()) {
    return false;
  }

  if (
    process.env.MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED !== 'true'
  ) {
    return isLegacyAccountAllowed(userId);
  }

  if (process.env.MESSAY_DEMO_ENABLED !== 'true') {
    return false;
  }

  try {
    const rows = await prisma.$queryRaw<
      Array<{ allowed: boolean }>
    >`
      SELECT (
        EXISTS (SELECT 1 FROM public."User" u WHERE u.id = "userId" AND u.role = 'USER' AND NOT u."isBlocked")
        AND "revokedAt" IS NULL
        AND "grantedAt" <=
          (clock_timestamp() AT TIME ZONE 'UTC')
        AND "expiresAt" >
          (clock_timestamp() AT TIME ZONE 'UTC')
      ) AS allowed
      FROM public."StagingTesterAccess"
      WHERE "userId" = ${userId}
    `;

    if (rows.length > 1) {
      throw new StagingAccessUnavailableError();
    }

    // Une autorisation persistante est prioritaire.
    // Une revocation ne peut pas etre contournee
    // par l'allowlist historique.
    if (rows.length === 1) {
      return rows[0].allowed === true;
    }

    return isLegacyAccountAllowed(userId);

  } catch {
    // Aucun fallback vers l'allowlist en cas
    // d'indisponibilite PostgreSQL.
    throw new StagingAccessUnavailableError();
  }
}
