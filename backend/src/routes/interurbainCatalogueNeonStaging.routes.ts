/**
 * MESSAY — catalogue de lecture seule sur Neon STAGING.
 * Aucun depart date n'est certifie ici. Aucun paiement, hold ou billet cree.
 * Utilise des requetes SQL parametrees par Prisma, pas de cle Supabase.
 */
import { Prisma } from '@prisma/client';
import { Router, type Request, type Response } from 'express';
import prisma from '../config/database';

export const interurbainCatalogueNeonStagingRouter = Router();

interface Compagnie {
  id: string;
  name: string;
  is_active: boolean | null;
  is_verified: boolean | null;
}
interface Gare {
  id: string;
  nom: string;
  ville: string;
  adresse: string | null;
}
interface Destination {
  id: string;
  ville: string;
  prix: number | null;
  duree: string | null;
  gare_depart_id: string | null;
  gare_arrivee_id: string | null;
}
interface Horaire {
  id: string;
  destination_id: string;
  heure_depart: string;
}

const uuid = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

const dateValide = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

// Defense en profondeur : meme en cas de montage accidentel en production.
interurbainCatalogueNeonStagingRouter.use((_req, res, next) => {
  if (process.env.MESSAY_DEPLOY_ENV !== 'staging') {
    res.status(404).end();
    return;
  }
  next();
});

interurbainCatalogueNeonStagingRouter.get('/compagnies', async (_req: Request, res: Response) => {
  try {
    const compagnies = await prisma.$queryRaw<Compagnie[]>`
      SELECT id::text AS id, name, is_active, is_verified
      FROM public.companies
      ORDER BY name ASC
      LIMIT 200
    `;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      environnement: 'staging',
      compagnies: compagnies.map(c => ({
        id: c.id,
        name: c.name,
        is_active: c.is_active === true,
        is_verified: c.is_verified === true,
        disponible: c.is_active === true && c.is_verified === true,
      })),
      information: 'Catalogue de test. Les compagnies non actives ne sont pas reservables.',
    });
  } catch (error) {
    console.error('[MESSAY/STAGING] Erreur lecture compagnies', error);
    res.status(503).json({ code: 'CATALOGUE_STAGING_INDISPONIBLE' });
  }
});

interurbainCatalogueNeonStagingRouter.get('/catalogue', async (req: Request, res: Response) => {
  const companyId = req.query.company_id;
  const gareDepartId = req.query.gare_depart_id;
  const date = req.query.date;

  if (!uuid(companyId)) {
    res.status(400).json({ message: 'Selectionnez une compagnie valide.' });
    return;
  }
  if (gareDepartId !== undefined && !uuid(gareDepartId)) {
    res.status(400).json({ message: 'Gare de depart invalide.' });
    return;
  }
  if (date !== undefined && !dateValide(date)) {
    res.status(400).json({ message: 'Date attendue au format AAAA-MM-JJ.' });
    return;
  }

  try {
    const [compagnies, gares, destinations, horaires] = await Promise.all([
      prisma.$queryRaw<Compagnie[]>`
        SELECT id::text AS id, name, is_active, is_verified
        FROM public.companies
        WHERE id = ${companyId}::uuid
        LIMIT 1
      `,
      prisma.$queryRaw<Gare[]>`
        SELECT id::text AS id, nom, ville, adresse
        FROM public.gares
        WHERE company_id = ${companyId}::uuid
        ORDER BY ville, nom
        LIMIT 201
      `,
      prisma.$queryRaw<Destination[]>(Prisma.sql`
        SELECT d.id::text AS id,
               d.ville, d.prix, d.duree,
               COALESCE(d.gare_depart_id, d.gare_id)::text AS gare_depart_id,
               d.gare_arrivee_id::text AS gare_arrivee_id
        FROM public.destinations d
        WHERE d.company_id = ${companyId}::uuid
          AND d.publie IS TRUE
          ${gareDepartId ? Prisma.sql`AND COALESCE(d.gare_depart_id, d.gare_id) = ${gareDepartId}::uuid` : Prisma.empty}
        ORDER BY d.ville
        LIMIT 701
      `),
      prisma.$queryRaw<Horaire[]>`
        SELECT h.id::text AS id,
               h.destination_id::text AS destination_id,
               h.heure_depart::text AS heure_depart
        FROM public.horaires h
        JOIN public.destinations d ON d.id = h.destination_id
        WHERE d.company_id = ${companyId}::uuid AND d.publie IS TRUE
        ORDER BY h.heure_depart
        LIMIT 5001
      `,
    ]);

    const compagnie = compagnies[0];
    if (!compagnie) {
      res.status(404).json({ message: 'Compagnie introuvable.' });
      return;
    }
    if (compagnie.is_active !== true || compagnie.is_verified !== true) {
      res.status(403).json({
        code: 'COMPAGNIE_NON_ACTIVE_STAGING',
        message: 'Cette compagnie ne propose pas de trajet disponible dans le catalogue de test.',
      });
      return;
    }

    const horairesParDestination = new Map<string, Horaire[]>();
    for (const h of horaires) {
      const heure = /^(\d{2}):(\d{2})/.exec(h.heure_depart);
      if (!heure) continue;
      const list = horairesParDestination.get(h.destination_id) || [];
      list.push({ ...h, heure_depart: `${heure[1]}:${heure[2]}` });
      horairesParDestination.set(h.destination_id, list);
    }
    const garesLimitees = gares.slice(0, 200);
    const garesParId = new Map(garesLimitees.map(g => [g.id, g]));
    const destinationsFormatees = destinations.slice(0, 700).map(d => ({
      ...d,
      horaires: horairesParDestination.get(d.id) || [],
    }));
    const offres = destinationsFormatees.flatMap(d => {
      const depart = d.gare_depart_id ? garesParId.get(d.gare_depart_id) : undefined;
      if (!depart) return [];
      const arrivee = d.gare_arrivee_id ? garesParId.get(d.gare_arrivee_id) : undefined;
      return d.horaires.map(h => ({
        destination_id: d.id,
        horaire_id: h.id,
        gare_depart_id: depart.id,
        gare_arrivee_id: arrivee?.id ?? null,
        gare_depart_nom: depart.nom,
        gare_arrivee_nom: arrivee?.nom ?? null,
        ville_depart: depart.ville,
        ville_arrivee: arrivee?.ville ?? d.ville,
        heure_depart: h.heure_depart,
        prix_fcfa: d.prix,
        duree: d.duree,
        disponibilite_confirmee: false,
        reservable: false,
      }));
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      environnement: 'staging',
      compagnie: {
        id: compagnie.id,
        name: compagnie.name,
        is_active: true,
        is_verified: true,
      },
      gares: garesLimitees,
      destinations: destinationsFormatees,
      offres,
      date_recherche: typeof date === 'string' ? date : null,
      tronque: gares.length > 200 || destinations.length > 700 || horaires.length > 5000,
      disponibilite_confirmee: false,
      information: 'Horaires indicatifs de test. Aucun depart date ni siege confirme ; reservation indisponible.',
    });
  } catch (error) {
    console.error('[MESSAY/STAGING] Erreur lecture catalogue', error);
    res.status(503).json({ code: 'CATALOGUE_STAGING_INDISPONIBLE' });
  }
});
