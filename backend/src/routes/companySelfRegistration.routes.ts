/** MESSAY PRO — Inscription autonome, activée uniquement après certification SQL en staging. */
import { randomUUID } from 'crypto';
import { Router, raw } from 'express';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const router = Router();
const url = String(process.env.SUPABASE_URL || '').trim();
const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const bucket = String(process.env.MESSAY_COMPANY_MEDIA_BUCKET || '').trim();
if (!url || !key) throw new Error('MESSAY PRO onboarding : configuration Supabase serveur manquante');
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const schema = z.object({
  name: z.string().trim().min(2).max(140),
  telephone: z.string().trim().min(7).max(35),
  description: z.string().trim().min(20).max(2000),
  responsable: z.string().trim().min(3).max(160),
}).strict();

const enabled = () => process.env.MESSAY_COMPANY_SELF_REGISTRATION_ENABLED === 'true';
async function authenticated(token: string | undefined) {
  const bearer = /^Bearer\s+(.+)$/i.exec(token || '')?.[1];
  if (!bearer) return null;
  const { data, error } = await db.auth.getUser(bearer);
  return error || !data.user?.id || !data.user.email_confirmed_at ? null : data.user;
}
async function companyFor(userId: string) {
  const { data: grants, error } = await db.from('messay_company_access')
    .select('company_id').eq('auth_user_id', userId).eq('actif', true).eq('role', 'DIRECTION').limit(2);
  if (error) throw error;
  if ((grants || []).length !== 1) return null;
  const { data: company, error: companyError } = await db.from('companies')
    .select('id,name,telephone,description,logo_url,bus_image_url,is_active,is_verified')
    .eq('id', grants![0].company_id).maybeSingle();
  if (companyError) throw companyError;
  return company;
}
router.get('/status', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = await authenticated(req.get('authorization'));
  if (!user) { res.status(401).json({ message: 'Connectez-vous et confirmez votre e-mail.' }); return; }
  try {
    const company = await companyFor(user.id);
    res.json({ company, statut: company ? (company.is_verified && company.is_active ? 'APPROUVEE' : company.is_active === false && company.is_verified ? 'SUSPENDUE' : 'EN_ATTENTE') : 'NON_INSCRITE' });
  } catch { res.status(503).json({ message: 'Statut indisponible.' }); }
});

router.post('/register', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!enabled()) { res.status(503).json({ message: 'Inscriptions autonomes non activées sur cet environnement.' }); return; }
  const user = await authenticated(req.get('authorization'));
  if (!user) { res.status(401).json({ message: 'Confirmez votre e-mail et reconnectez-vous.' }); return; }
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Informations de compagnie invalides.' }); return; }
  try {
    // La fonction SQL effectue l'opération et l'unicité dans une seule transaction.
    const { data, error } = await db.rpc('messay_inscrire_compagnie_autonome_v1', {
      p_actor: user.id, p_name: parsed.data.name, p_telephone: parsed.data.telephone,
      p_description: parsed.data.description, p_responsable: parsed.data.responsable,
    });
    if (error) {
      console.error('[company-onboarding] RPC', error.code, error.message);
      res.status(error.code === '23505' ? 409 : 503).json({ message: 'Inscription non finalisée. Vérifiez votre dossier ou contactez MESSAY.' });
      return;
    }
    res.status(201).json({ company_id: data, statut: 'EN_ATTENTE' });
  } catch { res.status(503).json({ message: 'Inscription temporairement indisponible.' }); }
});

router.post('/media/:kind', raw({ type: 'application/octet-stream', limit: '5mb' }), async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!enabled()) { res.status(503).json({ message: 'Envoi de fichiers non activé.' }); return; }
  const user = await authenticated(req.get('authorization'));
  if (!user) { res.status(401).json({ message: 'Session non confirmée.' }); return; }
  const kind = req.params.kind;
  if (kind !== 'logo' && kind !== 'cover') { res.status(400).json({ message: 'Type inconnu.' }); return; }
  if (!bucket || !/^[a-z0-9][a-z0-9-]{1,60}$/i.test(bucket)) {
    res.status(503).json({ message: 'Stockage non configuré.' }); return;
  }
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length < 20 || bytes.length > 5 * 1024 * 1024) {
    res.status(400).json({ message: 'Image invalide ou supérieure à 5 Mo.' }); return;
  }
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpg = bytes.subarray(0, 3).equals(Buffer.from([255,216,255]));
  const webp = bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8,12).toString() === 'WEBP';
  const ext = png ? 'png' : jpg ? 'jpg' : webp ? 'webp' : null;
  if (!ext) { res.status(415).json({ message: 'Formats autorisés : PNG, JPEG, WebP.' }); return; }
  try {
    const company = await companyFor(user.id);
    if (!company) { res.status(403).json({ message: 'Aucun dossier compagnie associé.' }); return; }
    if (company.is_verified && company.is_active) { res.status(409).json({ message: 'Modification du profil approuvé à faire valider par MESSAY.' }); return; }
    const path = `companies/${kind}/${company.id}-${randomUUID()}.${ext}`;
    const { error: uploadError } = await db.storage.from(bucket).upload(path, bytes, {
      contentType: ext === 'png' ? 'image/png' : ext === 'jpg' ? 'image/jpeg' : 'image/webp',
      upsert: false,
    });
    if (uploadError) throw uploadError;
    const { data: urlData } = db.storage.from(bucket).getPublicUrl(path);
    const field = kind === 'logo' ? 'logo_url' : 'bus_image_url';
    const { error: updateError } = await db.from('companies').update({ [field]: urlData.publicUrl })
      .eq('id', company.id).eq('is_verified', false);
    if (updateError) throw updateError;
    res.status(201).json({ url: urlData.publicUrl });
  } catch (error) {
    console.error('[company-onboarding] upload failed', error instanceof Error ? error.message : 'unknown');
    res.status(503).json({ message: 'Téléversement indisponible.' });
  }
});
export default router;
