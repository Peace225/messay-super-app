import dotenv from 'dotenv';
import { assertMessayStaging } from './messayStaging.guard';

// Charger l'environnement avant les services metier.
dotenv.config({
  path: process.env.MESSAY_ENV_FILE || '.env',
});

// Refuser une configuration STAGING non autorisee.
assertMessayStaging();
