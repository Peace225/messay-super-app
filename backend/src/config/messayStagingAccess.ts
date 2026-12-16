/**
 * Autorisation des comptes de test MESSAY STAGING.
 * Aucun changement des roles ni des permissions de production.
 */

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isMessayStagingAccountAllowed(
  userId: string
): boolean {
  if (process.env.MESSAY_DEPLOY_ENV !== 'staging') {
    return true;
  }

  const ids = new Set(
    (process.env.MESSAY_STAGING_TEST_USER_IDS ?? '')
      .split(',')
      .map(id => id.trim().toLowerCase())
      .filter(id => UUID.test(id))
  );

  return (
    UUID.test(userId) &&
    ids.has(userId.toLowerCase())
  );
}
