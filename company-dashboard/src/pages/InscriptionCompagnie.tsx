import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Building2, BusFront, CheckCircle2, Eye, EyeOff,
  ImagePlus, Loader2, LockKeyhole, Mail, Phone, ShieldCheck, Sparkles, UserRound,
} from 'lucide-react';
import { messayAuth } from '../lib/messaySupabaseAuth';
import { companyOnboardingApi } from '../services/companyOnboardingApi';

type Draft = { name: string; telephone: string; description: string; responsable: string; email: string };
const EMPTY: Draft = { name: '', telephone: '', description: '', responsable: '', email: '' };
const draftKey = 'messay-pro:company-onboarding-draft';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const inputStyle = 'mt-2 block w-full rounded-2xl border border-white/10 bg-[#091426]/85 px-4 py-3.5 text-sm font-medium text-white placeholder:text-slate-500 outline-none transition-all duration-300 hover:border-white/20 focus:border-orange-400/80 focus:bg-[#101F34] focus:ring-4 focus:ring-orange-500/10 disabled:cursor-not-allowed disabled:opacity-60';
const labelStyle = 'block text-sm font-semibold text-slate-200';
const steps = [
  { title: 'Votre compagnie', subtitle: 'Activité et identité visuelle', icon: Building2 },
  { title: 'Le responsable', subtitle: 'Coordonnées professionnelles', icon: UserRound },
  { title: 'Sécuriser le compte', subtitle: 'Finaliser votre demande', icon: ShieldCheck },
] as const;

