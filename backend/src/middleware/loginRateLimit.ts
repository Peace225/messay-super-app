import { rateLimit } from 'express-rate-limit';

/**
 * MESSAY — Protection de la connexion publique.
 *
 * Limite par IP :
 * 10 tentatives toutes les 15 minutes.
 *
 * Pour plusieurs instances backend, utiliser un stockage
 * partagé pour les compteurs.
 */
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  statusCode: 429,
  skipSuccessfulRequests: true,
  message: {
    error: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.',
  },
});
