/**
 * Billetterie de démonstration LOCAL uniquement, non déployable telle quelle.
 * Endpoint distinct de la billetterie financière; pas de GeniusPay,
 * pas d'insertion dans public.tickets et QR incompatibles avec la production.
 */
import { Router, type Request, type Response, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { Prisma } from '@prisma/client';
import prisma from '../config/database';
import { isMessayStagingNeon } from '../config/messayStaging.guard';
import { authenticate, authorize } from '../middleware/auth';

export const messayDemoLocalRouter = Router();
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const LOCAL_DB = 'postgresql://postgres:postgres@127.0.0.1:54322/messay_bloc3_qa?schema=public';
const allowed = () =>
  process.env.MESSAY_DEMO_ENABLED === 'true' &&
  (
    (
      process.env.NODE_ENV === 'development' &&
      process.env.MESSAY_DEPLOY_ENV === 'local' &&
      process.env.MESSAY_LOCAL_HTTP_TEST === 'true' &&
      process.env.RENDER !== 'true' &&
      process.env.DATABASE_URL === LOCAL_DB &&
      process.env.DIRECT_URL === LOCAL_DB
    ) ||
    (
      process.env.NODE_ENV === 'production' &&
      process.env.MESSAY_DEPLOY_ENV === 'staging' &&
      isMessayStagingNeon()
    )
  );

const localOnly: RequestHandler = (_req, res, next) => {
  if (!allowed()) { res.status(404).json({ code: 'NOT_FOUND' }); return; }
  next();
};

// Les ecritures distantes sont reservees aux passagers de test.
const demoTestUserIds = (): Set<string> =>
  new Set(
    (process.env.MESSAY_DEMO_TEST_USER_IDS ?? '')
      .split(',')
      .map(id => id.trim().toLowerCase())
      .filter(id => UUID.test(id))
  );

const remoteDemoAllowed = (req: Request): boolean =>
  process.env.MESSAY_DEPLOY_ENV === 'staging' &&
  process.env.RENDER === 'true' &&
  process.env.MESSAY_LOCAL_HTTP_TEST !== 'true' &&
  process.env.MESSAY_DEMO_REMOTE_TEST_ENABLED === 'true' &&
  req.user?.role === 'USER' &&
  typeof req.user?.id === 'string' &&
  (
    demoTestUserIds().has(req.user.id.toLowerCase()) ||
    (
      // Les comptes invites sont controles en base par authenticate.
      // Le mode local conserve son allowlist explicite.
      process.env.MESSAY_DEPLOY_ENV === 'staging' &&
      process.env.MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED === 'true'
    )
  );

const demoWritesAllowed = (req: Request): boolean =>
  allowed() &&
  process.env.MESSAY_DEMO_WRITES_ENABLED === 'true' &&
  req.user?.role === 'USER' &&
  typeof req.user?.id === 'string' &&
  (
    demoTestUserIds().has(req.user.id.toLowerCase()) ||
    (
      // Les comptes invites sont controles en base par authenticate.
      // Le mode local conserve son allowlist explicite.
      process.env.MESSAY_DEPLOY_ENV === 'staging' &&
      process.env.MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED === 'true'
    )
  ) &&
  (
    (
      process.env.MESSAY_DEPLOY_ENV === 'local' &&
      process.env.MESSAY_LOCAL_HTTP_TEST === 'true' &&
      process.env.RENDER !== 'true'
    ) ||
    remoteDemoAllowed(req)
  );

const demoWritesOnly: RequestHandler = (req, res, next) => {
  if (!demoWritesAllowed(req)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({
      code: 'MESSAY_DEMO_WRITES_DISABLED',
      message: 'Ecritures DEMO desactivees.'
    });
    return;
  }
  next();
};

// Protections HTTP complementaires pour le bac a sable DEMO.
// Appliquees APRES JWT, role USER, autorisation STAGING et verrous d'ecriture.
// MemoryStore : limite adaptee a une seule instance Render de test.
// En multi-instance, employer un store Redis partage + quota atomique en BD.
const demoIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { code: 'DEMO_TROP_DE_REQUETES_IP' },
});

const demoReservationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request): string => req.user?.id ?? 'inconnu',
  message: { code: 'DEMO_TROP_DE_RESERVATIONS' },
});

const demoBilletLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request): string => req.user?.id ?? 'inconnu',
  message: { code: 'DEMO_TROP_DE_BILLETS' },
});

const actorId = (req: Request): string | null =>
  typeof req.user?.id === 'string' && UUID.test(req.user.id) ? req.user.id : null;
