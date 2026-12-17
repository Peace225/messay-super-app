import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, AlertTriangle, ArrowUpRight } from "lucide-react";
import pages from "@/lib/legal-pages.json";

type Slug = keyof typeof pages;
const privacy = { slug: "confidentialite", title: "Politique de confidentialité" };
export function generateStaticParams() {
  return Object.keys(pages).map((slug) => ({ slug }));
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = pages[slug as Slug];
  return { title: page ? `${page.title} | MESSAY SARLU` : "Document non trouvé" };
}
export default async function LegalDocument({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!Object.prototype.hasOwnProperty.call(pages, slug)) notFound();
  const page = pages[slug as Slug];
  return <main className="min-h-screen bg-[#fffaf7] text-[#192335]">
    <header className="border-b border-orange-100 bg-white"><div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5"><Link href="/legal" className="text-2xl font-black text-[#e95320]">MESSAY<span className="text-[#192335]">.</span></Link><Link href="/legal" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#e95320]"><ArrowLeft size={16}/> Centre juridique</Link></div></header>
    <article className="mx-auto max-w-5xl px-5 py-12">
      <p className="text-xs font-extrabold uppercase tracking-widest text-[#e95320]">MESSAY SARLU · Document juridique</p>
      <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-5xl">{page.title}</h1>
      <p className="mt-5 text-lg leading-8 text-slate-600">{page.intro}</p>
      {!(["cgu", "mentions-legales", "cookies", "litiges", "commercialisation", "remboursements", "paiements", "suppression-compte"].includes(slug)) && <div role="note" className="mt-7 flex items-start gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-5 text-sm leading-7 text-orange-900"><AlertTriangle className="mt-1 shrink-0" size={20}/><span>Version de prévisualisation. Les règles commerciales, contacts et modalités entre crochets doivent être validés par MESSAY SARLU avant publication officielle.</span></div>}
      <div className="mt-7 space-y-4">{page.sections.map(([title,body],i)=><section key={title} className="rounded-2xl border border-[#eee5df] bg-white p-7"><h2 className="text-xl font-extrabold"><span className="mr-2 text-[#e95320]">{String(i+1).padStart(2,"0")}.</span>{title}</h2><p className="mt-4 whitespace-pre-line text-[15px] leading-8 text-slate-600">{body}</p></section>)}</div>
      <h2 className="mt-10 text-xl font-bold">Autres documents juridiques</h2>
      <nav aria-label="Autres documents juridiques" className="mt-4 grid gap-2 sm:grid-cols-2"><Link href="/legal/confidentialite" className="flex items-center justify-between rounded-xl border border-orange-100 bg-white p-4 text-sm font-semibold hover:border-orange-400">{privacy.title}<ArrowUpRight size={16}/></Link>{Object.entries(pages).filter(([key])=>key!==slug).map(([key,item])=><Link key={key} href={`/legal/${key}`} className="flex items-center justify-between rounded-xl border border-orange-100 bg-white p-4 text-sm font-semibold hover:border-orange-400">{item.title}<ArrowUpRight size={16}/></Link>)}</nav>
      <p className="mt-8 text-sm text-slate-500">MESSAY SARLU · RCCM CI-DAB-01-2026-B13-00204 · Côte d’Ivoire</p>
    </article>
  </main>;
}
