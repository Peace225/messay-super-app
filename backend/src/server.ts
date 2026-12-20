import { multiTricycle, multiActorAllowed, multiCourseWhere, stagingPassengerWhere } from './config/messayTricycleAccess';
import './config/messayBootstrap';
import adminCompaniesRouter from './routes/adminCompanies.routes';

import express, {
  type Application,
  type Request,
  type Response,
} from 'express';
import cors, { type CorsOptions } from 'cors';
import helmet from 'helmet';
import { createServer } from 'http';
import {
  Server as SocketIOServer,
  type Socket,
} from 'socket.io';
import swaggerUi from 'swagger-ui-express';
import prisma from './config/database';
import { isMessayStagingAccountAllowed } from './config/messayStagingAccess';
import { stagingRegistrationEnabled } from './config/stagingRegistration';
import { creerRouterBilletQrPassager } from './routes/messayBilletQr.routes';
import { verifyAccessToken } from './utils/jwt';
import { authenticate, authorize } from './middleware/auth';
import swaggerSpec from './config/swagger';
import routes from './routes';

// MESSAY Mobile — réservations STAGING et PRODUCTION, routes séparées.
import { interurbainReservationRouter } from './routes/interurbainReservation.routes';
import { interurbainReservationProductionRouter } from './routes/interurbainReservationProduction.routes';
import { interurbainPaiementProductionRouter } from './routes/interurbainPaiementProduction.routes';
import { interurbainGeniusPayWebhookRouter } from './routes/interurbainGeniusPayWebhook.routes';
import { interurbainLocalStagingRouter } from './routes/interurbainLocalStaging.routes';
import { messayDemoLocalRouter } from './routes/messayDemoLocal.routes';
import logistiqueRoutes from './routes/logistique.routes';
import profileRoutes from './routes/profile.routes';
import adminTransportRoutes from './routes/adminTransport.routes';

// MESSAY PRO : bus interurbains et planification des gares.



import {
  errorHandler,
  notFound,
} from './middleware/errorHandler';

// MESSAY PUSH : registre des appareils, accessible via API authentifiée.
import { pushDevicesRouter } from './routes/pushDevices.routes';
import {
  demarrerMessayGeniusPayScheduler,
  arreterMessayGeniusPayScheduler,
} from './services/messayGeniusPayScheduler.service';
import adminGeniusPayFinanceRouter from './routes/adminGeniusPayFinance.routes';


// Une seule instance Prisma pour l'ensemble du backend
export { prisma };
const app: Application = express();

const messayStaging =
  process.env.MESSAY_DEPLOY_ENV === 'staging';

