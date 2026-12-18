export const LEGAL_BASE_URL =
  'https://messay-centre-juridique.vercel.app';

export const LEGAL_LINKS = {
  center: `${LEGAL_BASE_URL}/legal`,
  privacy: `${LEGAL_BASE_URL}/legal/confidentialite`,
  terms: `${LEGAL_BASE_URL}/legal/cgu`,
  notices: `${LEGAL_BASE_URL}/legal/mentions-legales`,
  payments: `${LEGAL_BASE_URL}/legal/paiements`,
  refunds: `${LEGAL_BASE_URL}/legal/remboursements`,
  deletion: `${LEGAL_BASE_URL}/legal/suppression-compte`,
} as const;