const bodyObject = (value: unknown): value is Record<string,unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);


// Catalogue date DEMO : lecture seule, aucun paiement.
messayDemoLocalRouter.get('/mobile/demo/departs', localOnly, authenticate, authorize('USER'),
  async (req: Request, res: Response): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store');

    const companyId = req.query.company_id;
    const date = req.query.date;

    if (
      typeof companyId !== 'string' ||
      !UUID.test(companyId) ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    ) {
      res.status(400).json({
        code: 'DEMO_RECHERCHE_INVALIDE'
      });
      return;
    }

    const parsed = new Date(`${date}T00:00:00Z`);

    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date
    ) {
      res.status(400).json({
        code: 'DEMO_DATE_INVALIDE'
      });
      return;
    }

    try {
      const rows = await prisma.$queryRaw<Array<{
        affectation_id: string;
        company_id: string;
        gare_id: string;
        destination_id: string;
        horaire_id: string;
        date_depart: string;
        heure_depart: string;
        ville_depart: string;
        ville_arrivee: string;
        gare_depart_nom: string;
        gare_arrivee_id: string | null;
        gare_arrivee_nom: string | null;
        prix_fcfa: number;
        duree: string | null;
        capacite_snapshot: number;
        places_disponibles: number;
      }>>(Prisma.sql`
        SELECT DISTINCT
          a.id::text AS affectation_id,
          a.company_id::text AS company_id,
          a.gare_id::text AS gare_id,
          a.destination_id::text AS destination_id,
          a.horaire_id::text AS horaire_id,
          a.date_depart::text AS date_depart,
          to_char(h.heure_depart, 'HH24:MI') AS heure_depart,
          g.ville AS ville_depart,
          d.ville AS ville_arrivee,
          g.nom AS gare_depart_nom,
          ga.id::text AS gare_arrivee_id,
          ga.nom AS gare_arrivee_nom,
          d.prix::integer AS prix_fcfa,
          d.duree,
          a.capacite_snapshot::integer AS capacite_snapshot,
          (
            SELECT count(*)::integer
            FROM generate_series(
              1, a.capacite_snapshot
            ) AS s(numero)
            WHERE NOT EXISTS (
              SELECT 1
              FROM public.messay_bus_sieges_reservations r
              WHERE r.affectation_id = a.id
                AND r.siege_numero = s.numero
                AND (
                  r.statut = 'CONFIRMEE'
                  OR (
                    r.statut = 'EN_ATTENTE'
                    AND r.expire_le > statement_timestamp()
                  )
                )
            )
          ) AS places_disponibles

        FROM public.messay_bus_affectations a

        JOIN public.companies c
          ON c.id = a.company_id

        JOIN public.gares g
          ON g.id = a.gare_id
          AND g.company_id = a.company_id

        JOIN public.destinations d
          ON d.id = a.destination_id
          AND d.company_id = a.company_id
          AND d.gare_depart_id = a.gare_id

        JOIN public.horaires h
          ON h.id = a.horaire_id
          AND h.destination_id = a.destination_id

        LEFT JOIN public.gares ga
          ON ga.id = d.gare_arrivee_id
          AND ga.company_id = a.company_id

        JOIN public.messay_interurbain_departs_places_verifies cert
          ON cert.affectation_id = a.id
          AND cert.company_id = a.company_id
          AND cert.gare_id = a.gare_id

        WHERE a.company_id = ${companyId}::uuid
          AND a.date_depart = ${date}::date
          AND a.statut = 'PROGRAMME'
          AND c.is_active IS TRUE
          AND c.is_verified IS TRUE
          AND d.publie IS TRUE
          AND d.prix BETWEEN 0 AND 2500000
          AND a.capacite_snapshot BETWEEN 1 AND 120
          AND (
            d.gare_arrivee_id IS NULL
            OR ga.id IS NOT NULL
          )
          AND cert.reference_audit =
            'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || a.id::text
          AND (a.date_depart + h.heure_depart) >
            (statement_timestamp() AT TIME ZONE 'Africa/Abidjan')

        ORDER BY date_depart, heure_depart, affectation_id
        LIMIT 200
      `);

      res.status(200).json({
        environnement: 'DEMO_LOCAL',
        company_id: companyId,
        date_recherche: date,
        paiement_actif: false,
        valable_pour_voyager: false,
        departs: rows.map(row => ({
          ...row,
          demo: true,
          reservable_demo:
            demoWritesAllowed(req) &&
            Number(row.places_disponibles) > 0,
          disponibilite_indicative: true,
          paiement_actif: false,
          valable_pour_voyager: false,
          mention: 'DEMONSTRATION - NON VALABLE POUR VOYAGER'
        }))
      });
    } catch {
      res.status(503).json({
        code: 'DEMO_DEPARTS_INDISPONIBLES'
      });
    }
  });