// Premier deploiement STAGING : diagnostic uniquement.
// Aucun compte, reservation ou paiement accessible publiquement.
if (messayStaging) {
  app.use((req, res, next) => {
    // Autoriser seulement les routes DEMO existantes.
    // Leurs contrôles JWT, Neon et SQL restent obligatoires.
    const allowedDemoRoute =
      (req.method === 'POST' &&
        (req.path === '/api/interurbain/mobile/demo/reservations' ||
         req.path === '/api/interurbain/mobile/demo/billets')) ||
      (req.method === 'GET' &&
        (req.path === '/api/interurbain/mobile/demo/billets' ||
         req.path === '/api/interurbain/mobile/demo/departs'));

    // Auth passager de test, désactivée par défaut.
    // Ne jamais ouvrir OTP ni inscription historique ici.
    // STAGING : consultations tricycle uniquement.
    // Aucun POST, PATCH, DELETE ni Socket.IO.
    // STAGING : autorisation HTTP limitee a la disponibilite.
    const allowedStagingTricycleAvailability =
      process.env.MESSAY_STAGING_TRICYCLE_AVAILABILITY_ENABLED === 'true' &&
      req.method === 'PATCH' &&
      req.path === '/api/conducteurs/me/disponibilite';


    const allowedStagingTricycleCourse =
      process.env.MESSAY_STAGING_TRICYCLE_COURSES_ENABLED === 'true' &&
      (
        (req.method === 'POST' && req.path === '/api/courses') ||
        (req.method === 'GET' &&
          /^\/api\/courses\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(req.path)) ||
        (req.method === 'PATCH' &&
          /^\/api\/courses\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/(accepter|demarrer|terminer)$/i.test(req.path)) ||
        (multiTricycle() && req.method === 'PATCH' &&
          /^\/api\/courses\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/annuler$/i.test(req.path))
      );

    // GPS HTTPS : uniquement pendant les campagnes STAGING autorisees.
    const allowedStagingTricycleGpsHttp =
      process.env.MESSAY_STAGING_TRICYCLE_SOCKET_ENABLED === 'true' &&
      req.method === 'POST' &&
      /^\/api\/courses\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/location$/i.test(req.path);

    // MESSAY STAGING : calcul routier authentifie uniquement.
    const allowedStagingRouting =
      process.env.MESSAY_STAGING_ROUTING_ENABLED === 'true' &&
      req.method === 'POST' &&
      req.path === '/api/itineraires/route';

    const allowedStagingTricycleRead =
      process.env.MESSAY_STAGING_TRICYCLE_READS_ENABLED === 'true' &&
      req.method === 'GET' &&
      [
        '/api/conducteurs/me/disponibilite',
        '/api/courses',
        '/api/courses/mine/conducteur',
        '/api/courses/weekly-stats',
        '/api/courses/disponibles',
      ].includes(req.path)
      || (
        process.env.MESSAY_STAGING_TRICYCLE_READS_ENABLED === 'true' &&
        req.method === 'GET' &&
        req.path === '/api/courses/nearby-drivers'
      );

    const allowedStagingPassengerAuth =
      process.env.MESSAY_STAGING_PASSENGER_AUTH_ENABLED === 'true' &&
      (
        (req.method === 'POST' &&
          (req.path === '/api/auth/login' ||
           req.path === '/api/auth/refresh')) ||
        (req.method === 'GET' &&
          req.path === '/api/auth/me')
      );

    const allowedStagingRegistration = stagingRegistrationEnabled() &&
      req.method === 'POST' && req.path === '/api/auth/passenger/register';

    if (
      allowedStagingRegistration ||
      allowedStagingTricycleCourse ||
      allowedStagingTricycleGpsHttp ||
      allowedStagingTricycleAvailability ||
      allowedStagingRouting ||
      allowedStagingTricycleRead ||
      allowedDemoRoute ||
      allowedStagingPassengerAuth ||
      (req.path === '/health' &&
       (req.method === 'GET' || req.method === 'HEAD')) ||
      (req.method === 'GET' &&
       (req.path === '/api/interurbain/catalogue' ||
        req.path === '/api/interurbain/compagnies'))
    ) {
      next();
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({
      code: 'MESSAY_STAGING_LOCKED',
      message: 'Environnement de test en preparation.'
    });
  });
}

// STAGING : refuser les endpoints financiers avant tout routeur.
if (messayStaging) {
  app.use((req, res, next) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(req.path).toLowerCase();
    } catch {
      res.status(400).json({ code: 'INVALID_PATH' });
      return;
    }

    const financialPath =
      /(^|\/)(paiements?|payments?|geniuspay|cinetpay|stripe|checkout|webhooks?|payouts?|withdrawals?|cashout|payer|pay|finance|wallet|portefeuille)(\/|$)/i;

    if (financialPath.test(pathname)) {
      res.status(503).json({
        code: 'PAIEMENT_REEL_DESACTIVE_STAGING',
        message: 'Les paiements reels sont indisponibles en demonstration.'
      });
      return;
    }

    next();
  });
}

// Refus de démarrer STAGING sur une base ou avec des secrets non autorisés.


// Test local uniquement : aucun module exigeant les secrets Supabase Cloud n'est charge.
// Refus strict si la base ne correspond pas au clone Docker audite.
const messayLocalWithoutCloud = (() => {
  if (process.env.MESSAY_LOCAL_WITHOUT_CLOUD !== 'true') return false;
  const local = process.env.NODE_ENV === 'development' &&
    (['DATABASE_URL', 'DIRECT_URL'] as const).every(name => {
      try {
        const u = new URL(process.env[name] || '');
        return (u.hostname === '127.0.0.1' || u.hostname === 'localhost') &&
          u.port === '54322' &&
          decodeURIComponent(u.pathname) === '/messay_preprod_clone';
      } catch { return false; }
    });
  if (!local) throw new Error('MESSAY_LOCAL_WITHOUT_CLOUD refuse : base Docker locale exacte obligatoire.');
  console.warn('[MESSAY] Mode Docker local : routes compagnie Cloud et catalogue Cloud indisponibles (503).');
  return true;
})();

// ============================================================
// PROXY INVERSE RENDER — IP CLIENT POUR LA LIMITATION OTP
// ============================================================
// Render définit RENDER='true' pour les services hébergés.
// Le réglage 1 suppose un seul proxy de confiance entre le client
// et Express. Il doit être confirmé après déploiement en contrôlant
// req.ip et les en-têtes de transfert sur une route de diagnostic
// temporaire et protégée, sans journaliser d'informations sensibles.
// En local, les en-têtes X-Forwarded-* ne sont pas considérés fiables.
app.set('trust proxy', process.env.RENDER === 'true' ? 1 : false);
const httpServer = createServer(app);

// ============================================================
// 1. CONFIGURATION CORS
// ============================================================
const developmentOrigins = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8081',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8081',
];
const corsOrigins = (
  process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',')
    : process.env.NODE_ENV === 'production'
      ? []
      : developmentOrigins
)
  .map(value => value.trim().replace(/\/+$/, ''))
  .filter(Boolean);
if (corsOrigins.includes('*')) {
  throw new Error(
    'CORS_ORIGIN ne doit pas contenir "*" lorsque credentials=true'
  );
}
if (
  process.env.NODE_ENV === 'production' &&
  process.env.MESSAY_DEPLOY_ENV !== 'staging' &&
  corsOrigins.length === 0
) {
  throw new Error(
    'CORS_ORIGIN doit contenir les domaines autorisés en production'
  );
}
const authorizedOrigins = new Set(corsOrigins);
const originAllowed = (origin?: string): boolean =>
  !origin ||
  authorizedOrigins.has(origin.replace(/\/+$/, ''));
