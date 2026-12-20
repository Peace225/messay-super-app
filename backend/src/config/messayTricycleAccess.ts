// Opt-in, uniquement sur STAGING. Les grants existants restent la source des droits.
import type { Prisma, PrismaClient } from '@prisma/client';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const MARKER = 'MESSAY-STAGING-TRICYCLE-TEST:';

export function multiTricycle(): boolean {
  return process.env.MESSAY_DEPLOY_ENV === 'staging' &&
    process.env.MESSAY_STAGING_TRICYCLE_MULTI_TESTERS_ENABLED === 'true';
}

function ready(): boolean {
  return multiTricycle() &&
    process.env.MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED === 'true' &&
    process.env.MESSAY_DEMO_ENABLED === 'true';
}

function ids(value: string | undefined): string[] {
  return [...new Set((value ?? '').split(',').map(v => v.trim().toLowerCase())
    .filter(v => UUID.test(v)))];
}

export function multiDriverIds(): string[] {
  if (!ready()) return [];
  const loginIds = ids(process.env.MESSAY_STAGING_TEST_USER_IDS);
  return ids(process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_IDS ??
    process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID).filter(id => loginIds.includes(id));
}

export function multiPassengerWhere(now = new Date()): Prisma.UserWhereInput {
  if (!ready()) return { id: { in: [] } };
  return {
    role: 'USER',
    isBlocked: false,
    OR: [
      { stagingTesterAccess: { is: { revokedAt: null, grantedAt: { lte: now }, expiresAt: { gt: now } } } },
      { id: { in: ids(process.env.MESSAY_STAGING_TEST_USER_IDS) }, stagingTesterAccess: { is: null } },
    ],
  };
}

export function multiCourseWhere() {
  return { departAdresse: { startsWith: MARKER }, user: { is: multiPassengerWhere() } };
}

export function stagingPassengerWhere(): Prisma.CourseWhereInput {
  if (multiTricycle()) return multiCourseWhere();
  const id = process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;
  return { departAdresse: { startsWith: MARKER }, userId: id || { in: [] } };
}

type AccessDb = Pick<PrismaClient, 'user' | 'conducteur'>;

export async function multiActorAllowed(db: AccessDb, id: string | undefined, role: string | undefined): Promise<boolean> {
  if (!ready() || !id || !UUID.test(id)) return false;
  if (role === 'USER') {
    return Boolean(await db.user.findFirst({
      where: { ...multiPassengerWhere(), id },
      select: { id: true },
    }));
  }
  if (role === 'CONDUCTEUR' && multiDriverIds().includes(id)) {
    return Boolean(await db.conducteur.findFirst({
      where: { userId: id, isVerified: true, user: {
        role: 'CONDUCTEUR', isBlocked: false, stagingTesterAccess: { is: null },
      } },
      select: { id: true },
    }));
  }
  return false;
}
