/* MESSAY : validation AVANT build AAB interne. Aucune valeur sensible affichée. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
function fail(message) { console.error(`ARRET STAGING : ${message}`); process.exitCode = 1; }
const environment = process.env.EXPO_PUBLIC_MESSAY_TARGET_ENV;
if (environment !== 'staging') fail('EXPO_PUBLIC_MESSAY_TARGET_ENV doit valoir staging.');
const api = process.env.EXPO_PUBLIC_API_URL;
if (!api) fail('EXPO_PUBLIC_API_URL absente.');
else {
  try {
    const u = new URL(api);
    if (u.protocol !== 'https:' || u.pathname !== '/api' || u.search || u.hash || u.username || u.password)
      fail('EXPO_PUBLIC_API_URL doit etre HTTPS, terminer par /api, sans parametres.');
    if (u.origin === 'https://messay-api.onrender.com')
      fail('L API STAGING pointe vers Render Production.');
  } catch { fail('EXPO_PUBLIC_API_URL n est pas une URL valide.'); }
}
if (process.env.EXPO_PUBLIC_MESSAY_PAYMENT_MODE === 'production' ||
    process.env.EXPO_PUBLIC_MESSAY_LIVE_CHECKOUT_ENABLED === 'true')
  fail('Un mode de paiement LIVE est active dans l environnement de test.');
const supabaseFile = path.join(__dirname, '..', 'src', 'services', 'supabase.ts');
if (!fs.existsSync(supabaseFile)) fail('src/services/supabase.ts introuvable : verifier les connexions directes.');
else {
  const source = fs.readFileSync(supabaseFile, 'utf8');
  const vars = [...new Set([...source.matchAll(/process\.env\.(EXPO_PUBLIC_[A-Z0-9_]+)/g)].map(m=>m[1]))];
  if (vars.length === 0) fail('Client Supabase sans variable EXPO_PUBLIC explicite : revue necessaire.');
  for (const name of vars) if (!process.env[name]) fail(`Variable Supabase absente : ${name}`);
  const supabaseUrls = vars.map(name => process.env[name] || '').filter(v => /^https:\/\/[^/]+\.supabase\.co\/?$/.test(v));
  if (supabaseUrls.length === 0) fail('Aucune URL Supabase Cloud STAGING explicite detectee dans le client.');
  const prodRef = (process.env.MESSAY_PRODUCTION_SUPABASE_PROJECT_REF || '').trim().toLowerCase();
  if (!/^[a-z0-9]{20}$/.test(prodRef)) fail('MESSAY_PRODUCTION_SUPABASE_PROJECT_REF manquante ou invalide (reference publique, pas une cle).');
  for (const u of supabaseUrls) {
    const ref = new URL(u).hostname.split('.')[0].toLowerCase();
    if (ref === prodRef) fail('Le client Supabase de STAGING pointe vers le projet PRODUCTION.');
  }
  if (/https:\/\/[a-z0-9]{20}\.supabase\.co/i.test(source))
    fail('URL Supabase codee en dur dans supabase.ts : revue manuelle necessaire.');
}
if (!process.exitCode) console.log('OK : garde API, Supabase et paiement STAGING (controle statique/env seulement).');
