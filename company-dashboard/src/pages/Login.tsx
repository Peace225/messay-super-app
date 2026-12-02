import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BusFront,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { messayAuth } from '../lib/messaySupabaseAuth';
import {
  garesHierarchyApi,
  type GareAccessRole,
} from '../services/garesManagementApi';

// Les permissions réelles sont toujours vérifiées par le backend.
const ROLES_AUTORISES = new Set<GareAccessRole>([
  'DIRECTION',
  'CHEF_GARE',
  'AGENT_BILLETTERIE',
  'AGENT_CAISSE',
  'AGENT_EMBARQUEMENT',
  'AGENT_EXPLOITATION',
]);

type Mode = 'connexion' | 'recuperation';

function accueilPourRole(role: GareAccessRole): string {
  if (role === 'DIRECTION') return '/';
  if (role === 'CHEF_GARE') return '/chef-gare';
  return '/agent';
}

function messageErreur(caught: unknown): string {
  if (!(caught instanceof Error)) {
    return 'Opération impossible. Veuillez réessayer.';
  }

  const message = caught.message.trim();
  if (/invalid login credentials/i.test(message)) {
    return 'Email ou mot de passe incorrect.';
  }
  if (/email not confirmed/i.test(message)) {
    return 'Confirmez votre adresse email avant de vous connecter.';
  }
  if (/too many requests|rate limit|over_email_send_rate_limit/i.test(message)) {
    return 'Trop de tentatives. Veuillez réessayer plus tard.';
  }
  return message || 'Opération impossible. Veuillez réessayer.';
}

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('connexion');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [recoverySent, setRecoverySent] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);

  useEffect(() => {
    let active = true;
    void messayAuth.auth.getSession()
      .then(({ data, error: sessionError }) => {
        if (active) setSessionActive(!sessionError && Boolean(data.session));
      })
      .catch(() => {
        if (active) setSessionActive(false);
      });

    const { data: { subscription } } = messayAuth.auth.onAuthStateChange(
      (_event, session) => {
        if (active) setSessionActive(Boolean(session));
      },
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function verifierAccesEtNaviguer() {
    const { data, error: sessionError } = await messayAuth.auth.getSession();
    if (sessionError || !data.session?.access_token) {
      setSessionActive(false);
      throw new Error('Session absente ou expirée. Reconnectez-vous à MESSAY PRO.');
    }
    setSessionActive(true);

    // Le backend, et non le formulaire, décide du rôle et des gares autorisées.
    const access = await garesHierarchyApi.access();
    if (
      !access ||
      typeof access.company_id !== 'string' ||
      !access.company_id.trim() ||
      !ROLES_AUTORISES.has(access.role) ||
      !Array.isArray(access.gare_ids) ||
      access.gare_ids.some((id) => typeof id !== 'string' || !id.trim()) ||
      (access.role !== 'DIRECTION' && access.gare_ids.length === 0)
    ) {
      throw new Error('Droits compagnie ou gare incomplets. Contactez la Direction MESSAY.');
    }

    navigate(accueilPourRole(access.role), { replace: true });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    const emailNormalise = email.trim().toLowerCase();
    if (!emailNormalise || !password) {
      setError('Renseignez votre email professionnel et votre mot de passe.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data, error: authError } = await messayAuth.auth.signInWithPassword({
        email: emailNormalise,
        password,
      });
      if (authError) throw authError;
      if (!data.session?.access_token || !data.user) {
        throw new Error('Supabase n’a pas créé de session. Réessayez.');
      }

      setSessionActive(true);
      setPassword('');
      await verifierAccesEtNaviguer();
    } catch (caught) {
      // Une compagnie inscrite en attente dispose d'un espace privé limité.
      if (caught instanceof Error && /COMPAGNIE_EN_ATTENTE|COMPAGNIE_SUSPENDUE/.test(caught.message)) {
        navigate('/attente-approbation', { replace: true });
        return;
      }
      setError(messageErreur(caught));
    } finally {
      setLoading(false);
    }
  }

  async function handleContinue() {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      await verifierAccesEtNaviguer();
    } catch (caught) {
      setError(messageErreur(caught));
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const { error: authError } = await messayAuth.auth.signOut();
      if (authError) throw authError;
      setSessionActive(false);
      setPassword('');
    } catch (caught) {
      setError(messageErreur(caught));
    } finally {
      setLoading(false);
    }
  }

  async function handleRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    const emailNormalise = email.trim().toLowerCase();
    if (!emailNormalise) {
      setError('Saisissez l’adresse email du compte à récupérer.');
      return;
    }

    setLoading(true);
    setError('');
    setRecoverySent(false);
    try {
      const { error: resetError } = await messayAuth.auth.resetPasswordForEmail(
        emailNormalise,
        { redirectTo: `${window.location.origin}/reset-password` },
      );
      if (resetError) throw resetError;

      // Même message que l'adresse existe ou non, pour éviter l'énumération.
      setRecoverySent(true);
    } catch (caught) {
      setError(messageErreur(caught));
    } finally {
      setLoading(false);
    }
  }

  function changerMode(nouveauMode: Mode) {
    setMode(nouveauMode);
    setError('');
    setRecoverySent(false);
    setPassword('');
    setShowPassword(false);
  }

  return (
    <main className="messay-pro-login relative isolate flex min-h-screen overflow-hidden bg-[#070E20] text-white">
      <style>{`
        @keyframes messayOrbFloat { 0%,100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(16px,-22px,0) scale(1.06); } }
        @keyframes messaySlideIn { from { opacity:0; transform: translateY(24px); } to { opacity:1; transform: translateY(0); } }
        @keyframes messayPulseLine { 0%,100% { opacity:.35; } 50% { opacity:.8; } }
        .messay-pro-login .messay-enter { animation: messaySlideIn .75s cubic-bezier(.2,.8,.2,1) both; }
        .messay-pro-login .messay-enter-delayed { animation: messaySlideIn .9s .16s cubic-bezier(.2,.8,.2,1) both; }
        .messay-pro-login .messay-orb { animation: messayOrbFloat 11s ease-in-out infinite; }
        .messay-pro-login .messay-orb-alt { animation: messayOrbFloat 14s ease-in-out infinite reverse; }
        .messay-pro-login .messay-shine { animation: messayPulseLine 4s ease-in-out infinite; }
        .messay-pro-login .messay-input { transition: border-color .2s, background-color .2s, box-shadow .2s; }
        .messay-pro-login .messay-input:focus { border-color: #fb923c; background: rgba(15,23,42,.95); box-shadow: 0 0 0 4px rgba(249,115,22,.12), 0 0 25px rgba(249,115,22,.08); }
        .messay-pro-login .messay-primary { transition: transform .2s, box-shadow .2s, filter .2s; }
        .messay-pro-login .messay-primary:not(:disabled):hover { transform: translateY(-2px); box-shadow: 0 14px 32px rgba(249,115,22,.32); filter:brightness(1.05); }
        .messay-pro-login .messay-primary:not(:disabled):active { transform: translateY(0) scale(.99); }
        @media (prefers-reduced-motion: reduce) {
          .messay-pro-login .messay-enter,.messay-pro-login .messay-enter-delayed,.messay-pro-login .messay-orb,.messay-pro-login .messay-orb-alt,.messay-pro-login .messay-shine { animation:none!important; }
          .messay-pro-login .messay-primary,.messay-pro-login .messay-input { transition:none!important; }
        }
      `}</style>

      {/* Decorative layers never intercept form interactions. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_10%_10%,rgba(249,115,22,0.14),transparent_37%),radial-gradient(ellipse_at_95%_90%,rgba(37,99,235,0.16),transparent_42%)]" />
        <div className="messay-orb absolute -left-40 -top-48 h-[460px] w-[460px] rounded-full bg-orange-600/15 blur-[100px]" />
        <div className="messay-orb-alt absolute -bottom-48 -right-32 h-[490px] w-[490px] rounded-full bg-blue-600/15 blur-[115px]" />
        <div className="absolute inset-0 opacity-[.09] [background-image:linear-gradient(rgba(255,255,255,.09)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.09)_1px,transparent_1px)] [background-size:48px_48px]" />
      </div>

      <div className="relative z-10 mx-auto grid min-h-screen w-full max-w-7xl items-center gap-10 px-4 py-9 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(420px,480px)] lg:gap-16 lg:px-12 lg:py-14">
        <section className="messay-enter hidden max-w-xl flex-col justify-center lg:flex" aria-label="Présentation de MESSAY PRO">
          <div className="mb-12 inline-flex w-fit items-center gap-3 rounded-full border border-orange-400/20 bg-white/5 px-4 py-2 text-sm font-semibold text-orange-200 shadow-lg shadow-orange-950/20 backdrop-blur-lg">
            <span className="messay-shine h-2 w-2 rounded-full bg-orange-400 shadow-[0_0_13px_rgba(251,146,60,.9)]" />
            Plateforme professionnelle interurbaine
          </div>
          <div className="mb-9 flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-[22px] border border-orange-300/50 bg-gradient-to-br from-orange-400 via-orange-500 to-orange-700 shadow-[0_15px_42px_rgba(249,115,22,.35)]">
              <BusFront size={34} aria-hidden="true" />
            </div>
            <div>
              <p className="text-3xl font-black tracking-tight">MESSAY <span className="text-orange-400">PRO</span></p>
              <p className="text-xs font-semibold uppercase tracking-[.24em] text-slate-400">L'excellence en mouvement</p>
            </div>
          </div>
          <h2 className="text-5xl font-black leading-[1.12] tracking-tight xl:text-6xl">
            La gestion de vos transports, <span className="bg-gradient-to-r from-orange-300 to-orange-500 bg-clip-text text-transparent">en toute maîtrise.</span>
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-300">
            Un espace sécurisé pour les directions, chefs de gare et agents. Coordonnez votre activité depuis une seule plateforme.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[.055] px-4 py-3 text-sm text-slate-200 backdrop-blur-md"><ShieldCheck size={17} className="text-orange-400" aria-hidden="true" /> Accès contrôlés</span>
            <span className="inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[.055] px-4 py-3 text-sm text-slate-200 backdrop-blur-md"><BusFront size={17} className="text-orange-400" aria-hidden="true" /> Gestion interurbaine</span>
          </div>
          <div className="mt-16 h-px w-full max-w-md bg-gradient-to-r from-orange-400/60 via-white/10 to-transparent" />
          <p className="mt-5 text-sm text-slate-500">MESSAY PRO · Gestion des compagnies partenaires</p>
        </section>

        <section className="messay-enter-delayed mx-auto w-full max-w-[480px]" aria-label="Connexion MESSAY PRO">
          <div className="relative overflow-hidden rounded-[30px] border border-white/[.13] bg-[#111B30]/95 p-6 shadow-[0_30px_100px_rgba(0,0,0,.45)] backdrop-blur-2xl sm:p-9">
            <div aria-hidden="true" className="pointer-events-none absolute left-8 right-8 top-0 h-px bg-gradient-to-r from-transparent via-orange-300/85 to-transparent" />
            <div aria-hidden="true" className="pointer-events-none absolute -right-28 -top-32 h-64 w-64 rounded-full bg-orange-500/[.10] blur-3xl" />
            <div className="relative">
              <div className="mb-8 flex items-center gap-3 lg:mb-9">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-[0_10px_25px_rgba(249,115,22,.23)] lg:hidden"><BusFront size={26} aria-hidden="true" /></span>
                <div className="lg:hidden">
                  <h1 className="text-xl font-black tracking-tight">MESSAY PRO</h1>
                  <p className="text-xs font-semibold text-orange-300">Transport interurbain</p>
                </div>
                <div className="hidden lg:block">
                  <p className="text-[11px] font-bold uppercase tracking-[.23em] text-orange-300">Espace sécurisé</p>
                  <p className="mt-1 text-sm text-slate-400">Accès réservé aux professionnels autorisés</p>
                </div>
              </div>

              <h1 className="text-2xl font-black tracking-tight text-white sm:text-[30px]">
                {mode === 'connexion' ? 'Heureux de vous retrouver.' : 'Récupérer votre accès'}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                {mode === 'connexion'
                  ? 'Connectez-vous pour retrouver votre espace de gestion.'
                  : 'Recevez un lien sécurisé pour définir un nouveau mot de passe.'}
              </p>

              {mode === 'connexion' && sessionActive && (
                <div className="mt-6 rounded-2xl border border-blue-400/25 bg-blue-500/10 p-4 text-sm text-blue-100">
                  <div className="flex items-start gap-2">
                    <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <p>Une session Supabase est active. Vos droits doivent encore être confirmés par le serveur.</p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={loading} onClick={() => void handleContinue()} className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-500 disabled:opacity-50">Vérifier mes accès</button>
                    <button type="button" disabled={loading} onClick={() => void handleSignOut()} className="inline-flex items-center gap-1 rounded-xl border border-blue-400/30 px-3 py-2 text-xs font-bold text-blue-100 transition hover:bg-blue-500/15 disabled:opacity-50"><LogOut size={14} aria-hidden="true" /> Se déconnecter</button>
                  </div>
                </div>
              )}

              {mode === 'connexion' ? (
                <form className="mt-7 space-y-5" onSubmit={(event) => void handleSubmit(event)}>
                  <label className="block text-sm font-semibold text-slate-200">
                    <span className="mb-2.5 flex items-center gap-2"><Mail size={16} className="text-orange-400" aria-hidden="true" /> Email professionnel</span>
                    <input className="messay-input w-full rounded-2xl border border-white/10 bg-[#080F20] px-4 py-3.5 text-[15px] text-white outline-none placeholder:text-slate-500 disabled:opacity-60" type="email" autoComplete="username" required disabled={loading} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nom@compagnie.com" />
                  </label>
                  <div>
                    <label htmlFor="messay-login-password" className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-200"><LockKeyhole size={16} className="text-orange-400" aria-hidden="true" /> Mot de passe</label>
                    <div className="relative">
                      <input id="messay-login-password" className="messay-input w-full rounded-2xl border border-white/10 bg-[#080F20] px-4 py-3.5 pr-12 text-[15px] text-white outline-none placeholder:text-slate-500 disabled:opacity-60" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required disabled={loading} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Votre mot de passe" />
                      <button type="button" disabled={loading} onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={showPassword} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-orange-300 disabled:opacity-50">{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button>
                    </div>
                  </div>
                  <div className="text-right"><button type="button" disabled={loading} onClick={() => changerMode('recuperation')} className="text-sm font-semibold text-orange-300 transition hover:text-orange-200 hover:underline disabled:opacity-50">Mot de passe oublié ?</button></div>
                  {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm font-semibold text-red-200">{error}</p>}
                  <button type="submit" disabled={loading || !email.trim() || !password} className="messay-primary flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-orange-500 to-orange-600 px-4 py-3.5 text-[15px] font-black text-white shadow-[0_9px_28px_rgba(249,115,22,.18)] disabled:cursor-not-allowed disabled:opacity-50">
                    {loading ? <Loader2 size={19} className="animate-spin" aria-hidden="true" /> : <LogIn size={19} aria-hidden="true" />}
                    {loading ? 'Vérification…' : 'Se connecter'}
                  </button>
                </form>
              ) : (
                <form className="mt-7 space-y-5" onSubmit={(event) => void handleRecovery(event)}>
                  <label className="block text-sm font-semibold text-slate-200">
                    <span className="mb-2.5 flex items-center gap-2"><Mail size={16} className="text-orange-400" aria-hidden="true" /> Email du compte</span>
                    <input className="messay-input w-full rounded-2xl border border-white/10 bg-[#080F20] px-4 py-3.5 text-[15px] text-white outline-none placeholder:text-slate-500 disabled:opacity-60" type="email" autoComplete="email" required disabled={loading} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nom@compagnie.com" />
                  </label>
                  {recoverySent && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-100"><CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> Si un compte existe à cette adresse, un lien de récupération lui sera envoyé. Vérifiez aussi les courriers indésirables.</div>}
                  {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm font-semibold text-red-200">{error}</p>}
                  <button type="submit" disabled={loading || !email.trim()} className="messay-primary flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-3.5 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">{loading ? <Loader2 size={19} className="animate-spin" aria-hidden="true" /> : <KeyRound size={19} aria-hidden="true" />}{loading ? 'Envoi…' : 'Recevoir un lien de récupération'}</button>
                  <button type="button" disabled={loading} onClick={() => changerMode('connexion')} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 px-4 py-3 text-sm font-bold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"><ArrowLeft size={17} aria-hidden="true" /> Retour à la connexion</button>
                </form>
              )}

              <p className="mt-6 text-center text-xs leading-5 text-slate-400">
                {mode === 'connexion'
                  ? 'Votre compte doit être autorisé pour votre compagnie ou votre gare. Les accès sont vérifiés côté serveur.'
                  : 'Utilisez l’email associé au compte existant. Aucun nouveau compte n’est créé.'}
              </p>

              {/* Inscription volontairement tout en bas de la carte, après le formulaire. */}
              {mode === 'connexion' && (
                <div className="mt-7 border-t border-white/10 pt-6 text-center">
                  <p className="text-sm text-slate-400">Votre compagnie n'est pas encore partenaire ?</p>
                  <Link to="/inscription" className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl border border-orange-400/35 bg-orange-500/10 px-5 py-3 text-sm font-extrabold text-orange-300 transition duration-200 hover:-translate-y-0.5 hover:border-orange-300/60 hover:bg-orange-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-400">
                    Inscrire ma compagnie <span aria-hidden="true">↗</span>
                  </Link>
                </div>
              )}
            </div>
          </div>
          <p className="mt-5 text-center text-xs text-slate-500">© MESSAY PRO · Espace professionnel sécurisé</p>
        </section>
      </div>
    </main>
  );
}
