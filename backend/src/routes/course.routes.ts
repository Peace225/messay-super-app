import { Router, type Request, type Response, type NextFunction } from 'express';
import prisma from '../config/database';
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

  const creating = req.method === 'POST' && req.path === '/';
  const transition = req.method === 'PATCH'
    ? /^\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/(accepter|demarrer|terminer)$/i.exec(req.path)
    : null;

  if (!creating && !transition) {
    next();
    return;
  }

  if (process.env.MESSAY_STAGING_TRICYCLE_COURSES_ENABLED !== 'true') {
    res.status(503).json({ code: 'MESSAY_STAGING_COURSES_DISABLED' });
    return;
  }

  const passengerId =
    process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;
  const driverId =
    process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;

  if (!passengerId || !driverId || passengerId === driverId) {
    res.status(503).json({ code: 'MESSAY_STAGING_IDENTITIES_MISSING' });
    return;
  }

  if (creating) {
    if (req.user?.id !== passengerId || req.user?.role !== 'USER') {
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
          userId: passengerId,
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

  if (req.user?.id !== driverId || req.user?.role !== 'CONDUCTEUR') {
    res.status(403).json({ code: 'MESSAY_STAGING_DRIVER_FORBIDDEN' });
    return;
  }

  try {
    const course = await prisma.course.findUnique({
      where: { id: transition![1] },
      select: {
        userId: true,
        departAdresse: true,
        conducteur: { select: { userId: true } },
      },
    });

    if (
      !course ||
      course.userId !== passengerId ||
      !course.departAdresse.startsWith(STAGING_TRICYCLE_MARKER) ||
      (
        transition![2] !== 'accepter' &&
        course.conducteur?.userId !== driverId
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
router.get('/weekly-stats', authorize('CONDUCTEUR', 'ADMIN'), controller.getWeeklyStats);

router.get('/', controller.getUserCourses);
router.post('/', authorize('USER'), validate(createCourseSchema), controller.createCourse);

router.get('/:id', controller.getCourseById);
router.post('/:id/rate', authorize('USER'), validate(rateCourseSchema), controller.rateCourse);

router.patch('/:id/accepter', authorize('CONDUCTEUR'), controller.accepterCourse);
router.patch('/:id/demarrer', authorize('CONDUCTEUR'), controller.demarrerCourse);
router.patch('/:id/terminer', authorize('CONDUCTEUR'), controller.terminerCourse);

// Requiert CourseController.annulerCourse et CourseService.annulerCourse.
// Ne pas confirmer une annulation avant le statut ANNULEE enregistré côté serveur.
router.patch('/:id/annuler', authorize('USER'), controller.annulerCourse);

export default router;
