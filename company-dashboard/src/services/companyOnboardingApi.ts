import { messayAuth } from '../lib/messaySupabaseAuth';
export type CompanyOnboardingStatus = {
  statut: 'NON_INSCRITE' | 'EN_ATTENTE' | 'APPROUVEE' | 'SUSPENDUE';
  company: null | { id:string; name:string; telephone:string|null; description:string|null; logo_url:string|null; bus_image_url:string|null; is_active:boolean; is_verified:boolean };
};
const root = String(import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000' : '')).trim().replace(/\/+$/, '').replace(/\/api$/i,'');
async function request<T>(path:string, options:RequestInit={}):Promise<T> {
  const {data,error} = await messayAuth.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Connectez-vous avec votre compte MESSAY PRO et confirmez votre e-mail.');
  const headers = new Headers(options.headers);
  headers.set('Authorization',`Bearer ${data.session.access_token}`);
  headers.set('Accept','application/json');
  if (options.body && !(options.body instanceof Blob)) headers.set('Content-Type','application/json');
  let response:Response;
  try { response = await fetch(`${root}/api/company-onboarding${path}`, {...options, headers, cache:'no-store'}); }
  catch { throw new Error('Backend MESSAY inaccessible.'); }
  const payload = await response.json().catch(()=>null);
  if (!response.ok) throw new Error(payload?.message || `Erreur MESSAY ${response.status}`);
  return payload as T;
}
export const companyOnboardingApi = {
  status:()=>request<CompanyOnboardingStatus>('/status'),
  register:(data:{name:string;telephone:string;description:string;responsable:string})=>request<{company_id:string;statut:'EN_ATTENTE'}>('/register',{method:'POST',body:JSON.stringify({name:data.name,telephone:data.telephone,description:data.description,responsable:data.responsable})}),
  upload:(kind:'logo'|'cover',file:File)=>request<{url:string}>(`/media/${kind}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file}),
};
