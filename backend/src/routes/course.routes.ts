import { multiTricycle, multiActorAllowed, multiCourseWhere, stagingPassengerWhere } from '../config/messayTricycleAccess';
import { Router, type Request, type Response, type NextFunction } from 'express';
import prisma from '../config/database';
import { getIO } from '../server';
import { CourseController } from '../controllers/course.controller';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  createCourseSchema,
  rateCourseSchema,
} from '../validators/course.validator';

const router = Router();
const controller = new CourseController();

// Toutes les routes de courses requièrent une authentification.
router.use(authenticate);
router.use((req: Request, res: Response, next: NextFunction): void => {
  if (req.user?.isBlocked) {
    res.status(403).json({ error: 'Votre compte est bloqué' });
    return;
  }
  next();
});

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.param('id', (req: Request, res: Response, next: NextFunction, id: string): void => {
  if (!UUID_PATTERN.test(id)) {
    res.status(400).json({ error: 'Identifiant de course invalide' });
    return;
  }
  next();
});


const STAGING_TRICYCLE_MARKER = 'MESSAY-STAGING-TRICYCLE-TEST:';

router.use(async (req: Request, res: Response, next: NextFunction) => {
  if (process.env.MESSAY_DEPLOY_ENV !== 'staging') {
    next();
    return;
  }

  if (multiTricycle()) {
    try {
      if (!(await multiActorAllowed(prisma, req.user?.id, req.user?.role))) {
        res.status(403).json({ code: 'MESSAY_STAGING_TRICYCLE_FORBIDDEN' });
        return;
      }
    } catch (error) { next(error); return; }
  }

  const creating = req.method === 'POST' && req.path === '/';
  const transition = req.method === 'PATCH'
    ? /^\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/(accepter|demarrer|terminer)$/i.exec(req.path)
    : null;

  const cancelling = multiTricycle() && req.method === 'PATCH' &&
    /^\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/annuler$/i.test(req.path);
  if (!creating && !transition && !cancelling) {
    next();
    return;
  }

  if (process.env.MESSAY_STAGING_TRICYCLE_COURSES_ENABLED !== 'true') {
    res.status(503).json({ code: 'MESSAY_STAGING_COURSES_DISABLED' });
    return;
  }

  if (cancelling) {
    if (req.user?.role !== 'USER') {
      res.status(403).json({ code: 'MESSAY_STAGING_PASSENGER_FORBIDDEN' });
      return;
    }
    // Le service vérifie le propriétaire, le marqueur et le statut atomiquement.
    next();
    return;
  }

  const passengerId =
    process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;
  const driverId =
    process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;

  if (!multiTricycle() && (!passengerId || !driverId || passengerId === driverId)) {
    res.status(503).json({ code: 'MESSAY_STAGING_IDENTITIES_MISSING' });
    return;
  }

  if (creating) {
    if (req.user?.role !== 'USER' || (!multiTricycle() && req.user?.id !== passengerId)) {
      res.status(403).json({ code: 'MESSAY_STAGING_PASSENGER_FORBIDDEN' });
      return;
    }

    const address = req.body?.departAdresse;

    if (
      typeof address !== 'string' ||
      !address.trim() ||
      address.length > 180
    ) {
      res.status(400).json({ code: 'MESSAY_STAGING_ADDRESS_INVALID' });
      return;
    }

    try {
      const existing = await prisma.course.count({
        where: {
          userId: req.user!.id,
          departAdresse: { startsWith: STAGING_TRICYCLE_MARKER },
          statut: { in: ['EN_ATTENTE', 'ACCEPTEE', 'EN_COURS'] },
        },
      });

      if (existing !== 0) {
        res.status(409).json({
          code: 'MESSAY_STAGING_COURSE_ALREADY_ACTIVE',
        });
        return;
      }

      req.body.departAdresse =
        STAGING_TRICYCLE_MARKER + ' ' + address.trim();

      next();
    } catch (error) {
      next(error);
    }

    return;
  }

  if (req.user?.role !== 'CONDUCTEUR' || (!multiTricycle() && req.user?.id !== driverId)) {
    res.status(403).json({ code: 'MESSAY_STAGING_DRIVER_FORBIDDEN' });
    return;
  }

  try {
    const course = await prisma.course.findUnique({
      where: { ...(multiTricycle() ? multiCourseWhere() : {}), id: transition![1] },
      select: {
        userId: true,
        departAdresse: true,
        conducteur: { select: { userId: true } },
      },
    });

    if (
      !course ||
      (!multiTricycle() && course.userId !== passengerId) ||
      !course.departAdresse.startsWith(STAGING_TRICYCLE_MARKER) ||
      (
        transition![2] !== 'accepter' &&
        course.conducteur?.userId !== req.user!.id
      )
    ) {
      res.status(404).json({
        code: 'MESSAY_STAGING_COURSE_NOT_FOUND',
      });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
});

// Routes statiques AVANT /:id.
router.get('/mine/conducteur', authorize('CONDUCTEUR'), controller.getConducteurCourses);

// Compatibilité historique : ne pas supprimer avant de vérifier les clients BTP.
router.get('/mine/chauffeur', authorize('CHAUFFEUR'), controller.getChauffeurLivraisons);

router.get('/disponibles', authorize('CONDUCTEUR'), controller.getAvailableCourses);
router.get('/nearby-drivers', authorize('USER', 'ADMIN'), controller.findNearbyDrivers);
router.get(
  '/weekly-stats',
  authorize('CONDUCTEUR', 'ADMIN'),
  (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.MESSAY_DEPLOY_ENV === 'staging') {
      const driverId =
        process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;
      const passengerId =
        process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;

      if (
        process.env.MESSAY_STAGING_TRICYCLE_READS_ENABLED !== 'true' ||
        req.user?.role !== 'CONDUCTEUR' ||
        (!multiTricycle() && (!driverId || !passengerId ||
          driverId === passengerId || req.user?.id !== driverId))
      ) {
        res.status(403).json({
          code: 'MESSAY_STAGING_STATS_FORBIDDEN'
        });
        return;
      }
    }

    next();
  },
  controller.getWeeklyStats
);

router.get('/', controller.getUserCourses);
router.post('/', authorize('USER'), validate(createCourseSchema), controller.createCourse);


// Limitation par conducteur/course, dans ce processus serveur.
const gpsHttpThrottle = new Map<
  string,
  { busy: boolean; lastAcceptedAt: number; lastSeenAt: number }
>();
const GPS_HTTP_INTERVAL_MS = 2000;

// GPS HTTPS pour la tache native Android.
// Le JWT authentifie le conducteur ; aucun conducteurId client n'est accepte.
router.post('/:id/location', authorize('CONDUCTEUR'), async (req: Request, res: Response): Promise<void> => {
  const staging = process.env.MESSAY_DEPLOY_ENV === 'staging';

  if (staging && (
    process.env.MESSAY_STAGING_TRICYCLE_SOCKET_ENABLED !== 'true' ||
    (!multiTricycle() && req.user?.id !== process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID)
  )) {
    res.status(403).json({ code: 'GPS_FORBIDDEN' });
    return;
  }

  const { lat, lng } = req.body ?? {};
  if (
    typeof lat !== 'number' || typeof lng !== 'number' ||
    !Number.isFinite(lat) || !Number.isFinite(lng) ||
    lat < -90 || lat > 90 || lng < -180 || lng > 180
  ) {
    res.status(400).json({ code: 'GPS_COORDINATES_INVALID' });
    return;
  }

  const throttleKey = `${req.user!.id}:${req.params.id}`;
  const now = Date.now();

  // Eviter une accumulation illimitee d'anciennes courses.
  if (gpsHttpThrottle.size > 1000) {
    for (const [key, entry] of gpsHttpThrottle) {
      if (!entry.busy && now - entry.lastSeenAt > 600000) {
        gpsHttpThrottle.delete(key);
      }
    }
  }

  const previous = gpsHttpThrottle.get(throttleKey);

  if (
    previous?.busy ||
    (previous && now - previous.lastAcceptedAt < GPS_HTTP_INTERVAL_MS)
  ) {
    res.setHeader('Retry-After', '2');
    res.status(429).json({ code: 'GPS_RATE_LIMITED' });
    return;
  }

  gpsHttpThrottle.set(throttleKey, {
    busy: true,
    lastAcceptedAt: previous?.lastAcceptedAt ?? 0,
    lastSeenAt: now,
  });

  try {
    const conducteur = await prisma.conducteur.findUnique({
      where: { userId: req.user!.id },
      select: {
        id: true,
        isVerified: true,
        user: { select: { isBlocked: true, role: true } },
      },
    });

    if (!conducteur?.isVerified ||
        conducteur.user.isBlocked ||
        conducteur.user.role !== 'CONDUCTEUR') {
      res.status(403).json({ code: 'GPS_DRIVER_FORBIDDEN' });
      return;
    }

    const updated = await prisma.course.updateMany({
      where: {
        id: req.params.id,
        conducteurId: conducteur.id,
        statut: { in: ['ACCEPTEE', 'EN_COURS'] },
        ...(staging ? stagingPassengerWhere() : {}),
      },
      data: {
        positionLiveLatitude: lat,
        positionLiveLongitude: lng,
      },
    });

    if (updated.count !== 1) {
      res.status(404).json({ code: 'GPS_ACTIVE_COURSE_NOT_FOUND' });
      return;
    }

    const course = await prisma.course.findUnique({
      where: { id: req.params.id },
      select: { userId: true, conducteurId: true, statut: true },
    });

    if (!course || course.conducteurId !== conducteur.id ||
        !['ACCEPTEE', 'EN_COURS'].includes(course.statut)) {
      res.status(409).json({ code: 'GPS_COURSE_NO_LONGER_ACTIVE' });
      return;
    }

    const throttle = gpsHttpThrottle.get(throttleKey);
    if (throttle) {
      throttle.lastAcceptedAt = Date.now();
    }

    const event = {
      courseId: req.params.id,
      rideId: req.params.id,
      driverId: conducteur.id,
      lat,
      lng,
      timestamp: new Date().toISOString(),
    };

    getIO()
      .to(`user-${course.userId}`)
      .to(`course-${req.params.id}`)
      .emit('driver_location', event);

    res.status(200).json({ ok: true, courseId: req.params.id });
  } catch (error) {
    console.error('[HTTP/DRIVER-GPS]', error);
    res.status(500).json({ code: 'GPS_UPDATE_FAILED' });
  } finally {
    const throttle = gpsHttpThrottle.get(throttleKey);
    if (throttle) {
      throttle.busy = false;
      throttle.lastSeenAt = Date.now();
    }
  }
});

router.get('/:id', controller.getCourseById);
router.post('/:id/rate', authorize('USER'), validate(rateCourseSchema), controller.rateCourse);

router.patch('/:id/accepter', authorize('CONDUCTEUR'), controller.accepterCourse);
router.patch('/:id/demarrer', authorize('CONDUCTEUR'), controller.demarrerCourse);
router.patch('/:id/terminer', authorize('CONDUCTEUR'), controller.terminerCourse);

// Requiert CourseController.annulerCourse et CourseService.annulerCourse.
// Ne pas confirmer une annulation avant le statut ANNULEE enregistré côté serveur.
router.patch('/:id/annuler', authorize('USER'), controller.annulerCourse);

export default router;
