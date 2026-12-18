import api from './api';

const STAGING_API =
  'https://messay-api-staging.onrender.com/api';

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const ROOT = '/interurbain/mobile/demo';

export function assertDemoEnvironment(): void {
  const url = process.env.EXPO_PUBLIC_API_URL
    ?.trim().replace(/\/+$/, '');

  if (
    process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV !== 'staging' ||
    url !== STAGING_API
  ) {
    throw new Error('Service DEMO interdit hors STAGING.');
  }
}

export interface DemoDeparture {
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
  demo: true;
  reservable_demo: boolean;
  disponibilite_indicative: true;
  paiement_actif: false;
  valable_pour_voyager: false;
  mention: string;
}

export interface DemoReservation {
  montant_indicatif_xof: number;
  reservation_id: string;
  expire_le: string;
  statut: 'EN_ATTENTE';
  billet_emis: false;
  paiement_actif: false;
  environnement: 'DEMO_LOCAL';
  valable_pour_voyager: false;
}

export interface DemoTicket {
  id: string;
  qr_payload: string;
  montant_indicatif_xof: number;
  montant_paye_xof: 0;
  paiement_simule: true;
  statut: 'TEST';
  valable_pour_voyager: false;
  mention: string;
  siege: 'EN_ATTENTE_ATTRIBUTION';
}

export interface DemoHistoryTicket {
  id: string;
  company_id: string;
  affectation_id: string;
  statut: 'TEST';
  qr_payload: string;
  passager_nom: string;
  montant_indicatif_xof: number;
  cree_le: string;
  siege_attribue: null;
  paiement_simule: true;
  valable_pour_voyager: false;
  mention: string;
}

function validQr(value: unknown): boolean {
  return typeof value === 'string' &&
    value.startsWith('MESSAY:BUS:DEMO:V1:') &&
    UUID.test(value.slice('MESSAY:BUS:DEMO:V1:'.length));
}

export const interurbainDemoApi = {
  async getDepartures(
    companyId: string,
    date: string
  ): Promise<DemoDeparture[]> {
    assertDemoEnvironment();

    if (!UUID.test(companyId) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('Recherche DEMO invalide.');
    }

    const query =
      `company_id=${encodeURIComponent(companyId)}` +
      `&date=${encodeURIComponent(date)}`;

    const { data } = await api.get(
      `${ROOT}/departs?${query}`
    );

    if (
      data.environnement !== 'DEMO_LOCAL' ||
      data.company_id !== companyId ||
      data.date_recherche !== date ||
      data.paiement_actif !== false ||
      data.valable_pour_voyager !== false ||
      !Array.isArray(data.departs)
    ) {
      throw new Error('Catalogue DEMO incoherent.');
    }

    const departures = data.departs as DemoDeparture[];

    if (departures.some(d =>
      !d ||
      !UUID.test(d.affectation_id) ||
      !UUID.test(d.gare_id) ||
      !UUID.test(d.destination_id) ||
      !UUID.test(d.horaire_id) ||
      d.company_id !== companyId ||
      d.date_depart !== date ||
      d.demo !== true ||
      typeof d.reservable_demo !== 'boolean' ||
      d.paiement_actif !== false ||
      d.valable_pour_voyager !== false ||
      !Number.isInteger(d.capacite_snapshot) ||
      d.capacite_snapshot < 1 ||
      d.capacite_snapshot > 120 ||
      !Number.isInteger(d.places_disponibles) ||
      d.places_disponibles < 0 ||
      d.places_disponibles > d.capacite_snapshot ||
      !Number.isInteger(d.prix_fcfa) ||
      d.prix_fcfa < 0
    )) {
      throw new Error('Depart DEMO incoherent.');
    }

    return departures;
  },

  async reserve(
    affectationId: string,
    requestId: string
  ): Promise<DemoReservation> {
    assertDemoEnvironment();

    if (!UUID.test(affectationId) ||
        !UUID.test(requestId)) {
      throw new Error('Reservation DEMO invalide.');
    }

    const { data } = await api.post<DemoReservation>(
      `${ROOT}/reservations`,
      {
        affectation_id: affectationId,
        request_id: requestId,
      }
    );

    if (
      !data ||
      !UUID.test(data.reservation_id) ||
      !Number.isInteger(data.montant_indicatif_xof) ||
      data.montant_indicatif_xof < 0 || data.montant_indicatif_xof > 2500000 ||
      data.statut !== 'EN_ATTENTE' ||
      data.billet_emis !== false ||
      data.paiement_actif !== false ||
      data.valable_pour_voyager !== false ||
      data.environnement !== 'DEMO_LOCAL' ||
      !(Date.parse(data.expire_le) > Date.now())
    ) {
      throw new Error('Reservation DEMO incoherente.');
    }

    return data;
  },

  async issueTicket(
    reservationId: string,
    passengerName: string,
    passengerPhone: string
  ): Promise<DemoTicket> {
    assertDemoEnvironment();

    const name = passengerName.trim();
    const phone = passengerPhone.trim();

    if (
      !UUID.test(reservationId) ||
      name.length < 2 ||
      name.length > 160 ||
      !/^\+?[0-9]{8,15}$/.test(phone)
    ) {
      throw new Error('Informations passager invalides.');
    }

    const { data } = await api.post<DemoTicket>(
      `${ROOT}/billets`,
      {
        reservation_id: reservationId,
        passenger_name: name,
        passenger_phone: phone,
      }
    );

    if (
      !data ||
      !UUID.test(data.id) ||
      !validQr(data.qr_payload) ||
      data.statut !== 'TEST' ||
      data.montant_paye_xof !== 0 ||
      data.paiement_simule !== true ||
      data.valable_pour_voyager !== false ||
      data.siege !== 'EN_ATTENTE_ATTRIBUTION'
    ) {
      throw new Error('Billet DEMO incoherent.');
    }

    return data;
  },

  async getTickets(): Promise<DemoHistoryTicket[]> {
    assertDemoEnvironment();

    const { data } = await api.get<{
      billets: DemoHistoryTicket[];
    }>(`${ROOT}/billets`);

    if (!Array.isArray(data?.billets)) {
      throw new Error('Historique DEMO invalide.');
    }

    if (data.billets.some(b =>
      !b ||
      !UUID.test(b.id) ||
      !UUID.test(b.company_id) ||
      !UUID.test(b.affectation_id) ||
      !validQr(b.qr_payload) ||
      b.statut !== 'TEST' ||
      b.paiement_simule !== true ||
      b.valable_pour_voyager !== false ||
      b.siege_attribue !== null
    )) {
      throw new Error('Historique DEMO incoherent.');
    }

    return data.billets;
  },
};
