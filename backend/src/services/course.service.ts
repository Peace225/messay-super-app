import { multiTricycle, multiActorAllowed, multiCourseWhere, multiDriverIds } from '../config/messayTricycleAccess';
import prisma from '../config/database';
import {
  calculateTricyclePrice,
  TRICYCLE_BASE_PRICE,
  BAGGAGE_SUPPLEMENTS,
  isBaggageSize,
} from '../utils/tricyclePricing';
import { calculateDistance, calculateCoursePrice, estimateDuration } from '../utils/distance';
import { CreateCourseInput } from '../validators/course.validator';

/** Erreur métier utilisable par le contrôleur HTTP. */
export class CourseError extends Error {
  constructor(message: string, public readonly statusCode: number = 400) {
    super(message);
    this.name = 'CourseError';
  }
}

const COURSE_INCLUDE = {
  user: { select: { id: true, nom: true, prenom: true, telephone: true, photo: true } },
  conducteur: {
    include: {
      user: { select: { nom: true, prenom: true, photo: true, telephone: true } },
      tricycle: { select: { modele: true, immatriculation: true } },
    },
  },
} as const;

const AVAILABLE_COURSE_INCLUDE = {
  user: { select: { nom: true, prenom: true } },
} as const;

function mondayOfCurrentWeek(): Date {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}


const STAGING_TRICYCLE_MARKER = 'MESSAY-STAGING-TRICYCLE-TEST:';

const stagingCourseFilter = () =>
  multiTricycle() ? multiCourseWhere() : process.env.MESSAY_DEPLOY_ENV === 'staging'
    ? { departAdresse: { startsWith: STAGING_TRICYCLE_MARKER } }
    : {};

export class CourseService {
  private async getVerifiedConducteur(userId: string) {
    if (multiTricycle() && !(await multiActorAllowed(prisma, userId, 'CONDUCTEUR'))) {
      throw new CourseError('Conducteur STAGING non autorisé', 403);
    }
    const conducteur = await prisma.conducteur.findUnique({
      where: { userId },
      include: { user: { select: { nom: true, prenom: true, role: true, isBlocked: true } } },
    });
    if (!conducteur || conducteur.user.role !== 'CONDUCTEUR') {
      throw new CourseError('Profil conducteur introuvable', 403);
    }
    if (conducteur.user.isBlocked) throw new CourseError('Compte bloqué', 403);
    if (!conducteur.isVerified) throw new CourseError('Conducteur non vérifié par l’administration', 403);
    return conducteur;
  }

