import type { PrismaClient } from '@prisma/client';

import {
  generateStagingInvitationToken,
  getStagingInvitationExpiry,
  isValidStagingInvitationPhone,
  STAGING_INVITATION_DEFAULT_TTL_HOURS,
} from '../config/stagingTesterInvitation';

export interface CreateStagingInvitationInput {
  telephone: string;
  ttlHours?: number;
}

export interface CreatedStagingInvitation {
  id: string;
  telephone: string;
  token: string;
  createdAt: Date;
  expiresAt: Date;
}

export class StagingTesterInvitationService {
  constructor(
    private readonly prisma: PrismaClient
  ) {}

  async create(
    input: CreateStagingInvitationInput
  ): Promise<CreatedStagingInvitation> {
    // Refus par defaut hors STAGING.
    if (
      process.env.MESSAY_DEPLOY_ENV !== 'staging' ||
      process.env.MESSAY_DEMO_ENABLED !== 'true' ||
      process.env.MESSAY_STAGING_INVITATIONS_ENABLED !== 'true'
    ) {
      throw new Error(
        'Generation des invitations STAGING desactivee.'
      );
    }

    if (
      !input ||
      !isValidStagingInvitationPhone(input.telephone)
    ) {
      throw new Error(
        'Numero de telephone invalide.'
      );
    }

    const now = new Date();

    const expiresAt = getStagingInvitationExpiry(
      input.ttlHours === undefined
        ? STAGING_INVITATION_DEFAULT_TTL_HOURS
        : input.ttlHours,
      now
    );

    const { token, tokenHash } =
      generateStagingInvitationToken();

    const invitation =
      await this.prisma.stagingTesterInvitation.create({
        data: {
          telephone: input.telephone,
          tokenHash,
          createdAt: now,
          expiresAt,
        },
        select: {
          id: true,
          telephone: true,
          createdAt: true,
          expiresAt: true,
        },
      });

    // Le code original est retourne uniquement
    // a l'appelant. Il ne doit jamais etre journalise.
    return {
      ...invitation,
      token,
    };
  }
}