const corsOptions: CorsOptions = {
  origin: (origin, callback) =>
    callback(null, originAllowed(origin)),
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
};

// ============================================================
// 2. INITIALISATION SOCKET.IO
// ============================================================
const io = new SocketIOServer(httpServer, {
  cors: corsOptions,
  allowRequest: (request, callback) => {
    callback(null, originAllowed(request.headers.origin));
  },
  transports: ['websocket', 'polling'],
  maxHttpBufferSize: 100_000,
});
export const getIO = (): SocketIOServer => io;

// ============================================================
// 3. MIDDLEWARES EXPRESS
// ============================================================
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors(corsOptions));
// Réception GeniusPay : AVANT express.json(), qui altérerait le corps brut
// nécessaire à la vérification de la signature. INBOX seulement, désactivée
// par défaut, sans émission de billets ni confirmation financière.
if (!messayStaging) {
  app.use('/api/interurbain/webhooks/geniuspay', interurbainGeniusPayWebhookRouter);
}
app.use(express.json({ limit: '1mb' }));
app.use(
  express.urlencoded({
    extended: true,
    limit: '1mb',
  })
);

// ============================================================
// 4. HEALTH CHECK
// ============================================================
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

// ============================================================
// 5. ROUTES EXISTANTES
// ============================================================
app.use('/api/logistique', logistiqueRoutes);
if (
  process.env.NODE_ENV !== 'production' ||
  process.env.ENABLE_API_DOCS === 'true'
) {
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec)
  );
}

// ============================================================
// 6. STATISTIQUES FINANCIÈRES
// ============================================================
app.get(
  '/api/finance/stats',
  authenticate,
  authorize('ADMIN'),
  async (_req: Request, res: Response): Promise<void> => {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const [
        entrees,
        entreesJour,
        sorties,
        courses,
        conducteurs,
        flotteActive,
        flotteTotal,
        maintenance,
        ticketsJour,
        alertes,
      ] = await Promise.all([
        prisma.transaction.aggregate({
          _sum: { montant: true },
          where: {
            type: 'ENTREE',
            statut: 'VALIDE',
          },
        }),
        prisma.transaction.aggregate({
          _sum: { montant: true },
          where: {
            type: 'ENTREE',
            statut: 'VALIDE',
            createdAt: { gte: today },
          },
        }),
        prisma.transaction.aggregate({
          _sum: { montant: true },
          where: {
            type: 'SORTIE',
            statut: 'VALIDE',
          },
        }),
        prisma.course.count({
          where: { statut: 'TERMINEE' },
        }),
        prisma.conducteur.count({
          where: {
            isVerified: true,
            disponible: true,
            isAvailable: true,
            statut: 'DISPONIBLE',
            user: { isBlocked: false },
          },
        }),
        prisma.tricycle.count({
          where: { status: 'DISPONIBLE' },
        }),
        prisma.tricycle.count(),
        prisma.tricycle.count({
          where: { status: 'MAINTENANCE' },
        }),
        prisma.ticket.count({
          where: {
            createdAt: { gte: today },
            statut: 'PAYE',
          },
        }),
        prisma.supportTicket.count({
          where: { statut: 'OUVERT' },
        }),
      ]);
      const revenuTotal = entrees._sum.montant ?? 0;
      const revenuJour = entreesJour._sum.montant ?? 0;
      const depenses = sorties._sum.montant ?? 0;
      res.status(200).json({
        revenuTotal,
        revenuJour,
        depenses,
        benefice: revenuTotal - depenses,
        commissions: null,
        totalCourses: courses,
        chauffeursActifs: conducteurs,
        flotteActive,
        flotteTotal,
        maintenance,
        ticketsJour,
        alertes,
        uptime: null,
        uptimeSeconds: Math.floor(process.uptime()),
        note:
          'Montants issus des transactions validées ; billetterie non consolidée.',
      });
    } catch (error) {
      console.error('[FINANCE/STATS]', error);
      res.status(500).json({
        error: 'Impossible de charger les statistiques',
      });
    }
  }
);

// ============================================================
// 7. TRANSACTIONS FINANCIÈRES
// ============================================================
app.get(
  '/api/finance/transactions',
  authenticate,
  authorize('ADMIN'),
  async (req: Request, res: Response): Promise<void> => {
    const rawLimit = req.query.limit;
    const limit =
      rawLimit === undefined ? 50 : Number(rawLimit);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      res.status(400).json({
        error: 'limit doit être un entier entre 1 et 100',
      });
      return;
    }
    try {
      const transactions =
        await prisma.transaction.findMany({
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            conducteur: {
              select: {
                id: true,
                user: {
                  select: {
                    nom: true,
                    prenom: true,
                  },
                },
              },
            },
          },
        });
      res.status(200).json(transactions);
    } catch (error) {
      console.error('[FINANCE/TRANSACTIONS]', error);
      res.status(500).json({
        error: 'Impossible de charger les transactions',
      });
    }
  }
);