// Réutilise l'unique RPC de places du Dashboard / mobile.
messayDemoLocalRouter.post('/mobile/demo/reservations', localOnly, authenticate, authorize('USER'), demoWritesOnly,
  demoIpLimiter, demoReservationLimiter,
  async (req: Request, res: Response): Promise<void> => {
    res.setHeader('Cache-Control', 'private, no-store'); res.vary('Authorization');
    const actor = actorId(req);
    if (!actor) { res.status(401).json({ code: 'DEMO_AUTH_REQUISE' }); return; }
    const input: unknown = req.body;
    if (!bodyObject(input) || typeof input.affectation_id !== 'string' ||
        !UUID.test(input.affectation_id) || typeof input.request_id !== 'string' ||
        !UUID.test(input.request_id) ||
        Object.keys(input).some(k => !['affectation_id','request_id'].includes(k))) {
      res.status(400).json({ code: 'DEMO_UUID_INVALIDES' }); return;
    }
    const affectationId = input.affectation_id;
    const requestId = input.request_id;
    try {
      // Interdire de bloquer une place sur un depart non etiquete DEMO.
      // La fonction de finalisation controle deja le meme marqueur ; cette
      // verification protege egalement le point d'entree reservation.
      const checks = await prisma.$queryRaw<Array<{is_demo:boolean}>>(Prisma.sql`
        SELECT EXISTS (
          SELECT 1
          FROM public.messay_bus_affectations AS a
          JOIN public.messay_interurbain_departs_places_verifies AS cert
            ON cert.affectation_id=a.id
           AND cert.company_id=a.company_id
           AND cert.gare_id=a.gare_id
          JOIN public.companies AS c ON c.id=a.company_id
          JOIN public.gares AS g ON g.id=a.gare_id AND g.company_id=a.company_id
          JOIN public.destinations AS d
            ON d.id=a.destination_id
           AND d.company_id=a.company_id
           AND d.gare_depart_id=a.gare_id
          JOIN public.horaires AS h
            ON h.id=a.horaire_id AND h.destination_id=a.destination_id
          WHERE a.id=CAST(${affectationId} AS uuid)
            AND cert.reference_audit =
              'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || a.id::text
            AND c.is_active=true AND c.is_verified=true
            AND d.publie=true
            AND a.statut='PROGRAMME'
            AND a.capacite_snapshot BETWEEN 1 AND 120
            AND (a.date_depart + h.heure_depart) >
                (clock_timestamp() AT TIME ZONE 'Africa/Abidjan')
        ) AS is_demo
      `);
      if (checks.length !== 1 || checks[0]?.is_demo !== true) {
        res.status(409).json({code:'DEMO_DEPART_NON_AUTORISE'}); return;
      }
      const reservationQuery = Prisma.sql`
              SELECT * FROM messay_demo.bloquer_place_test(
                CAST(${affectationId} AS uuid),
                CAST(${actor} AS uuid),
                CAST(${requestId} AS uuid))
            `;

      const rows = await prisma.$queryRaw<Array<{
        reservation_id: string;
        expire_le: Date;
        statut: string;
      }>>(reservationQuery);
      const r = rows[0];
      if (rows.length !== 1 || !r || !UUID.test(r.reservation_id) || r.statut !== 'EN_ATTENTE') {
        res.status(503).json({ code: 'DEMO_HOLD_INCOHERENT' }); return;
      }
      let montantIndicatif: number | undefined;
      {
        const prices = await prisma.$queryRaw<Array<{montant_xof:number}>>(Prisma.sql`
          SELECT montant_xof FROM messay_demo.tarifs_reserves
          WHERE hold_id=CAST(${r.reservation_id} AS uuid)
        `);
        montantIndicatif = prices[0]?.montant_xof;
        if (prices.length !== 1 || typeof montantIndicatif !== 'number' ||
            !Number.isInteger(montantIndicatif) || montantIndicatif < 0 || montantIndicatif > 2500000) {
          res.status(503).json({code:'DEMO_TARIF_INCOHERENT'}); return;
        }
      }
      res.status(201).json({ montant_indicatif_xof:montantIndicatif, reservation_id:r.reservation_id,expire_le:r.expire_le,
        statut:'EN_ATTENTE',billet_emis:false,paiement_actif:false,
        environnement:'DEMO_LOCAL',valable_pour_voyager:false });
    } catch {
      res.status(409).json({ code:'DEMO_RESERVATION_INDISPONIBLE' });
    }
  });

