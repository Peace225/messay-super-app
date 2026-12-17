import { AlertTriangle, ArrowUpRight, BusFront, MapPinned, ShieldCheck } from "lucide-react";
import sections from "@/lib/sections.json";
import Link from "next/link";

const features = [
  { icon: BusFront, text: "Transport interurbain" },
  { icon: MapPinned, text: "Courses en tricycle" },
  { icon: ShieldCheck, text: "Protection des données" },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#fffaf7] text-[#192335]">
      <header className="sticky top-0 z-20 border-b border-[#ece5de] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="#haut" aria-label="MESSAY, accueil de cette page" className="text-2xl font-black tracking-tight text-[#e95320]">MESSAY<span className="text-[#192335]">.</span></a>
          <span className="hidden rounded-full border border-orange-100 bg-orange-50 px-4 py-1.5 text-xs font-bold text-[#bd4a22] sm:inline-flex">Politique de confidentialité</span>
          <Link href="/legal" className="inline-flex items-center gap-1 rounded-full border border-[#eee4dd] px-4 py-2 text-sm font-semibold text-[#6b4c42] transition hover:bg-orange-50">Centre juridique <ArrowUpRight size={14}/></Link>
        </div>
      </header>
      <main id="haut">
        <section className="relative overflow-hidden bg-gradient-to-br from-[#fff5ec] via-[#fff9f5] to-white">
          <div className="pointer-events-none absolute -right-28 -top-36 size-96 rounded-full bg-[#ffe0ce]/50 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
            <p className="mb-4 text-xs font-black uppercase tracking-[.18em] text-[#e95320]">MESSAY SARLU · Transparence</p>
            <h1 className="max-w-3xl text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Vos données personnelles méritent <span className="text-[#e95320]">toute notre attention.</span></h1>
            <p className="mt-6 max-w-3xl text-base leading-8 text-[#647084] sm:text-lg">Cette politique présente les catégories de données susceptibles d’être traitées lors de l’utilisation de MESSAY, les finalités du traitement, la géolocalisation pendant les courses et les moyens d’exercer vos droits.</p>
            <div className="mt-8 flex flex-wrap gap-2.5">{features.map(({icon: Icon,text}) => <span key={text} className="inline-flex items-center gap-2 rounded-full border border-[#f2dfd2] bg-white px-4 py-2 text-xs font-semibold text-[#7a5443] shadow-sm"><Icon size={15} className="text-[#e95320]"/>{text}</span>)}</div>
            <p className="mt-8 text-xs font-semibold text-[#7a879a]">Dernière mise à jour : <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[#a83213]">17 décembre 2026</span></p>
          </div>
        </section>
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-10 lg:py-14">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <nav aria-label="Sommaire de la politique" className="rounded-2xl border border-[#eee5df] bg-white p-5 shadow-sm">
              <p className="mb-3 text-xs font-extrabold uppercase tracking-widest text-[#8a96a7]">Sur cette page</p>
              <div className="grid grid-cols-2 gap-x-3 lg:grid-cols-1">{sections.map((s) => <a key={s.id} href={`#${s.id}`} className="rounded-lg px-2 py-2 text-sm leading-5 text-[#526075] hover:bg-orange-50 hover:text-[#e95320]">{s.title}</a>)}</div>
            </nav>
          </aside>
          <div className="min-w-0 space-y-5">
            {sections.map(section => <section id={section.id} key={section.id} className="scroll-mt-28 rounded-2xl border border-[#eee5df] bg-white p-6 shadow-[0_8px_30px_rgba(25,35,53,.035)] sm:p-8"><h2 className="mb-5 text-xl font-extrabold tracking-tight sm:text-2xl">{section.title}</h2><div className="legal-copy text-[15px] text-[#4c5c6e]" dangerouslySetInnerHTML={{__html: section.html}} /></section>)}
          </div>
        </div>
      </main>
      <footer className="border-t border-[#ece5de] bg-white px-5 py-8 text-center text-sm text-[#718094]">© MESSAY SARLU · RCCM CI-DAB-01-2026-B13-00204 · <a className="underline" href="/legal">Centre juridique</a></footer>
    </div>
  );
}