// Routes du profil : doivent être montées avant le routeur général.
// URL : /api/users/me/photo et /api/users/me/deletion-request
app.use('/api/users/me', profileRoutes);
// Routes d'administration tricycle : protégées dans adminTransport.routes.ts.
// Monter avant le routeur principal /api et les gestionnaires 404.
app.use('/api/admin/transport', adminTransportRoutes);

// ============================================================
// MESSAY PRO — ROUTES PRIVÉES AVEC AUTORISATIONS CENTRALISÉES
// ============================================================
// L'activation d'une invitation utilise Supabase Auth, mais ne demande
// pas encore de rôle actif dans une compagnie.
// Inscription/consultation du statut : JWT Supabase vérifié dans le routeur, avant les routes privées.
if (messayLocalWithoutCloud || messayStaging) {
  const unavailable = (_req: Request, res: Response) => {
    res.status(503).json({ code: 'SERVICE_CLOUD_DESACTIVE_EN_LOCAL',
      message: 'Module compagnie Supabase Cloud désactivé pour les essais Docker locaux.' });
  };
  app.use('/api/company-onboarding', unavailable);
  app.use('/api/company-dashboard', unavailable);
} else {
  const companySelfRegistrationRouter = require('./routes/companySelfRegistration.routes').default;
  const {
    companyDashboardGaresRouter, messayInvitationActivationRouter,
    requireMessayCompanyAccess, messayCompanyDashboardErrorHandler,
  } = require('./routes/companyDashboardGares.routes');
  const { messayBusRouter } = require('./routes/messayBus.routes');
  const { garePlanningRouter } = require('./routes/garePlaning.routes');
  const { messayEmbarquementRouter } = require('./routes/messayEmbarquement.routes');
  const { messayChauffeursInterurbainsRouter } = require('./routes/messayChauffeursInterurbains.routes');
  app.use('/api/company-onboarding', companySelfRegistrationRouter);
  app.use('/api/company-dashboard', messayInvitationActivationRouter);

  // Le middleware partage l'identité Supabase et les droits relus en SQL
  // avec les routeurs privés montés en dessous, sans se fier au frontend.
  app.use('/api/company-dashboard', requireMessayCompanyAccess);

  // Gares, équipes, invitations, transactions et rapports.
  app.use('/api/company-dashboard', companyDashboardGaresRouter);
  // Bus, affectations et réservations des sièges.
  app.use('/api/company-dashboard', messayBusRouter);
  // Planning des gares.
  app.use('/api/company-dashboard', garePlanningRouter);
  app.use('/api/company-dashboard', messayEmbarquementRouter);
  // Registre des chauffeurs de bus (distinct des tricycles).
  app.use('/api/company-dashboard', messayChauffeursInterurbainsRouter);
  // Respecter les statuts HTTP métier (401, 403, 404, 409, etc.).
  app.use('/api/company-dashboard', messayCompanyDashboardErrorHandler);
}

// MESSAY Mobile — réservations techniques, séparées par environnement.
// STAGING/DEV : aucune écriture sur le projet de production.
// PRODUCTION : route dédiée, désactivée tant que les garanties SQL
// et MESSAY_PROD_RESERVATIONS_ENABLED ne sont pas validées.
// Ne crée ni paiement ni billet et ne choisit pas de siège.
// Monter AVANT le catalogue et les gestionnaires de 404.
if (process.env.MESSAY_DEPLOY_ENV === 'staging') {
  // Billetterie fictive uniquement : aucune route de paiement réel.
  app.use('/api/interurbain', messayDemoLocalRouter);
} else if (process.env.NODE_ENV === 'development') {
  app.use('/api/interurbain', messayDemoLocalRouter);
  app.use('/api/interurbain', interurbainLocalStagingRouter);
  app.use('/api/interurbain', interurbainReservationRouter);
} else if (
  process.env.NODE_ENV === 'production' &&
  process.env.MESSAY_DEPLOY_ENV !== 'staging'
) {
  app.use('/api/interurbain', interurbainReservationProductionRouter);
  // Contrat mobile connu ; HTTP 503 maintenu jusqu'aux migrations financières.
  app.use('/api/interurbain', interurbainPaiementProductionRouter);
  app.use('/api/admin/geniuspay-finance', adminGeniusPayFinanceRouter);
}
// Catalogue commun, en lecture seule, pour le mobile et les dashboards.
// Consultation read-only des billets QR authentifies (OFF par defaut).
app.use('/api/interurbain/billets', creerRouterBilletQrPassager(prisma));
if (messayStaging) {
  const { interurbainCatalogueNeonStagingRouter } = require('./routes/interurbainCatalogueNeonStaging.routes');
  app.use('/api/interurbain', interurbainCatalogueNeonStagingRouter);
} else if (messayLocalWithoutCloud) {
  app.use('/api/interurbain/catalogue', (_req: Request, res: Response) => {
    res.status(503).json({ code: 'CATALOGUE_CLOUD_DESACTIVE_EN_LOCAL',
      message: 'Catalogue Supabase Cloud indisponible en mode Docker local.' });
  });
} else {
  const { interurbainCatalogueRouter } = require('./routes/interurbainCatalogue.routes');
  app.use('/api/interurbain', interurbainCatalogueRouter);
}
// MESSAY PUSH : API du registre des appareils (JWT obligatoire dans le routeur).
// Routes disponibles : POST et DELETE /api/push/devices.
// Monter AVANT le routeur général /api et les gestionnaires 404 / erreurs.
app.use('/api/push', pushDevicesRouter);
// Routes principales du backend.
app.use('/api/admin/companies', adminCompaniesRouter);
// MESSAY : routeur routier exclusivement STAGING.
if (
  messayStaging &&
  process.env.MESSAY_STAGING_ROUTING_ENABLED === 'true'
) {
  const itinerairesRouter =
    require('./routes/itineraires.routes').default;

  app.use('/api/itineraires', itinerairesRouter);
}

