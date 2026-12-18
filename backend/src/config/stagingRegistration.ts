/** Inscription STAGING : deux modes exclusifs, desactives par defaut.
 *  - SELF_REGISTRATION: sans code externe et sans OTP, telephone non verifie.
 *  - INVITATIONS: compatibilite avec l'ancien parcours a code individuel.
 * Aucun mode n'ouvre /auth/register ou les routes de paiement.
 */
export function stagingRegistrationEnabled(): boolean {
  const selfRegistration =
    process.env.MESSAY_STAGING_SELF_REGISTRATION_ENABLED === 'true';
  const invitations =
    process.env.MESSAY_STAGING_INVITATIONS_ENABLED === 'true';

  return process.env.MESSAY_DEPLOY_ENV === 'staging' &&
    process.env.MESSAY_DEMO_ENABLED === 'true' &&
    process.env.MESSAY_STAGING_PASSENGER_AUTH_ENABLED === 'true' &&
    process.env.MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED === 'true' &&
    selfRegistration !== invitations;
}
