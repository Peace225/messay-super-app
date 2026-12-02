import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BusFront, Clock3, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { messayAuth } from '../lib/messaySupabaseAuth';
import { companyOnboardingApi, type CompanyOnboardingStatus } from '../services/companyOnboardingApi';

export default function AttenteApprobation() {
  const navigate = useNavigate();
  const [status,setStatus] = useState<CompanyOnboardingStatus | null>(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  async function reload() {
    setLoading(true);setError('');
    try { setStatus(await companyOnboardingApi.status()); }
    catch(e) { setError(e instanceof Error ? e.message : 'Statut indisponible.'); }
    finally { setLoading(false); }
  }
  useEffect(()=>{ void reload(); },[]);
  return <main className="min-h-screen bg-slate-100 px-4 py-10">
    <div className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-white shadow-lg">
      <header className="bg-gradient-to-r from-slate-950 to-orange-950 p-7 text-white"><div className="flex items-center gap-3"><BusFront className="text-orange-400"/><h1 className="text-2xl font-black">MESSAY PRO</h1></div><p className="mt-2 text-sm text-orange-100">Espace privé de votre compagnie</p></header>
      <div className="space-y-5 p-7">
        <div className="flex items-center gap-3"><Clock3 className="text-orange-500"/><h2 className="text-xl font-extrabold">{status?.company?.name || 'Mon dossier de compagnie'}</h2></div>
        {status?.statut === 'APPROUVEE' ? <div className="rounded-xl bg-green-50 p-4 text-green-800"><ShieldCheck className="inline mr-2"/> Votre compagnie est approuvée et active. <Link className="font-bold underline" to="/">Accéder au Dashboard</Link>.</div> :
          status?.statut === 'SUSPENDUE' ? <p className="rounded-xl bg-red-50 p-4 text-red-800">Votre compagnie est suspendue. Contactez l'administration MESSAY avant toute exploitation.</p> :
          status?.statut === 'NON_INSCRITE' ? <p className="rounded-xl bg-orange-50 p-4 text-orange-900">Aucune compagnie enregistrée pour ce compte. <Link to="/inscription" className="font-bold underline">Compléter l'inscription</Link>.</p> :
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-5 text-orange-950"><p className="font-bold">En attente d'approbation de MESSAY</p><p className="mt-2 text-sm">Votre espace privé est ouvert. Vous ne pouvez pas encore publier de voyages. Après approbation, vos lignes et départs devront également être publiés et certifiés avant d'être réservables sur l'application mobile.</p></div>}
        {status?.company && <div className="grid gap-4 sm:grid-cols-2"><div className="rounded-xl border p-4"><p className="text-xs text-slate-500">Téléphone</p><p className="font-bold">{status.company.telephone || 'À compléter'}</p></div><div className="rounded-xl border p-4"><p className="text-xs text-slate-500">Identité visuelle</p><p className="font-bold">Logo : {status.company.logo_url ? 'enregistré' : 'à compléter'} · Couverture : {status.company.bus_image_url ? 'enregistrée' : 'à compléter'}</p></div></div>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-3"><button disabled={loading} onClick={()=>void reload()} className="flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-3 font-bold text-white"><RefreshCw size={18}/>Actualiser le statut</button><button onClick={()=>void messayAuth.auth.signOut().then(()=>navigate('/login',{replace:true}))} className="flex items-center gap-2 rounded-xl border px-4 py-3 font-bold"><LogOut size={18}/>Se déconnecter</button></div>
      </div>
    </div>
  </main>;
}