app.use('/api', routes);

// ============================================================
// 8. TYPES ET UTILITAIRES SOCKET.IO
// ============================================================
type SocketIdentity = {
  userId: string;
  role: string;
  conducteurId?: string;
  expiresAt?: number;
};
const parseCourseId = (input: unknown): string | null => {
  if (!input || typeof input !== 'object') {
    return null;
  }
  const id = (input as { courseId?: unknown }).courseId;
  return typeof id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? id
    : null;
};
const identityOf = (socket: Socket): SocketIdentity =>
  socket.data as SocketIdentity;

// ============================================================
// 9. SALONS DES CONDUCTEURS
// ============================================================
async function updateDriverRoom(
  socket: Socket
): Promise<void> {
  const identity = identityOf(socket);
  if (identity.role !== 'CONDUCTEUR') {
    return;
  }
  const conducteur = await prisma.conducteur.findUnique({
    where: {
      userId: identity.userId,
    },
    select: {
      id: true,
      statut: true,
      disponible: true,
      isAvailable: true,
      isVerified: true,
      user: {
        select: {
          isBlocked: true,
          role: true,
        },
      },
    },
  });
  socket.leave('drivers-room');
  if (
    !conducteur ||
    conducteur.user.isBlocked ||
    conducteur.user.role !== 'CONDUCTEUR'
  ) {
    socket.disconnect(true);
    return;
  }
  identity.conducteurId = conducteur.id;
  socket.join(`driver-${conducteur.id}`);
  if (
    conducteur.isVerified &&
    conducteur.statut === 'DISPONIBLE' &&
    conducteur.disponible &&
    conducteur.isAvailable
  ) {
    socket.join('drivers-room');
  }
}

// ============================================================
// 10. AUTHENTIFICATION SOCKET.IO PAR JWT
// ============================================================
io.use(async (socket, next) => {
  if (
    messayStaging &&
    process.env.MESSAY_STAGING_TRICYCLE_SOCKET_ENABLED !== 'true'
  ) {
    return next(new Error('MESSAY_STAGING_SOCKET_DISABLED'));
  }

  try {
    const token: unknown = socket.handshake.auth?.token;
    if (
      typeof token !== 'string' ||
      !token.trim()
    ) {
      return next(
        new Error('Authentification Socket.IO requise')
      );
    }
    const payload = verifyAccessToken(token);
    if (
      !payload ||
      typeof payload.userId !== 'string' ||
      !payload.userId
    ) {
      return next(
        new Error('Session Socket.IO invalide')
      );
    }
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        role: true,
        isBlocked: true,
      },
    });
    if (!user || user.isBlocked) {
      return next(
        new Error('Utilisateur non autorisé')
      );
    }
    if (messayStaging) {
      if (!(await isMessayStagingAccountAllowed(user.id))) {
        return next(new Error('MESSAY_STAGING_SOCKET_FORBIDDEN'));
      }
      const passenger = process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;
      const driver = process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;
      if (
        multiTricycle()
          ? !(await multiActorAllowed(prisma, user.id, user.role))
          : (!passenger || !driver || passenger === driver ||
             !((user.id === passenger && user.role === 'USER') ||
               (user.id === driver && user.role === 'CONDUCTEUR')))
      ) {
        return next(new Error('MESSAY_STAGING_SOCKET_FORBIDDEN'));
      }
    }
    const expiresAt =
      (payload as { exp?: unknown }).exp;
    socket.data.userId = user.id;
    socket.data.role = user.role;
    if (typeof expiresAt === 'number') {
      socket.data.expiresAt = expiresAt;
    }
    next();
  } catch {
    next(
      new Error('Token Socket.IO invalide ou expiré')
    );
  }
});