  /** Les montants représentent les courses terminées, pas nécessairement les paiements encaissés. */
  async getWeeklyStats(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, isBlocked: true } });
    if (!user || user.isBlocked) throw new CourseError('Accès refusé', 403);
    const staging =
      process.env.MESSAY_DEPLOY_ENV === 'staging';

    const stagingDriverId =
      process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;

    const stagingPassengerId =
      process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;

    if (staging && (
      process.env.MESSAY_STAGING_TRICYCLE_READS_ENABLED !== 'true' ||
      user.role !== 'CONDUCTEUR' ||
      (!multiTricycle() && (!stagingDriverId || !stagingPassengerId ||
        stagingDriverId === stagingPassengerId || userId !== stagingDriverId))
    )) {
      throw new CourseError(
        'Statistiques STAGING non autorisees',
        403
      );
    }

    const since = mondayOfCurrentWeek();

    if (user.role === 'ADMIN') {
      const [courses, totalUsers, activeConducteurs] = await Promise.all([
        prisma.course.findMany({
          where: { statut: 'TERMINEE', heureFin: { gte: since } },
          select: { prix: true, prixFinal: true },
        }),
        prisma.user.count(),
        prisma.conducteur.count({
          where: { statut: 'DISPONIBLE', disponible: true, isAvailable: true, isVerified: true, user: { isBlocked: false } },
        }),
      ]);
      return {
        totalRevenus: courses.reduce((sum, c) => sum + (c.prixFinal ?? c.prix), 0),
        totalCourses: courses.length,
        totalUsers,
        activeConducteurs,
      };
    }

    if (user.role !== 'CONDUCTEUR') throw new CourseError('Accès réservé aux conducteurs', 403);
    const conducteur = await this.getVerifiedConducteur(userId);
    const courses = await prisma.course.findMany({
      where: {
        conducteurId: conducteur.id,
        statut: 'TERMINEE',
        heureFin: { gte: since },
        ...stagingCourseFilter(),
        ...(staging && !multiTricycle()
          ? { userId: stagingPassengerId! }
          : {}),
      },
      select: { prix: true, prixFinal: true },
    });
    return {
      totalRevenus: courses.reduce((sum, c) => sum + (c.prixFinal ?? c.prix), 0),
      totalCourses: courses.length,
    };
  }

  async createCourse(userId: string, data: CreateCourseInput) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { isBlocked: true } });
    if (!user || user.isBlocked) throw new CourseError('Compte non autorisé', 403);

    const distance = calculateDistance(
      data.departLatitude, data.departLongitude, data.destinationLatitude, data.destinationLongitude,
    );
    if (!Number.isFinite(distance) || distance <= 0) throw new CourseError('Départ et destination invalides');
    const dureeEstimee = estimateDuration(distance);
    let prix: number;

    if (process.env.MESSAY_DEPLOY_ENV === 'staging') {
      if (!isBaggageSize(data.baggageSize)) {
        throw new CourseError(
          'Categorie de bagage obligatoire ou invalide',
          400
        );
      }

      prix = calculateTricyclePrice(data.baggageSize);
    } else {
      // Production : comportement historique conserve.
      const tarif = await prisma.tarifCourse.findFirst({
        where: { isActif: true },
        orderBy: { createdAt: 'desc' },
      });

      if (!tarif) {
        throw new CourseError(
          'Aucun tarif actif configuré',
          503
        );
      }

      prix = calculateCoursePrice(
        distance,
        dureeEstimee,
        tarif
      );
    }
    if (!Number.isFinite(prix) || prix < 0) throw new CourseError('Calcul du tarif invalide');

    const insertCourse = (db: Pick<typeof prisma, 'course'>) => db.course.create({
      data: {
        userId,
        departLatitude: data.departLatitude,
        departLongitude: data.departLongitude,
        departAdresse: data.departAdresse,
        destinationLatitude: data.destinationLatitude,
        destinationLongitude: data.destinationLongitude,
        destinationAdresse: data.destinationAdresse,
        partageTrajet: data.partageTrajet ?? false,
        distance,
        dureeEstimee,
        prix,
        ...(process.env.MESSAY_DEPLOY_ENV === 'staging'
          && isBaggageSize(data.baggageSize)
          ? {
              baggageSize: data.baggageSize,
              basePrice: TRICYCLE_BASE_PRICE,
              baggageSupplement:
                BAGGAGE_SUPPLEMENTS[data.baggageSize],
            }
          : {}),
        statut: 'EN_ATTENTE',
      },
      include: COURSE_INCLUDE,
    });

    // La production conserve exactement son comportement historique.
    if (process.env.MESSAY_DEPLOY_ENV !== 'staging') {
      return insertCourse(prisma);
    }

    const expectedPassenger =
      process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;

    if (
      process.env.MESSAY_STAGING_TRICYCLE_COURSES_ENABLED !== 'true' ||
      (multiTricycle() ? !(await multiActorAllowed(prisma, userId, 'USER')) :
        (!expectedPassenger || userId !== expectedPassenger)) ||
      !data.departAdresse.startsWith(STAGING_TRICYCLE_MARKER)
    ) {
      throw new CourseError('Course TEST non autorisée', 403);
    }

    // Une seule transaction : verrou du passager, controle, creation.
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT 1 AS acquired
        FROM (
          SELECT pg_advisory_xact_lock(
            hashtext(${userId}::text),
            20261216
          )
        ) AS lock_guard
      `;

      const active = await tx.course.count({
        where: {
          userId,
          departAdresse: {
            startsWith: STAGING_TRICYCLE_MARKER,
          },
          statut: {
            in: ['EN_ATTENTE', 'ACCEPTEE', 'EN_COURS'],
          },
        },
      });

      if (active !== 0) {
        throw new CourseError(
          'Une course TEST est déjà active',
          409
        );
      }

      if (multiTricycle() && !(await multiActorAllowed(tx, userId, 'USER'))) {
        throw new CourseError('Passager STAGING non autorisé', 403);
      }
      return insertCourse(tx);
    }, {
      maxWait: 10000,
      timeout: 20000,
    });
  }

  /** Verrou logique par CAS : un seul conducteur disponible et une seule attribution par course. */
  async accepterCourse(courseId: string, userId: string) {
    const conducteur = await this.getVerifiedConducteur(userId);
    return prisma.$transaction(async (tx) => {
      const lock = await tx.conducteur.updateMany({
        where: {
          id: conducteur.id,
          statut: 'DISPONIBLE',
          disponible: true,
          isAvailable: true,
          isVerified: true,
        },
        data: { statut: 'EN_COURSE', disponible: false, isAvailable: false },
      });
      if (lock.count !== 1) throw new CourseError('Conducteur indisponible ou déjà en course', 409);

      const accepted = await tx.course.updateMany({
        where: { id: courseId, statut: 'EN_ATTENTE', conducteurId: null, ...(multiTricycle() ? multiCourseWhere() : {}) },
        data: { conducteurId: conducteur.id, statut: 'ACCEPTEE' },
      });
      // Si une autre transaction a gagné, l'exception annule aussi le verrou du conducteur.
      if (accepted.count !== 1) throw new CourseError('Course déjà acceptée ou indisponible', 409);
      return tx.course.findUniqueOrThrow({ where: { id: courseId }, include: COURSE_INCLUDE });
    });
  }

  async demarrerCourse(courseId: string, userId: string) {
    const conducteur = await this.getVerifiedConducteur(userId);
    const result = await prisma.course.updateMany({
      where: { id: courseId, conducteurId: conducteur.id, statut: 'ACCEPTEE', ...(multiTricycle() ? multiCourseWhere() : {}) },
      data: { statut: 'EN_COURS', heureDebut: new Date() },
    });
    if (result.count !== 1) throw new CourseError('Course non attribuée ou impossible à démarrer', 409);
    return prisma.course.findUniqueOrThrow({ where: { id: courseId }, include: COURSE_INCLUDE });
  }

  async terminerCourse(courseId: string, userId: string) {
    const conducteur = await this.getVerifiedConducteur(userId);
    return prisma.$transaction(async (tx) => {
      const now = new Date();

      const staging =
        process.env.MESSAY_DEPLOY_ENV === 'staging';

      let fixedFinalPrice: number | undefined;

      let pricingGuard = {};

      if (staging) {
        const passengerId =
          process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;

        const driverId =
          process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;

        if (
          process.env.MESSAY_STAGING_TRICYCLE_COURSES_ENABLED !== 'true' ||
          (!multiTricycle() && (!passengerId || !driverId ||
            passengerId === driverId || userId !== driverId))
        ) {
          throw new CourseError(
            'Finalisation STAGING non autorisee',
            403
          );
        }

        const current = await tx.course.findFirst({
          where: {
            id: courseId,
            conducteurId: conducteur.id,
            ...(multiTricycle() ? multiCourseWhere() : { userId: passengerId }),
            statut: 'EN_COURS',
            departAdresse: {
              startsWith: STAGING_TRICYCLE_MARKER,
            },
          },
          select: {
            userId: true,
            departAdresse: true,
            baggageSize: true,
            basePrice: true,
            baggageSupplement: true,
            prix: true,
            prixFinal: true,
          },
        });

        if (!current) {
          throw new CourseError(
            'Course TEST non attribuee ou non demarree',
            409
          );
        }

        if (!isBaggageSize(current.baggageSize)) {
          throw new CourseError(
            'Categorie de bagage incoherente',
            409
          );
        }

        const expected =
          calculateTricyclePrice(current.baggageSize);

        if (
          current.basePrice !== TRICYCLE_BASE_PRICE ||
          current.baggageSupplement !==
            BAGGAGE_SUPPLEMENTS[current.baggageSize] ||
          current.prix !== expected ||
          (
            current.prixFinal !== null &&
            current.prixFinal !== expected
          )
        ) {
          throw new CourseError(
            'Integrite tarifaire non respectee',
            409
          );
        }

        fixedFinalPrice = expected;

        pricingGuard = {
          userId: current.userId,
          departAdresse: current.departAdresse,
          baggageSize: current.baggageSize,
          basePrice: current.basePrice,
          baggageSupplement: current.baggageSupplement,
          prix: current.prix,
          prixFinal: current.prixFinal,
        };
      }

      const done = await tx.course.updateMany({
        where: {
          id: courseId,
          conducteurId: conducteur.id,
          statut: 'EN_COURS',
          ...(multiTricycle() ? multiCourseWhere() : {}),
          ...pricingGuard,
        },
        data: {
          statut: 'TERMINEE',
          heureFin: now,
          ...(fixedFinalPrice !== undefined
            ? { prixFinal: fixedFinalPrice }
            : {}),
        },
      });
      if (done.count !== 1) throw new CourseError('Course non attribuée ou non démarrée', 409);
      await tx.conducteur.update({
        where: { id: conducteur.id },
        data: {
          statut: 'DISPONIBLE',
          disponible: true,
          isAvailable: true,
          nombreCourses: { increment: 1 },
        },
      });
      return tx.course.findUniqueOrThrow({ where: { id: courseId }, include: COURSE_INCLUDE });
    });
  }

  async getConducteurCourses(userId: string) {
    const conducteur = await this.getVerifiedConducteur(userId);
    return prisma.course.findMany({
      where: { conducteurId: conducteur.id, ...stagingCourseFilter() },
      orderBy: { createdAt: 'desc' },
      include: COURSE_INCLUDE,
    });
  }

  /** Radar HTTP : utile au chargement ou après une déconnexion du Socket.IO. */
  async getAvailableCourses(userId: string) {
    const conducteur = await this.getVerifiedConducteur(userId);
    if (conducteur.statut !== 'DISPONIBLE' || !conducteur.disponible || !conducteur.isAvailable) return [];
    return prisma.course.findMany({
      where: { statut: 'EN_ATTENTE', conducteurId: null, ...stagingCourseFilter() },
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: AVAILABLE_COURSE_INCLUDE,
    });
  }

  async getUserCourses(userId: string) {
    return prisma.course.findMany({
      where: { userId, ...stagingCourseFilter() },
      orderBy: { createdAt: 'desc' },
      include: COURSE_INCLUDE,
    });
  }

  /** Evite les consultations de courses d'autres utilisateurs par ID. */
  async getCourseById(id: string, requesterId: string) {
    const requester = await prisma.user.findUnique({
      where: { id: requesterId },
      select: { role: true, isBlocked: true },
    });
    if (!requester || requester.isBlocked) throw new CourseError('Accès refusé', 403);
    if (multiTricycle() && !(await multiActorAllowed(prisma, requesterId, requester.role))) {
      throw new CourseError('Accès refusé', 403);
    }
    const course = multiTricycle()
      ? await prisma.course.findFirst({ where: { id, ...multiCourseWhere() }, include: COURSE_INCLUDE })
      : await prisma.course.findUnique({ where: { id }, include: COURSE_INCLUDE });
    if (
      !course ||
      (process.env.MESSAY_DEPLOY_ENV === 'staging' &&
        !course.departAdresse.startsWith(STAGING_TRICYCLE_MARKER))
    ) {
      throw new CourseError('Course introuvable', 404);
    }
    if (requester.role !== 'ADMIN' && course.userId !== requesterId && course.conducteur?.userId !== requesterId) {
      throw new CourseError('Cette course ne vous appartient pas', 403);
    }
    return course;
  }

  async findNearbyDrivers(
    lat: number,
    lng: number,
    rayonKm = 5,
    requesterId?: string
  ) {
    if (![lat, lng, rayonKm].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || rayonKm <= 0 || rayonKm > 30) {
      throw new CourseError('Coordonnées ou rayon invalides');
    }
    const staging =
      process.env.MESSAY_DEPLOY_ENV === 'staging';

    const passengerId =
      process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;

    const driverId =
      process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;

    if (staging) {
      if (
        process.env.MESSAY_STAGING_TRICYCLE_READS_ENABLED !== 'true' ||
        (multiTricycle() ? !(await multiActorAllowed(prisma, requesterId, 'USER')) :
          (!passengerId || !driverId || passengerId === driverId || requesterId !== passengerId))
      ) {
        throw new CourseError(
          'Recherche conducteurs STAGING non autorisee',
          403
        );
      }

      const requester = await prisma.user.findUnique({
        where: { id: multiTricycle() ? requesterId : passengerId },
        select: { role: true, isBlocked: true },
      });

      if (
        !requester ||
        requester.role !== 'USER' ||
        requester.isBlocked
      ) {
        throw new CourseError(
          'Passager STAGING non autorise',
          403
        );
      }
    }

    const conducteurs = await prisma.conducteur.findMany({
      where: {
        ...(staging ? { userId: multiTricycle() ? { in: multiDriverIds() } : driverId! } : {}),
        statut: 'DISPONIBLE', disponible: true, isAvailable: true, isVerified: true,
        positionLatitude: { not: null }, positionLongitude: { not: null },
        user: {
          isBlocked: false,
          ...(staging ? { role: 'CONDUCTEUR' as const } : {}),
          ...(multiTricycle() ? { stagingTesterAccess: { is: null } } : {}),
        },
      },
      select: {
        id: true, rating: true, vehiculeType: true,
        positionLatitude: true, positionLongitude: true,
        user: { select: { nom: true, prenom: true, photo: true } },
        tricycle: { select: { modele: true } },
      },
    });
    return conducteurs.map(c => ({
      ...c,
      distanceKm: calculateDistance(lat, lng, c.positionLatitude!, c.positionLongitude!),
    })).filter(c => c.distanceKm <= rayonKm).sort((a, b) => a.distanceKm - b.distanceKm);
  }

  async rateCourse(courseId: string, userId: string, rating: number, comment?: string) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new CourseError('Note entre 1 et 5 requise');
    return prisma.$transaction(async (tx) => {
      const updated = await tx.course.updateMany({
        where: {
          id: courseId, userId, statut: 'TERMINEE',
          conducteurId: { not: null }, noteConducteur: null,
        },
        data: { noteConducteur: rating, commentaire: comment?.trim() || null },
      });
      if (updated.count !== 1) throw new CourseError('Course non éligible ou déjà notée', 409);
      const course = await tx.course.findUniqueOrThrow({ where: { id: courseId } });
      const average = await tx.course.aggregate({
        where: { conducteurId: course.conducteurId!, noteConducteur: { not: null } },
        _avg: { noteConducteur: true },
      });
      if (average._avg.noteConducteur !== null) {
        await tx.conducteur.update({
          where: { id: course.conducteurId! },
          data: { rating: average._avg.noteConducteur, note: average._avg.noteConducteur },
        });
      }
      return tx.course.findUniqueOrThrow({ where: { id: courseId }, include: COURSE_INCLUDE });
    });
  }

  /**
   * Annulation par le passager avant le démarrage de la course.
   * La mise à jour conditionnelle évite de confirmer une course déjà modifiée.
   */
  async annulerCourse(courseId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const course = await tx.course.findUnique({
        where: { id: courseId },
        select: { id: true, userId: true, conducteurId: true, statut: true },
      });

      if (!course) throw new CourseError('Course introuvable', 404);
      if (course.userId !== userId) {
        throw new CourseError('Vous ne pouvez pas annuler cette course', 403);
      }
      if (course.statut !== 'EN_ATTENTE' && course.statut !== 'ACCEPTEE') {
        throw new CourseError('Cette course ne peut plus être annulée', 409);
      }

      const updated = await tx.course.updateMany({
        where: {
          id: course.id,
          userId,
          statut: course.statut,
          conducteurId: course.conducteurId,
          ...(multiTricycle() ? multiCourseWhere() : {}),
        },
        data: { statut: 'ANNULEE' },
      });
      if (updated.count !== 1) {
        throw new CourseError('Course déjà modifiée, actualisez vos informations', 409);
      }

      // Une annulation d'une course attribuée libère le conducteur de cette course.
      // Le retour HORS_LIGNE évite une remise en ligne sans son consentement.
      if (course.conducteurId) {
        const otherActiveCourses = await tx.course.count({
          where: {
            conducteurId: course.conducteurId,
            statut: { in: ['ACCEPTEE', 'EN_COURS'] },
          },
        });
        if (otherActiveCourses === 0) {
          await tx.conducteur.updateMany({
            where: { id: course.conducteurId, statut: 'EN_COURSE' },
            data: {
              statut: 'HORS_LIGNE',
              disponible: false,
              isAvailable: false,
            },
          });
        }
      }

      return tx.course.findUniqueOrThrow({
        where: { id: course.id },
        include: COURSE_INCLUDE,
      });
    });
  }
}
