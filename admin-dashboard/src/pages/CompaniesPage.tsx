import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Clock3, Eye, RefreshCw, Search, ShieldAlert, ShieldCheck, X, Ban, ImageIcon } from 'lucide-react';
import { companiesApi, companyApiError, companyStatus, type Company } from '../services/companiesApi';

type Filter = 'all' | 'pending' | 'approved' | 'suspended';
type Decision = 'approve' | 'suspend';
const filters: { id: Filter; label: string }[] = [
  { id: 'pending', label: 'En attente' },
  { id: 'approved', label: 'Approuvées' },
  { id: 'suspended', label: 'Suspendues' },
  { id: 'all', label: 'Toutes' },
];
const statusLabels = { pending: 'En attente', approved: 'Approuvée', suspended: 'Suspendue' };
const statusClasses = {
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  suspended: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export default function CompaniesPage() {
  const [items, setItems] = useState<Company[]>([]);
  const [filter, setFilter] = useState<Filter>('pending');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [decision, setDecision] = useState<{ id: string; action: Decision } | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    companiesApi.list(controller.signal)
      .then(setItems)
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(companyApiError(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [version]);

  const counts = useMemo(() => ({
    all: items.length,
    pending: items.filter(c => companyStatus(c) === 'pending').length,
    approved: items.filter(c => companyStatus(c) === 'approved').length,
    suspended: items.filter(c => companyStatus(c) === 'suspended').length,
  }), [items]);
  const visible = useMemo(() => items.filter(c => {
    const matchesFilter = filter === 'all' || companyStatus(c) === filter;
    const matchesSearch = `${c.name} ${c.telephone ?? ''} ${c.description ?? ''}`.toLocaleLowerCase('fr').includes(search.trim().toLocaleLowerCase('fr'));
    return matchesFilter && matchesSearch;
  }), [filter, items, search]);
  const selected = items.find(c => c.id === selectedId) ?? null;
  const target = items.find(c => c.id === decision?.id) ?? null;

  const closeDecision = () => { if (!busy) { setDecision(null); setConfirmName(''); } };
  const executeDecision = async () => {
    if (!target || !decision || busy || confirmName !== target.name) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const changed = decision.action === 'approve'
        ? await companiesApi.approve(target.id)
        : await companiesApi.suspend(target.id);
      setItems(old => old.map(c => c.id === changed.id ? changed : c));
      setNotice(`${changed.name} : ${decision.action === 'approve' ? 'approbation' : 'suspension'} effectuée.`);
      setDecision(null); setConfirmName('');
      // Relire l'état depuis le serveur après l'opération.
      refresh();
    } catch (err: unknown) { setError(companyApiError(err)); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10 motion-safe:animate-[fadeIn_350ms_ease-out]">
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0B1428] via-[#14213C] to-[#19264B] p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-orange-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/4 h-52 w-52 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-orange-200"><ShieldCheck size={14} /> Administration sécurisée</div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Gestion des compagnies</h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300">Examinez les dossiers, contrôlez les informations et décidez de l'activation des compagnies partenaires.</p>
          </div>
          <button type="button" disabled={loading || busy} onClick={refresh} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400 disabled:opacity-50"><RefreshCw size={16} className={loading ? 'animate-spin' : ''}/> Actualiser</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([{ label: 'Total', count: counts.all, icon: Building2 }, { label: 'En attente', count: counts.pending, icon: Clock3 }, { label: 'Approuvées', count: counts.approved, icon: CheckCircle2 }, { label: 'Suspendues', count: counts.suspended, icon: Ban }]).map(stat => {
          const Icon = stat.icon;
          return <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"><div className="mb-3 inline-flex rounded-xl bg-orange-50 p-2.5 text-orange-600"><Icon size={20}/></div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{stat.label}</p><p className="mt-1 text-3xl font-extrabold text-slate-900">{loading ? '—' : stat.count}</p></div>;
        })}
      </div>

      {error && <div role="alert" className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><ShieldAlert className="shrink-0" size={20}/><span>{error} {error.includes('désactivée') && 'Aucune activation automatique ne sera effectuée.'}</span></div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{notice}</div>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:p-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les compagnies">
            {filters.map(f => <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id} className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${filter === f.id ? 'bg-[#111E37] text-white shadow-md' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{f.label} <span className="ml-1 opacity-70">{counts[f.id]}</span></button>)}
          </div>
          <label className="relative block max-w-lg"><span className="sr-only">Rechercher une compagnie</span><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher une compagnie..." className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100" /></label>
        </div>
        {loading ? <p role="status" className="p-12 text-center text-sm text-slate-500">Chargement des compagnies...</p> : error && items.length === 0 ? <div className="p-10 text-center text-sm text-slate-500">Liste indisponible. Vérifiez les autorisations et la configuration de l'API.</div> : visible.length === 0 ? <p className="p-12 text-center text-sm text-slate-500">Aucune compagnie ne correspond à ce filtre.</p> :
        <div className="divide-y divide-slate-100">
          {visible.map(company => {
            const status = companyStatus(company);
            return <div key={company.id} className="flex flex-col gap-3 p-4 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-orange-50 text-orange-600">{company.logo_url ? <img src={company.logo_url} alt="" className="h-full w-full object-contain" referrerPolicy="no-referrer"/> : <Building2 size={23}/>}</div>
                <div className="min-w-0"><h3 className="truncate font-bold text-slate-900">{company.name}</h3><p className="truncate text-xs text-slate-500">{company.telephone || 'Téléphone non renseigné'}</p></div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${statusClasses[status]}`}>{statusLabels[status]}</span>
                <button type="button" onClick={() => setSelectedId(company.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"><Eye size={15}/> Voir le dossier</button>
              </div>
            </div>;
          })}
        </div>}
      </section>

      {selected && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm" onMouseDown={e => { if (e.target === e.currentTarget) setSelectedId(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="company-detail-title" className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
          <div className="flex justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-orange-600">Dossier partenaire</p><h2 id="company-detail-title" className="mt-1 text-xl font-extrabold text-slate-900">{selected.name}</h2></div><button type="button" onClick={() => setSelectedId(null)} aria-label="Fermer le dossier" className="h-9 rounded-lg p-2 hover:bg-slate-100"><X/></button></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Téléphone</p><p className="mt-1 break-words text-sm font-semibold">{selected.telephone || 'Non renseigné'}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Statut</p><p className="mt-1 text-sm font-semibold">{statusLabels[companyStatus(selected)]}</p></div></div>
          <div className="mt-4 rounded-xl border border-slate-100 p-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Description</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{selected.description || 'Aucune description renseignée.'}</p></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">{([{title: 'Logo', url: selected.logo_url}, {title: 'Couverture du bus', url: selected.bus_image_url}]).map(img => <div key={img.title} className="overflow-hidden rounded-xl border border-slate-200"><p className="border-b border-slate-100 p-3 text-xs font-bold text-slate-600">{img.title}</p>{img.url ? <img src={img.url} alt={img.title + ' de ' + selected.name} className="h-36 w-full bg-slate-50 object-contain" referrerPolicy="no-referrer"/> : <div className="flex h-36 flex-col items-center justify-center gap-2 bg-slate-50 text-xs text-slate-500"><ImageIcon size={25}/> Aucun visuel</div>}</div>)}</div>
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">L'approbation active la compagnie. Elle ne certifie pas automatiquement les départs ni les billets. Vérifiez manuellement le dossier avant de continuer.</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => setSelectedId(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700">Fermer</button>{companyStatus(selected) === 'pending' && <button type="button" onClick={() => setDecision({id: selected.id, action:'approve'})} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">Approuver</button>}{companyStatus(selected) === 'approved' && <button type="button" onClick={() => setDecision({id: selected.id, action:'suspend'})} className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700">Suspendre</button>}</div>
        </section>
      </div>}
      {target && decision && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
        <section role="alertdialog" aria-modal="true" aria-labelledby="company-confirm-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
          <h2 id="company-confirm-title" className="text-lg font-extrabold text-slate-900">{decision.action === 'approve' ? 'Confirmer l’approbation' : 'Confirmer la suspension'}</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">{decision.action === 'approve' ? 'Cette action autorise la compagnie à accéder à ses fonctions actives.' : 'Cette action désactive la compagnie sans supprimer son historique.'} Pour confirmer, saisissez exactement son nom :</p>
          <p className="mt-3 break-words rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold">{target.name}</p>
          <label htmlFor="company-confirm-name" className="mt-4 block text-xs font-bold text-slate-700">Nom de la compagnie</label><input id="company-confirm-name" autoComplete="off" value={confirmName} onChange={e => setConfirmName(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200" />
          {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={closeDecision} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Annuler</button><button type="button" disabled={busy || confirmName !== target.name} onClick={executeDecision} className={`rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40 ${decision.action === 'approve' ? 'bg-emerald-600' : 'bg-rose-600'}`}>{busy ? 'Traitement...' : 'Confirmer'}</button></div>
        </section>
      </div>}
    </div>
  );
}
