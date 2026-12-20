import { multiTricycle, multiActorAllowed } from '../config/messayTricycleAccess';
import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from 'express';

import { rateLimit } from 'express-rate-limit';

import prisma from '../config/database';
import { authenticate } from '../middleware/auth';

import {
  fetchRoadRoute,
  roadRouteRequestSchema,
  RoadRouteError,
} from '../services/roadRoute.service';

const router = Router();

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

router.use((_req, res, next) => {
  if (
    process.env.MESSAY_DEPLOY_ENV !== 'staging' ||
    process.env.MESSAY_STAGING_ROUTING_ENABLED !== 'true'
  ) {
    res.status(503).json({
      code: 'MESSAY_ROUTING_DISABLED',
    });
    return;
  }

  next();
});

router.use(authenticate);

router.use(async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (multiTricycle()) {
    try {
      if (await multiActorAllowed(prisma, req.user?.id, req.user?.role)) {
        next();
      } else {
        res.status(403).json({ code: 'MESSAY_ROUTING_FORBIDDEN' });
      }
    } catch (error) { next(error); }
    return;
  }

  const passengerId =
    process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;

  const driverId =
    process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;

  if (!passengerId || !driverId || passengerId === driverId) {
    res.status(503).json({
      code: 'MESSAY_ROUTING_IDENTITIES_MISSING',
    });
    return;
  }

  const allowed =
    !req.user?.isBlocked &&
    (
      (
        req.user?.role === 'USER' &&
        req.user.id === passengerId
      ) ||
      (
        req.user?.role === 'CONDUCTEUR' &&
        req.user.id === driverId
      )
    );

  if (!allowed) {
    res.status(403).json({
      code: 'MESSAY_ROUTING_FORBIDDEN',
    });
    return;
  }

  next();
});

const userLimiter = rateLimit({
  windowMs: 60_000,
  limit: 6,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => req.user!.id,
  message: {
    code: 'MESSAY_ROUTING_USER_LIMIT',
  },
});

const globalLimiter = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: () => 'messay-routing-global',
  message: {
    code: 'MESSAY_ROUTING_GLOBAL_LIMIT',
  },
});

const dailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: 300,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: () => 'messay-routing-daily',
  message: {
    code: 'MESSAY_ROUTING_DAILY_LIMIT',
  },
});

function directDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const rad = (n: number) => n * Math.PI / 180;

  const lat = rad(b.latitude - a.latitude);
  const lng = rad(b.longitude - a.longitude);

  const h =
    Math.sin(lat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
    Math.cos(rad(b.latitude)) *
    Math.sin(lng / 2) ** 2;

  return 6371 * 2 * Math.asin(
    Math.sqrt(Math.min(1, Math.max(0, h)))
  );
}

router.post(
  '/route',
  userLimiter,
  globalLimiter,
  dailyLimiter,
  async (req: Request, res: Response): Promise<void> => {
    const parsed = roadRouteRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        code: 'MESSAY_ROUTING_INVALID_INPUT',
      });
      return;
    }

    const { origin, destination } = parsed.data;

    if (directDistanceKm(origin, destination) > 120) {
      res.status(400).json({
        code: 'MESSAY_ROUTING_DISTANCE_EXCEEDED',
      });
      return;
    }

    try {
      const route = await fetchRoadRoute(
        origin,
        destination
      );

      res.status(200).json(route);
    } catch (error) {
      if (error instanceof RoadRouteError) {
        res.status(error.status).json({
          code: error.code,
        });
        return;
      }

      res.status(500).json({
        code: 'MESSAY_ROUTING_INTERNAL_ERROR',
      });
    }
  }
);

export default router;