// ============================================================
// 11. CONNEXION SOCKET.IO
// ============================================================
io.on('connection', (socket: Socket) => {
  // MESSAY_STAGING_GPS_SOCKET_EVENT_GUARD
  // Restreint les événements entrants aux besoins du test GPS.
  // Aucun changement de comportement en Production.
  if (messayStaging) {
    const passengerEvents = new Set([
      'join-course',
      'leave-course',
    ]);

    const driverEvents = new Set([
      'join-course',
      'leave-course',
      'driver_location',
      'driver-auth',
      'driver:availability:refresh',
    ]);

    // Revalidation des droits, y compris pour les sockets inactifs.
    let checking: Promise<boolean> | undefined;
    const checkAccess = (): Promise<boolean> => {
      if (checking) return checking;
      checking = (async () => {
        try {
          const user = await prisma.user.findUnique({
            where: { id: socket.data.userId },
            select: { id: true, role: true, isBlocked: true },
          });
          const passenger = process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID;
          const driver = process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID;
          return Boolean(socket.connected && user && !user.isBlocked &&
            user.role === socket.data.role &&
            process.env.MESSAY_STAGING_TRICYCLE_SOCKET_ENABLED === 'true' &&
            typeof socket.data.expiresAt === 'number' && socket.data.expiresAt * 1000 > Date.now() &&
            (multiTricycle() ? await multiActorAllowed(prisma, user.id, user.role) :
              (passenger && driver && passenger !== driver &&
                ((user.id === passenger && user.role === 'USER') ||
                 (user.id === driver && user.role === 'CONDUCTEUR')))) &&
            await isMessayStagingAccountAllowed(user.id));
        } catch { return false; }
      })().finally(() => { checking = undefined; });
      return checking;
    };
    const accessTimer = setInterval(() => {
      void checkAccess().then(ok => { if (!ok) socket.disconnect(true); });
    }, 5000);
    accessTimer.unref?.();
    socket.once('disconnect', () => clearInterval(accessTimer));

    socket.use(async (packet, next) => {
      const event = packet[0];
      const allowed = socket.data.role === 'CONDUCTEUR'
        ? driverEvents
        : passengerEvents;

      if (
        typeof event !== 'string' ||
        !allowed.has(event)
      ) {
        return next(
          new Error('MESSAY_STAGING_SOCKET_EVENT_FORBIDDEN')
        );
      }

      if (!(await checkAccess()) || !socket.connected) {
        next(new Error('MESSAY_STAGING_SOCKET_FORBIDDEN'));
        socket.disconnect(true);
        return;
      }
      next();
    });
  }

  const identity = identityOf(socket);
  // Salon privé de l'utilisateur connecté
  socket.join(`user-${identity.userId}`);
  // Salon réservé aux administrateurs
  if (identity.role === 'ADMIN') {
    socket.join('admin-room');
  }
  // Salle du conducteur authentifié
  if (identity.role === 'CONDUCTEUR') {
    void updateDriverRoom(socket).catch(
      (error: unknown) => {
        console.error('[SOCKET/DRIVER]', error);
        socket.disconnect(true);
      }
    );
  }
  // Expiration de la session Socket.IO
  let expiryTimer:
    | ReturnType<typeof setTimeout>
    | undefined;
  if (identity.expiresAt) {
    const msRemaining =
      identity.expiresAt * 1000 - Date.now();
    if (msRemaining <= 0) {
      socket.disconnect(true);
      return;
    }
    expiryTimer = setTimeout(
      () => socket.disconnect(true),
      msRemaining
    );
    expiryTimer.unref?.();
  }
  // ==========================================================
  // 12. AUTHENTIFICATION CONDUCTEUR
  // ==========================================================
  socket.on('driver-auth', async () => {
    if (identity.role !== 'CONDUCTEUR') {
      return;
    }
    try {
      await updateDriverRoom(socket);
    } catch (error) {
      console.error(
        '[SOCKET/DRIVER-AUTH]',
        error
      );
    }
  });
  // Actualiser la disponibilité du conducteur
  socket.on(
    'driver:availability:refresh',
    async () => {
      if (identity.role !== 'CONDUCTEUR') {
        return;
      }
      try {
        await updateDriverRoom(socket);
      } catch (error) {
        console.error(
          '[SOCKET/AVAILABILITY]',
          error
        );
      }
    }
  );
  // ==========================================================
  // 13. SALON ADMINISTRATEUR
  // ==========================================================
  socket.on('join-admin-panel', () => {
    if (identity.role === 'ADMIN') {
      socket.join('admin-room');
    }
  });
  // ==========================================================
  // 14. SUIVI DES COURSES
  // ==========================================================
  socket.on(
    'join-course',
    async (payload: unknown) => {
      const courseId = parseCourseId(payload);
      if (!courseId) {
        return;
      }
      try {
        const course = await prisma.course.findUnique({
          where: { ...(multiTricycle() ? multiCourseWhere() : {}), id: courseId },
          select: {
            userId: true,
            departAdresse: true,
            statut: true,
            conducteur: {
              select: {
                userId: true,
              },
            },
          },
        });
        if (
          !course ||
          (messayStaging && (
            (!multiTricycle() && course.userId !== process.env.MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID) ||
            !course.departAdresse.startsWith('MESSAY-STAGING-TRICYCLE-TEST:') ||
            !['ACCEPTEE', 'EN_COURS'].includes(course.statut)
          ))
        ) {
          return;
        }
        const ownsCourse =
          course.userId === identity.userId ||
          course.conducteur?.userId ===
            identity.userId;
        if (
          identity.role === 'ADMIN' ||
          ownsCourse
        ) {
          socket.join(`course-${courseId}`);
        }
      } catch (error) {
        console.error(
          '[SOCKET/JOIN-COURSE]',
          error
        );
      }
    }
  );
  socket.on(
    'leave-course',
    (payload: unknown) => {
      const courseId = parseCourseId(payload);
      if (courseId) {
        socket.leave(`course-${courseId}`);
      }
    }
  );
  // ==========================================================
  // 14B. POSITION GPS REELLE DU CONDUCTEUR
  // ==========================================================
  // Une mise a jour ne peut provenir que du conducteur affecte.
  // Ne jamais se fier a un conducteurId envoye par le telephone.
  let lastGpsAcceptedAt = 0;
  let gpsUpdateInFlight = false;
  socket.on('driver_location', async (payload: unknown) => {
    if (identity.role !== 'CONDUCTEUR' || gpsUpdateInFlight) return;
    if (messayStaging && (
      process.env.MESSAY_STAGING_TRICYCLE_SOCKET_ENABLED !== 'true' ||
      (!multiTricycle() && identity.userId !== process.env.MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID)
    )) return;
    if (!payload || typeof payload !== 'object') return;
    const data = payload as Record<string, unknown>;
    const courseId = parseCourseId(data);
    const lat = data.lat;
    const lng = data.lng;
    if (
      !courseId ||
      typeof lat !== 'number' || typeof lng !== 'number' ||
      !Number.isFinite(lat) || !Number.isFinite(lng) ||
      lat < -90 || lat > 90 || lng < -180 || lng > 180
    ) {
      socket.emit('driver_location_error', {
        message: 'Identifiant de course ou coordonnees invalides',
      });
      return;
    }
    if (Date.now() - lastGpsAcceptedAt < 2000) return;
    gpsUpdateInFlight = true;
    try {
      const conducteur = await prisma.conducteur.findUnique({
        where: { userId: identity.userId },
        select: {
          id: true,
          isVerified: true,
          user: { select: { isBlocked: true, role: true } },
        },
      });
      if (
        !conducteur || !conducteur.isVerified ||
        conducteur.user.isBlocked || conducteur.user.role !== 'CONDUCTEUR'
      ) return;
      // Mise a jour conditionnelle : une course annulee ou terminee
      // ne doit pas accepter de nouvelle position GPS.
      const result = await prisma.course.updateMany({
        where: {
          id: courseId,
          conducteurId: conducteur.id,
          statut: { in: ['ACCEPTEE', 'EN_COURS'] },
          ...(messayStaging ? stagingPassengerWhere() : {}),
        },
        data: {
          positionLiveLatitude: lat,
          positionLiveLongitude: lng,
        },
      });
      if (result.count !== 1) return;
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { userId: true, conducteurId: true, statut: true },
      });
      if (
        !course || course.conducteurId !== conducteur.id ||
        !['ACCEPTEE', 'EN_COURS'].includes(course.statut)
      ) return;
      lastGpsAcceptedAt = Date.now();
      const event = {
        courseId,
        rideId: courseId,
        driverId: conducteur.id,
        lat,
        lng,
        timestamp: new Date().toISOString(),
      };
      // Union de deux salons : pas de notification dupliquee si le
      // passager a egalement rejoint le salon de sa course.
      io.to(`user-${course.userId}`)
        .to(`course-${courseId}`)
        .emit('driver_location', event);
    } catch (error) {
      console.error('[SOCKET/DRIVER-GPS]', error);
      socket.emit('driver_location_error', {
        message: 'Impossible de mettre a jour la position GPS',
      });
    } finally {
      gpsUpdateInFlight = false;
    }
  });
  // ==========================================================
  // 15. FLOTTE TRICYCLE — ADMIN
  // ==========================================================
  socket.on('tricycles:get-all', async () => {
    if (identity.role !== 'ADMIN') {
      return;
    }
    try {
      const admin = await prisma.user.findUnique({
        where: { id: identity.userId },
        select: {
          role: true,
          isBlocked: true,
        },
      });
      if (
        !admin ||
        admin.isBlocked ||
        admin.role !== 'ADMIN'
      ) {
        socket.disconnect(true);
        return;
      }
      const tricycles =
        await prisma.tricycle.findMany({
          take: 100,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            immatriculation: true,
            status: true,
            batterie: true,
            vitesse: true,
            latitude: true,
            longitude: true,
            derniereActivite: true,
            coursesAujourdhui: true,
            distanceParcourue: true,
            modele: true,
            annee: true,
            createdAt: true,
            conducteur: {
              select: {
                user: {
                  select: {
                    nom: true,
                    prenom: true,
                    telephone: true,
                  },
                },
              },
            },
          },
        });
      socket.emit(
        'tricycles:list',
        tricycles.map(t => ({
          id: t.id,
          immatriculation: t.immatriculation,
          chauffeur: t.conducteur
            ? [
                t.conducteur.user.prenom,
                t.conducteur.user.nom,
              ]
                .filter(Boolean)
                .join(' ')
            : 'Non assigné',
          chauffeurTel:
            t.conducteur?.user.telephone ?? '',
          status: t.status,
          batterie: t.batterie,
          vitesse: t.vitesse,
          position: {
            lat: t.latitude,
            lng: t.longitude,
          },
          derniereActivite: t.derniereActivite,
          coursesAujourdhui: t.coursesAujourdhui,
          distanceParcourue: t.distanceParcourue,
          modele: t.modele,
          annee: t.annee,
          createdAt: t.createdAt,
        }))
      );
    } catch (error) {
      console.error(
        '[SOCKET/TRICYCLES]',
        error
      );
      socket.emit('server:error', {
        message: 'Impossible de charger la flotte',
      });
    }
  });
  // ==========================================================
  // 16. BILLETS INTERURBAINS — ADMIN
  // ==========================================================
  socket.on('tickets:get-today', async () => {
    if (identity.role !== 'ADMIN') {
      return;
    }
    try {
      const admin = await prisma.user.findUnique({
        where: { id: identity.userId },
        select: {
          role: true,
          isBlocked: true,
        },
      });
      if (
        !admin ||
        admin.isBlocked ||
        admin.role !== 'ADMIN'
      ) {
        socket.disconnect(true);
        return;
      }
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const tickets = await prisma.ticket.findMany({
        where: {
          createdAt: { gte: today },
        },
        take: 100,
        orderBy: {
          createdAt: 'desc',
        },
        select: {
          id: true,
          compagnie: true,
          passagerNom: true,
          passagerPrenom: true,
          telephone: true,
          depart: true,
          destination: true,
          dateDepart: true,
          heureDepart: true,
          prix: true,
          siege: true,
          methodePaiement: true,
          statut: true,
          gareDepart: true,
          gareArrivee: true,
        },
      });
      socket.emit(
        'tickets:list',
        tickets.map(t => ({
          id: t.id,
          compagnie: t.compagnie,
          passager: [
            t.passagerPrenom,
            t.passagerNom,
          ]
            .filter(Boolean)
            .join(' '),
          telephone: t.telephone,
          trajet:
            `${t.depart} → ${t.destination}`,
          date: t.dateDepart.toISOString(),
          heure: t.heureDepart,
          prix: t.prix,
          siege: t.siege,
          paiement:
            t.methodePaiement === 'ORANGE_MONEY' ||
            t.methodePaiement === 'MTN_MOMO'
              ? 'MOBILE_MONEY'
              : t.methodePaiement === 'CARTE_BANCAIRE'
                ? 'CARTE'
                : t.methodePaiement === 'WAVE'
                  ? 'WAVE'
                  : 'ESPECES',
          statut: t.statut,
          gareDepart: t.gareDepart ?? '',
          gareArrivee: t.gareArrivee ?? '',
        }))
      );
    } catch (error) {
      console.error(
        '[SOCKET/TICKETS]',
        error
      );
      socket.emit('server:error', {
        message: 'Impossible de charger les billets',
      });
    }
  });
  // ==========================================================
  // 17. DÉCONNEXION
  // ==========================================================
  socket.on('disconnect', () => {
    if (expiryTimer) {
      clearTimeout(expiryTimer);
    }
    if (identity.role === 'ADMIN') {
      return;
    }
    io.to('admin-room').emit(
      'client:disconnected',
      { id: identity.userId }
    );
  });
});

