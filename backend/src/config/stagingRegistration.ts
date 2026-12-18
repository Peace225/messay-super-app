/** Ouverture HTTP explicite, sans OTP ni inscription historique. */
export function stagingRegistrationEnabled(): boolean {
  return process.env.MESSAY_DEPLOY_ENV === 'staging' &&
    process.env.MESSAY_DEMO_ENABLED === 'true' &&
    process.env.MESSAY_STAGING_PASSENGER_AUTH_ENABLED === 'true' &&
    process.env.MESSAY_STAGING_INVITATIONS_ENABLED === 'true' &&
    process.env.MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED === 'true';
}
