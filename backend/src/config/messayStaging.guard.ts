
const DIRECT_HOST =
  'ep-dark-rice-bgysljaa.c-9.eu-central-1.aws.neon.tech';

const POOLED_HOST = DIRECT_HOST.replace(
  '.c-9.', '-pooler.c-9.'
);

export function isMessayStagingNeon(): boolean {
  try {
    const pooled = new URL(process.env.DATABASE_URL || '');
    const direct = new URL(process.env.DIRECT_URL || '');

    const valid = (url: URL) =>
      ['postgresql:', 'postgres:'].includes(url.protocol) &&
      decodeURIComponent(url.username) === 'neondb_owner' &&
      Boolean(url.password) &&
      url.pathname === '/neondb' &&
      ['require', 'verify-full'].includes(
        url.searchParams.get('sslmode') || ''
      );

    return valid(pooled) &&
      valid(direct) &&
      pooled.hostname === POOLED_HOST &&
      direct.hostname === DIRECT_HOST &&
      pooled.password === direct.password;
  } catch {
    return false;
  }
}

export function assertMessayStaging(): void {
  if (process.env.MESSAY_DEPLOY_ENV !== 'staging') return;

  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.MESSAY_DEMO_ENABLED !== 'true' ||
    !isMessayStagingNeon() ||
    process.env.MESSAY_LOCAL_WITHOUT_CLOUD === 'true'
  ) {
    throw new Error(
      'STAGING REFUSE : configuration Neon ou mode demo invalide.'
    );
  }

  const forbidden = [
    'GENIUSPAY_API_KEY',
    'GENIUSPAY_API_SECRET',
    'GENIUSPAY_SECRET_KEY',
    'GENIUSPAY_WEBHOOK_SECRET',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SECRET_KEY',
    'SERVICE_ROLE_KEY',
  ];

  if (forbidden.some(name => Boolean(process.env[name]?.trim()))) {
    throw new Error(
      'STAGING REFUSE : secrets de paiement ou Supabase presents.'
    );
  }

  console.log(
    '[MESSAY] Base Neon STAGING verifiee ; billetterie demo autorisee.'
  );
}