// Paiement fictif : AUCUN appel à un prestataire. Réservation et billet TEST
// atomiques en PostgreSQL; aucune mutation des intentions LIVE et public.tickets.
messayDemoLocalRouter.post('/mobile/demo/billets', localOnly, authenticate, authorize('USER'), demoWritesOnly,
  demoIpLimiter, demoBilletLimiter,
  async (req: Request, res: Response): Promise<void> => {
    res.setHeader('Cache-Control', 'private, no-store'); res.vary('Authorization');
    const actor = actorId(req);
    if (!actor) { res.status(401).json({code:'DEMO_AUTH_REQUISE'}); return; }
    const input: unknown = req.body;
    if (!bodyObject(input) || Object.keys(input).some(k =>
        !['reservation_id','passenger_name','passenger_phone'].includes(k))) {
      res.status(400).json({code:'DEMO_REQUETE_INVALIDE'}); return;
    }
    const rid = input.reservation_id, nom = input.passenger_name,
      phone = input.passenger_phone;
    if (typeof rid !== 'string' || !UUID.test(rid) ||
        typeof nom !== 'string' || nom.trim().length < 2 || nom.trim().length > 160 ||
        typeof phone !== 'string' || !/^\+?[0-9]{8,15}$/.test(phone.trim())) {
      res.status(400).json({code:'DEMO_PASSAGER_INVALIDE'}); return;
    }
    try {
      const rows = await prisma.$queryRaw<Array<{
        billet_id:string;qr_payload:string;montant_indicatif_xof:number;statut:string
      }>>(Prisma.sql`
        SELECT * FROM messay_demo.finaliser_billet_test(
          CAST(${rid} AS uuid),CAST(${actor} AS uuid),${nom.trim()},${phone.trim()})
      `);
      const r = rows[0];
      if (rows.length !== 1 || !r || !UUID.test(r.billet_id) ||
          !/^MESSAY:BUS:DEMO:V1:[0-9a-f-]{36}$/i.test(r.qr_payload) ||
          r.statut !== 'TEST') {
        res.status(503).json({code:'DEMO_BILLET_INCOHERENT'}); return;
      }
      res.status(201).json({id:r.billet_id,qr_payload:r.qr_payload,
        montant_indicatif_xof:r.montant_indicatif_xof,
        montant_paye_xof:0,paiement_simule:true,statut:'TEST',
        valable_pour_voyager:false,mention:'DEMONSTRATION - NON VALABLE POUR VOYAGER',
        siege:'EN_ATTENTE_ATTRIBUTION'});
    } catch {
      res.status(409).json({code:'DEMO_BILLET_NON_EMIS'});
    }
  });

messayDemoLocalRouter.get('/mobile/demo/billets', localOnly, authenticate, authorize('USER'),
  async (req: Request, res: Response): Promise<void> => {
    res.setHeader('Cache-Control', 'private, no-store'); res.vary('Authorization');
    const actor=actorId(req);
    if (!actor) { res.status(401).json({code:'DEMO_AUTH_REQUISE'}); return; }

    if (
      process.env.MESSAY_DEPLOY_ENV === 'staging' &&
      process.env.MESSAY_LOCAL_HTTP_TEST !== 'true' &&
      !remoteDemoAllowed(req)
    ) {
      res.status(403).json({code:'DEMO_TEST_USER_REQUIRED'});
      return;
    }
    try {
      const rows=await prisma.$queryRaw<Array<{
        id:string;company_id:string;affectation_id:string;statut:string;
        qr_payload:string;passager_nom:string;montant_indicatif_xof:number;
        cree_le:Date; siege_attribue:number|null;
      }>>(Prisma.sql`
        SELECT id::text,company_id::text,affectation_id::text,statut,
               'MESSAY:BUS:DEMO:V1:' || qr_code::text AS qr_payload,
               passager_nom,montant_indicatif_xof,cree_le,siege_attribue
        FROM messay_demo.billets_test
        WHERE actor_user_id=CAST(${actor} AS uuid)
        ORDER BY cree_le DESC LIMIT 100
      `);
      res.status(200).json({billets:rows.map(r=>({
        ...r, paiement_simule:true,valable_pour_voyager:false,
        mention:'DEMONSTRATION - NON VALABLE POUR VOYAGER',
      }))});
    } catch { res.status(503).json({code:'DEMO_BILLETS_INDISPONIBLES'}); }
  });