export default function InscriptionCompagnie() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const saved = sessionStorage.getItem(draftKey);
      if (!saved) return EMPTY;
      const parsed: unknown = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object') return EMPTY;
      const record = parsed as Record<string, unknown>;
      return {
        name: typeof record.name === 'string' ? record.name : '',
        telephone: typeof record.telephone === 'string' ? record.telephone : '',
        description: typeof record.description === 'string' ? record.description : '',
        responsable: typeof record.responsable === 'string' ? record.responsable : '',
        email: typeof record.email === 'string' ? record.email : '',
      };
    } catch { return EMPTY; }
  });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [hasSession, setHasSession] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let mounted = true;
    void messayAuth.auth.getSession().then(({ data }) => {
      if (mounted) setHasSession(Boolean(data.session));
    });
    const { data: { subscription } } = messayAuth.auth.onAuthStateChange((_event, session) => {
      if (mounted) setHasSession(Boolean(session));
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  function update(key: keyof Draft, value: string) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function persistDraft() {
    // Aucune donnée de mot de passe ni image n'est enregistrée.
    try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* stockage facultatif */ }
  }

  function pickImage(kind: 'logo' | 'cover', event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (file && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > MAX_IMAGE_BYTES)) {
      setError('Utilisez une image PNG, JPEG ou WebP de 5 Mo maximum.');
      event.target.value = '';
      if (kind === 'logo') setLogo(null); else setCover(null);
      return;
    }
    setError('');
    if (kind === 'logo') setLogo(file); else setCover(file);
  }

  function validateStep(index: number): string | null {
    if (index === 0) {
      if (!draft.name.trim() || !draft.telephone.trim()) return 'Renseignez le nom et le téléphone professionnel de la compagnie.';
      if (draft.description.trim().length < 20) return 'La description doit contenir au moins 20 caractères.';
      if ([logo, cover].some(file => file && (file.size > MAX_IMAGE_BYTES || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)))) {
        return 'Les images doivent être au format PNG, JPEG ou WebP et ne pas dépasser 5 Mo.';
      }
    }
    if (index === 1) {
      if (draft.responsable.trim().length < 3) return 'Saisissez le nom complet du responsable (3 caractères minimum).';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) return 'Saisissez une adresse e-mail professionnelle valide.';
    }
    if (index === 2 && !hasSession && (password.length < 10 || password !== confirm)) {
      return 'Mot de passe de 10 caractères minimum et confirmation identique requis.';
    }
    return null;
  }

  function next() {
    const failure = validateStep(step);
    if (failure) { setError(failure); return; }
    setError('');
    persistDraft();
    setStep(current => Math.min(current + 1, 2));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step < 2) { next(); return; }
    for (let index = 0; index < steps.length; index++) {
      const failure = validateStep(index);
      if (failure) { setError(failure); setStep(index); return; }
    }
    setError(''); setMessage(''); setBusy(true);
    try {
      persistDraft();
      let { data: { session } } = await messayAuth.auth.getSession();
      if (!session) {
        const signUp = await messayAuth.auth.signUp({
          email: draft.email.trim().toLowerCase(), password,
          options: { emailRedirectTo: `${window.location.origin}/inscription`, data: { full_name: draft.responsable.trim() } },
        });
        if (signUp.error) throw signUp.error;
        session = signUp.data.session;
        setPassword(''); setConfirm('');
        if (!session) {
          setMessage('Confirmez votre adresse e-mail, puis revenez sur cette page et reconnectez-vous. Votre brouillon reste enregistré dans cet onglet ; vous devrez rechoisir les images.');
          return;
        }
      }
      const status = await companyOnboardingApi.status();
      if (status.company) { navigate('/attente-approbation', { replace: true }); return; }
      await companyOnboardingApi.register(draft);
      const uploadErrors: string[] = [];
      for (const [kind, file] of [['logo', logo], ['cover', cover]] as const) {
        if (!file) continue;
        try { await companyOnboardingApi.upload(kind, file); }
        catch { uploadErrors.push(kind === 'logo' ? 'logo' : 'photo de couverture'); }
      }
      sessionStorage.removeItem(draftKey);
      if (uploadErrors.length) setMessage(`Compagnie inscrite. Image(s) non transférée(s) : ${uploadErrors.join(', ')}. Complétez le dossier depuis votre espace.`);
      navigate('/attente-approbation', { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Inscription indisponible.');
    } finally { setBusy(false); }
  }

  return (
    <main className="messay-signup relative isolate min-h-screen overflow-hidden bg-[#070D1E] px-4 py-8 text-white sm:px-6 sm:py-12">
      <style>{`
        @keyframes messayFloat { 0%,100%{transform:translate3d(0,0,0)} 50%{transform:translate3d(0,-18px,0)} }
        @keyframes messayReveal { from{opacity:0;transform:translate3d(0,17px,0)} to{opacity:1;transform:translate3d(0,0,0)} }
        @keyframes messayAurora { 0%,100%{opacity:.48;transform:translate3d(0,0,0) scale(1)} 50%{opacity:.7;transform:translate3d(16px,-18px,0) scale(1.06)} }
        .messay-signup .ms-aurora { animation:messayAurora 12s ease-in-out infinite; }
        .messay-signup .ms-float { animation:messayFloat 7s ease-in-out infinite; }
        .messay-signup .ms-reveal { animation:messayReveal .56s cubic-bezier(.2,.8,.2,1) both; }
        @media(prefers-reduced-motion:reduce){.messay-signup .ms-aurora,.messay-signup .ms-float,.messay-signup .ms-reveal{animation:none!important}.messay-signup *{scroll-behavior:auto!important;transition-duration:.01ms!important}}
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="ms-aurora absolute -left-48 -top-52 h-[620px] w-[620px] rounded-full bg-orange-600/25 blur-[110px]" />
        <div className="ms-aurora absolute -right-56 top-20 h-[650px] w-[650px] rounded-full bg-blue-600/15 blur-[120px]" style={{ animationDelay: '-5s' }} />
        <div className="absolute bottom-[-250px] left-[15%] h-[550px] w-[700px] rounded-full bg-orange-700/10 blur-[120px]" />
        <div className="absolute inset-0 opacity-40" style={{ backgroundImage: 'linear-gradient(125deg,transparent 12%,rgba(255,128,42,.06) 49%,transparent 65%)' }} />
      </div>
      <div className="relative mx-auto max-w-5xl">
        <header className="ms-reveal mb-9 flex flex-wrap items-center justify-between gap-4 sm:mb-12">
          <div className="flex items-center gap-3.5">
            <div className="ms-float grid h-14 w-14 place-items-center rounded-[19px] bg-gradient-to-br from-amber-400 via-orange-500 to-orange-600 shadow-[0_10px_35px_rgba(249,115,22,.35)]">
              <BusFront size={29} strokeWidth={2.3} />
            </div>
            <div><div className="text-2xl font-black tracking-tight sm:text-3xl">MESSAY <span className="text-orange-400">PRO</span></div><div className="text-[11px] font-semibold tracking-[.18em] text-slate-400">TRANSPORT INTERURBAIN</div></div>
          </div>
          <Link to="/login" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-200 backdrop-blur transition hover:border-orange-300/50 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400">
            <ArrowLeft size={16} /> Retour à la connexion
          </Link>
        </header>

        <div className="grid items-start gap-7 lg:grid-cols-[.82fr_1.18fr] lg:gap-10">
          <aside className="ms-reveal hidden pt-9 lg:block" style={{ animationDelay: '.08s' }}>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-orange-400/25 bg-orange-500/10 px-4 py-2 text-xs font-bold uppercase tracking-[.16em] text-orange-300"><Sparkles size={15}/> Rejoignez le réseau MESSAY</div>
            <h1 className="max-w-md text-4xl font-black leading-[1.13] tracking-tight xl:text-5xl">Votre compagnie.<br/><span className="bg-gradient-to-r from-orange-300 via-orange-500 to-amber-300 bg-clip-text text-transparent">De nouvelles perspectives.</span></h1>
            <p className="mt-5 max-w-sm text-base leading-7 text-slate-400">Créez votre espace professionnel pour préparer la gestion de vos gares, équipes et départs interurbains.</p>
            <div className="mt-10 space-y-5">
              <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-orange-400/20 bg-orange-500/10 text-orange-300"><Building2 size={20}/></span><div><p className="font-bold">Un espace dédié à votre compagnie</p><p className="mt-1 text-sm text-slate-400">Dossier et informations centralisés.</p></div></div>
              <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-orange-400/20 bg-orange-500/10 text-orange-300"><ShieldCheck size={20}/></span><div><p className="font-bold">Validation avant publication</p><p className="mt-1 text-sm text-slate-400">Aucun départ visible aux passagers avant approbation et certification.</p></div></div>
            </div>
          </aside>

          <section className="ms-reveal relative overflow-hidden rounded-[30px] border border-white/15 bg-[#111B30]/95 shadow-[0_28px_90px_rgba(0,0,0,.5)] backdrop-blur-xl sm:rounded-[34px]" style={{ animationDelay: '.13s' }}>
            <div className="h-1 w-full bg-gradient-to-r from-orange-600 via-amber-400 to-orange-600" />
            <div className="p-5 sm:p-8 lg:p-9">
              <div className="mb-7 flex items-start gap-3.5">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-orange-500/15 text-orange-300 ring-1 ring-orange-400/20"><Building2 size={24}/></div>
                <div><h2 className="text-2xl font-extrabold tracking-tight sm:text-[28px]">Inscrire ma compagnie</h2><p className="mt-1 text-sm leading-6 text-slate-400">Complétez votre demande en trois étapes.</p></div>
              </div>

              <div className="mb-8" aria-label={`Étape ${step + 1} sur 3 : ${steps[step].title}`}>
                <div className="mb-3 flex items-center justify-between gap-3"><span className="text-sm font-bold text-orange-300">{steps[step].title}</span><span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-bold text-slate-300">{String(step + 1).padStart(2, '0')} / 03</span></div>
                <div className="grid grid-cols-3 gap-2" aria-hidden="true">{steps.map((item, index) => <span key={item.title} className={`h-1.5 rounded-full transition-colors duration-500 ${index <= step ? 'bg-gradient-to-r from-orange-600 to-amber-400 shadow-[0_0_12px_rgba(251,146,60,.35)]' : 'bg-white/10'}`} />)}</div>
                <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-500 sm:text-xs">{steps.map((item, index) => <span key={item.title} className={index === step ? 'font-bold text-slate-200' : ''}>{index + 1}. {item.title}</span>)}</div>
              </div>

              <form onSubmit={submit} noValidate className="space-y-6">
                <div key={step} className="ms-reveal space-y-5">
                  {step === 0 && <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <label className={labelStyle}>Nom de la compagnie *<input className={inputStyle} value={draft.name} maxLength={140} required onChange={e => update('name', e.target.value)} placeholder="Ex. Transport Excellence CI" autoComplete="organization" /></label>
                      <label className={labelStyle}>Téléphone professionnel *<span className="relative block"><Phone size={17} className="pointer-events-none absolute left-4 top-[27px] text-orange-400"/><input className={`${inputStyle} pl-11`} type="tel" value={draft.telephone} maxLength={35} required onChange={e => update('telephone', e.target.value)} placeholder="+225 07..." autoComplete="tel" /></span></label>
                    </div>
                    <label className={labelStyle}>Description de la compagnie *<textarea className={`${inputStyle} resize-y`} rows={4} value={draft.description} maxLength={2000} minLength={20} required onChange={e => update('description', e.target.value)} placeholder="Présentez vos activités, services et destinations..." /><span className="mt-1 block text-right text-xs font-normal text-slate-500">{draft.description.length} / 2000 caractères · 20 minimum</span></label>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="group block cursor-pointer rounded-2xl border border-dashed border-white/20 bg-white/[.035] p-5 transition duration-300 hover:border-orange-400/60 hover:bg-orange-500/[.07] focus-within:border-orange-400 focus-within:ring-2 focus-within:ring-orange-500/20"><span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-orange-500/10 text-orange-300"><ImagePlus size={21}/></span><span className="block text-sm font-bold">Logo de la compagnie</span><span className="mt-1 block break-all text-xs font-normal text-slate-400">{logo ? logo.name : 'Sélectionner une image'}</span><input type="file" accept="image/png,image/jpeg,image/webp" className="mt-3 block w-full max-w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-500/15 file:px-3 file:py-2 file:font-semibold file:text-orange-200" onChange={e => pickImage('logo', e)} /></label>
                      <label className="group block cursor-pointer rounded-2xl border border-dashed border-white/20 bg-white/[.035] p-5 transition duration-300 hover:border-orange-400/60 hover:bg-orange-500/[.07] focus-within:border-orange-400 focus-within:ring-2 focus-within:ring-orange-500/20"><span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-orange-500/10 text-orange-300"><BusFront size={21}/></span><span className="block text-sm font-bold">Couverture du bus</span><span className="mt-1 block break-all text-xs font-normal text-slate-400">{cover ? cover.name : 'Sélectionner une image'}</span><input type="file" accept="image/png,image/jpeg,image/webp" className="mt-3 block w-full max-w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-500/15 file:px-3 file:py-2 file:font-semibold file:text-orange-200" onChange={e => pickImage('cover', e)} /></label>
                    </div>
                    <p className="flex items-center gap-2 text-xs text-slate-400"><ImagePlus size={15} className="text-orange-400"/> PNG, JPEG ou WebP · 5 Mo maximum par image. Images facultatives à cette étape.</p>
                  </>}
                  {step === 1 && <>
                    <p className="text-sm leading-6 text-slate-400">Identifiez la personne responsable de la compagnie. Ces informations serviront à la création de l'accès professionnel.</p>
                    <label className={labelStyle}>Nom complet du responsable *<span className="relative block"><UserRound size={17} className="pointer-events-none absolute left-4 top-[27px] text-orange-400"/><input className={`${inputStyle} pl-11`} value={draft.responsable} required onChange={e => update('responsable', e.target.value)} placeholder="Nom et prénom" autoComplete="name" /></span></label>
                    <label className={labelStyle}>E-mail professionnel *<span className="relative block"><Mail size={17} className="pointer-events-none absolute left-4 top-[27px] text-orange-400"/><input className={`${inputStyle} pl-11`} type="email" value={draft.email} required disabled={hasSession} onChange={e => update('email', e.target.value)} placeholder="nom@compagnie.com" autoComplete="username" /></span></label>
                    {hasSession && <div className="flex items-start gap-3 rounded-2xl border border-blue-400/20 bg-blue-400/10 p-4 text-sm text-blue-100"><CheckCircle2 size={20} className="shrink-0 text-blue-300"/><span>Compte connecté : le dossier sera rattaché à cette identité Supabase. Vérifiez que c'est le bon compte.</span></div>}
                  </>}
                  {step === 2 && <>
                    <div className="flex items-start gap-3 rounded-2xl border border-orange-400/20 bg-orange-500/[.07] p-4"><ShieldCheck size={21} className="shrink-0 text-orange-300"/><p className="text-sm leading-6 text-slate-300">Votre espace restera privé et limité tant que la compagnie n'aura pas été approuvée. La publication des départs exige aussi leur certification.</p></div>
                    {!hasSession ? <>
                      <label className={labelStyle}>Mot de passe *<span className="relative block"><LockKeyhole size={17} className="pointer-events-none absolute left-4 top-[27px] text-orange-400"/><input className={`${inputStyle} pl-11 pr-12`} type={passwordVisible ? 'text' : 'password'} value={password} minLength={10} required onChange={e => setPassword(e.target.value)} placeholder="10 caractères minimum" autoComplete="new-password"/><button type="button" className="absolute right-3 top-[22px] rounded-lg p-2 text-slate-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400" aria-label={passwordVisible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onClick={() => setPasswordVisible(v => !v)}>{passwordVisible ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span></label>
                      <label className={labelStyle}>Confirmer le mot de passe *<input className={inputStyle} type={passwordVisible ? 'text' : 'password'} value={confirm} minLength={10} required onChange={e => setConfirm(e.target.value)} placeholder="Répétez votre mot de passe" autoComplete="new-password"/></label>
                    </> : <div className="flex items-start gap-3 rounded-2xl border border-blue-400/20 bg-blue-400/10 p-4 text-sm text-blue-100"><CheckCircle2 size={20} className="shrink-0 text-blue-300"/><span>Votre compte est déjà connecté. Aucun nouveau mot de passe n'est nécessaire pour compléter la demande.</span></div>}
                    <div className="rounded-2xl border border-white/10 bg-white/[.035] p-4 text-sm leading-6 text-slate-400"><p className="font-semibold text-slate-200">Récapitulatif</p><p className="mt-2 break-words">{draft.name || 'Compagnie'} · {draft.telephone || 'Téléphone non renseigné'}</p><p className="break-words">Responsable : {draft.responsable || 'Non renseigné'}</p><p className="break-words">E-mail : {draft.email || 'Non renseigné'}</p></div>
                  </>}
                </div>
                {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}
                {message && <p role="status" className="rounded-xl border border-orange-400/30 bg-orange-500/10 p-4 text-sm leading-6 text-orange-100">{message}</p>}
                <div className="flex flex-col-reverse gap-3 sm:flex-row">
                  {step > 0 && <button type="button" disabled={busy} onClick={() => { setError(''); setStep(index => index - 1); }} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-bold text-white transition duration-300 hover:border-white/30 hover:bg-white/10 active:scale-[.98] disabled:opacity-50"><ArrowLeft size={17}/> Précédent</button>}
                  {step < 2 ? <button key="next" type="button" disabled={busy} onClick={next} className="group inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-orange-500 to-amber-500 px-5 py-3.5 text-sm font-extrabold text-white shadow-[0_12px_30px_rgba(249,115,22,.25)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_35px_rgba(249,115,22,.4)] active:translate-y-0 active:scale-[.98] disabled:opacity-50">Continuer <ArrowRight size={19} className="transition-transform group-hover:translate-x-1"/></button> : <button key="submit" type="submit" disabled={busy} className="group inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-orange-500 to-amber-500 px-5 py-3.5 text-sm font-extrabold text-white shadow-[0_12px_30px_rgba(249,115,22,.25)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_35px_rgba(249,115,22,.4)] active:translate-y-0 active:scale-[.98] disabled:opacity-50">{busy ? <Loader2 size={19} className="animate-spin"/> : <ShieldCheck size={19}/>} {busy ? 'Enregistrement…' : 'Créer mon espace MESSAY PRO'}</button>}
                </div>
              </form>
              <div className="mt-7 border-t border-white/10 pt-5 text-center text-sm text-slate-400">Déjà partenaire ? <Link to="/login" className="font-bold text-orange-300 underline-offset-4 transition hover:text-orange-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400">Se connecter</Link></div>
            </div>
          </section>
        </div>
        <p className="mt-8 text-center text-xs text-slate-500">MESSAY PRO · Accès professionnel soumis à validation administrative</p>
      </div>
    </main>
  );
}
