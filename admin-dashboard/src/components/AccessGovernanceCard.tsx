import { motion, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  Building2,
  UsersRound,
  LockKeyhole,
  CheckCircle2,
  type LucideIcon,
} from 'lucide-react';

type AccessLevel = {
  title: string;
  subtitle: string;
  description: string;
  icon: LucideIcon;
  tag: string;
};

const accessLevels: readonly AccessLevel[] = [
  {
    title: 'Administration générale',
    subtitle: 'Super Administrateur',
    description:
      'Supervision centrale de MESSAY avec une session authentifiée et un rôle ADMIN vérifié côté serveur.',
    icon: ShieldCheck,
    tag: 'ADMIN',
  },
  {
    title: 'Espace Compagnie',
    subtitle: 'Direction et responsables',
    description:
      'Accès aux opérations de chaque compagnie selon les responsabilités et le périmètre autorisés.',
    icon: Building2,
    tag: 'COMPAGNIE',
  },
  {
    title: 'Équipes opérationnelles',
    subtitle: 'Chefs de gare et agents',
    description:
      'Permissions adaptées aux gares, aux missions et aux fonctions de chaque collaborateur.',
    icon: UsersRound,
    tag: 'AGENTS',
  },
];

export default function AccessGovernanceCard() {
  const reduceMotion = useReducedMotion();

  return (
    <section
      aria-labelledby="access-governance-title"
      className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white shadow-[0_12px_45px_-25px_rgba(15,23,42,0.22)]"
    >
      <div className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-r from-slate-950 via-slate-900 to-[#17233f] px-6 py-7 sm:px-8">
        <div className="pointer-events-none absolute -right-12 -top-20 h-48 w-48 rounded-full bg-orange-500/10 blur-3xl" />
        <div className="relative flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-orange-400/20 bg-orange-500/15 text-orange-300">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div>
            <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-orange-400">
              Gouvernance et sécurité
            </p>
            <h2 id="access-governance-title" className="text-xl font-black tracking-tight text-white sm:text-2xl">
              Gestion des accès et des responsabilités
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">
              Une organisation des permissions adaptée à chaque niveau de responsabilité de MESSAY.
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-7">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {accessLevels.map((level, index) => {
            const Icon = level.icon;
            return (
              <motion.article
                key={level.tag}
                initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: reduceMotion ? 0 : 0.4, delay: reduceMotion ? 0 : index * 0.08 }}
                whileHover={reduceMotion ? undefined : { y: -4 }}
                className="group rounded-2xl border border-slate-200 bg-slate-50/70 p-5 transition-[border-color,box-shadow] duration-300 hover:border-orange-200 hover:shadow-lg hover:shadow-orange-500/5"
              >
                <div className="mb-5 flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 group-hover:text-orange-600">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[10px] font-extrabold tracking-wide text-slate-500">
                    {level.tag}
                  </span>
                </div>
                <h3 className="text-[15px] font-extrabold text-slate-900">{level.title}</h3>
                <p className="mt-1 text-xs font-semibold text-orange-600">{level.subtitle}</p>
                <p className="mt-3 text-[13px] leading-6 text-slate-600">{level.description}</p>
              </motion.article>
            );
          })}
        </div>

        <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-orange-100 bg-orange-50/60 p-5 sm:flex-row sm:items-start">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
            <LockKeyhole size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-extrabold text-slate-900">Exigences de sécurité des API</h3>
            <p className="mt-1 text-[13px] leading-6 text-slate-600">
              Chaque endpoint doit vérifier la validité de la session, le rôle de l'utilisateur et son périmètre d'accès.
              La visibilité d'un menu ne constitue jamais une autorisation.
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
              {['Authentification JWT', 'Contrôle des rôles', 'Isolation par compagnie'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <CheckCircle2 size={14} className="text-orange-600" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
