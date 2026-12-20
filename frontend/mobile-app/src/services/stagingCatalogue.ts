// Lecture publique du catalogue Neon STAGING. Aucun paiement ni ecriture.
export const MESSAY_CATALOGUE_STAGING =
  process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV === 'staging';

const API = 'https://messay-api-staging.onrender.com/api';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

interface CatalogueCompany {
  id: string;
  name: string;
  is_active: boolean;
  is_verified: boolean;
  color?: string | null;
  couleur?: string | null;
}
interface CatalogueGare {
  id: string;
  nom: string;
  ville: string;
  adresse: string | null;
}
interface CatalogueHoraire {
  id: string;
  destination_id: string;
  heure_depart: string;
}
interface CatalogueDestination {
  id: string;
  ville: string;
  prix: number | null;
  duree: string | null;
  gare_depart_id: string | null;
  gare_arrivee_id: string | null;
  horaires: CatalogueHoraire[];
}
interface Catalogue {
  environnement: string;
  compagnie: CatalogueCompany;
  gares: CatalogueGare[];
  destinations: CatalogueDestination[];
  offres: Array<{ reservable: boolean; disponibilite_confirmee: boolean }>;
  disponibilite_confirmee: boolean;
}

export async function getStagingCatalogue(companyId: string): Promise<Catalogue> {
  const configured = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
  if (!MESSAY_CATALOGUE_STAGING || configured !== API || !UUID.test(companyId)) {
    throw new Error('Configuration ou compagnie STAGING invalide.');
  }
  const response = await fetch(
    API + '/interurbain/catalogue?company_id=' + encodeURIComponent(companyId),
    { method: 'GET', credentials: 'omit', headers: { Accept: 'application/json' } }
  );
  if (!response.ok) {
    throw new Error('Catalogue STAGING indisponible (HTTP ' + response.status + ').');
  }
  const data = await response.json() as Catalogue;
  if (!data || data.environnement !== 'staging' ||
      data.compagnie?.id !== companyId ||
      typeof data.compagnie.name !== 'string' || !data.compagnie.name.trim() ||
      data.compagnie.is_active !== true || data.compagnie.is_verified !== true ||
      !Array.isArray(data.gares) || !Array.isArray(data.destinations) ||
      !Array.isArray(data.offres) || data.disponibilite_confirmee !== false ||
      data.offres.some(o => !o || o.reservable !== false || o.disponibilite_confirmee !== false) ||
      data.gares.some(g => !g || !UUID.test(g.id) || typeof g.ville !== 'string') ||
      data.destinations.some(d => !d || !UUID.test(d.id) ||
        typeof d.ville !== 'string' || !Array.isArray(d.horaires) ||
        d.horaires.some(h => !h || !UUID.test(h.id) || h.destination_id !== d.id ||
          typeof h.heure_depart !== 'string'))) {
    throw new Error('Catalogue STAGING incoherent.');
  }
  return data;
}