// ============================================================
// 18. ERREURS EXPRESS
// ============================================================
app.use(notFound);
app.use(errorHandler);

// ============================================================
// 19. DÉMARRAGE DU SERVEUR
// ============================================================
const PORT = Number(
  process.env.PORT || '10000'
);
if (
  !Number.isInteger(PORT) ||
  PORT < 1 ||
  PORT > 65535
) {
  throw new Error('PORT invalide');
}
const HOST =
  process.env.MESSAY_LOCAL_HTTP_TEST === 'true'
    ? '127.0.0.1'
    : '0.0.0.0';

httpServer.listen(PORT, HOST, () => {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.MESSAY_DEPLOY_ENV !== 'staging'
  ) {
    demarrerMessayGeniusPayScheduler();
  }
  console.log(
    `🚀 MESSAY API opérationnelle sur le port ${PORT}`
  );
});

// ============================================================
// 20. ARRÊT PROPRE DU SERVEUR
// ============================================================
let stopping = false;
async function shutdown(
  signal: string
): Promise<void> {
  if (stopping) {
    return;
  }
  stopping = true;
  console.log(
    `[MESSAY] Arrêt propre : ${signal}`
  );
  io.disconnectSockets(true);

  const closeHttp = new Promise<void>((resolve, reject) => {
    httpServer.close((error?: Error) => {
      if (error) reject(error);
      else resolve();
    });
  });

  try {
    await Promise.all([
      arreterMessayGeniusPayScheduler(),
      closeHttp,
    ]);

    await prisma.$disconnect();
    process.exitCode = 0;
  } catch (error) {
    console.error('[MESSAY/SHUTDOWN]', error);
    process.exitCode = 1;
  }
}
process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.once('SIGINT', () => {
  void shutdown('SIGINT');
});
export { app, httpServer };
