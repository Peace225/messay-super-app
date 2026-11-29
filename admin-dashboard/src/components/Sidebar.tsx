import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  Bus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  FileText,
  Gauge,
  Home,
  MapPinned,
  Menu,
  Settings2,
  Sparkles,
  Ticket,
  UserRoundCog,
  Users,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import TricycleIcon from './flotte/TricycleIcon';

type SidebarIcon = LucideIcon | typeof TricycleIcon;
type MenuLink = { label: string; path: string; icon: SidebarIcon };
type MenuGroup = { id: string; label: string; icon: SidebarIcon; links: MenuLink[] };

type SidebarProps = {
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
};

// Routes existantes inchangées : préserver les modules et leurs autorisations.
const menuGroups: MenuGroup[] = [
  {
    id: 'flotte', label: 'Flotte tricycles', icon: TricycleIcon,
    links: [
      { label: 'Vue générale', path: '/flotte', icon: Gauge },
      { label: 'Tous les tricycles', path: '/flotte/tricycles', icon: TricycleIcon },
      { label: 'Courses', path: '/flotte/courses', icon: ClipboardList },
      { label: 'Suivi en direct', path: '/flotte/direct', icon: Activity },
      { label: 'Carte GPS', path: '/flotte/carte', icon: MapPinned },
      { label: 'Maintenance', path: '/flotte/maintenance', icon: Wrench },
      { label: 'Conducteurs', path: '/flotte/conducteurs', icon: UserRoundCog },
    ],
  },
  {
    id: 'interurbain', label: 'Transport interurbain', icon: Bus,
    links: [{ label: 'Billets par compagnie', path: '/logistique/tickets-bus', icon: Ticket }],
  },
  {
    id: 'rh', label: 'Ressources humaines', icon: Users,
    links: [
      { label: 'Utilisateurs', path: '/rh/utilisateurs', icon: Users },
      { label: 'Chauffeurs', path: '/rh/chauffeurs', icon: UserRoundCog },
    ],
  },
  {
    id: 'finance', label: 'Finances', icon: Wallet,
    links: [
      { label: 'Trésorerie', path: '/finance/tresorerie', icon: CircleDollarSign },
      { label: 'Rapports', path: '/finance/rapports', icon: FileText },
    ],
  },
];

function pathIsActive(pathname: string, target: string) {
  return pathname === target || (target !== '/' && pathname.startsWith(`${target}/`));
}
function groupForPath(pathname: string): string | null {
  return menuGroups.find((group) =>
    group.links.some((link) => pathIsActive(pathname, link.path)))?.id ?? null;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07070b]';
const navBase = `group relative flex min-h-12 w-full items-center rounded-xl transition-colors duration-200 ${focusRing}`;

export default function Sidebar({ collapsed = false, onCollapsedChange }: SidebarProps) {
  const { pathname } = useLocation();
  const [openGroup, setOpenGroup] = useState<string | null>(() => groupForPath(pathname) ?? 'flotte');
  const [mobileOpen, setMobileOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const transition = reduceMotion ? { duration: 0 } : { duration: 0.22, ease: 'easeOut' as const };

  useEffect(() => {
    const active = groupForPath(pathname);
    if (active) setOpenGroup(active);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const closeMobile = () => setMobileOpen(false);
  // En vue mobile, le menu reste large indépendamment de l'état desktop.
  const labelVisibility = collapsed ? 'lg:hidden' : '';

  return (
    <>
      <button
        type="button"
        aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        aria-controls="messay-admin-sidebar"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((value) => !value)}
        className={`fixed top-3 z-[70] flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#101014] text-white shadow-lg transition-[left] duration-300 lg:hidden ${mobileOpen ? 'left-[232px]' : 'left-3'}`}
      >
        {mobileOpen ? <X size={21} /> : <Menu size={21} />}
      </button>

      {mobileOpen && (
        <button type="button" aria-label="Fermer le menu latéral" className="fixed inset-0 z-[49] bg-black/70 lg:hidden" onClick={closeMobile} />
      )}

      <aside
        id="messay-admin-sidebar"
        aria-label="Navigation administrateur MESSAY"
        className={`fixed inset-y-0 left-0 z-[50] flex h-[100dvh] w-72 flex-col overflow-hidden border-r border-white/[0.07] bg-[#07070b] text-white shadow-2xl transition-[transform,width] duration-300 ease-in-out lg:w-[var(--messay-sidebar-width)] lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-orange-500/[0.07] via-transparent to-transparent" />
        <div className={`relative flex h-[88px] shrink-0 items-center border-b border-white/[0.07] ${collapsed ? 'lg:justify-center lg:px-2' : 'px-5'}`}>
          <Link to="/" onClick={closeMobile} aria-label="MESSAY — Tableau de bord" className={`flex min-w-0 items-center gap-3 ${focusRing}`}>
            <motion.div whileHover={reduceMotion ? undefined : { rotate: -6, scale: 1.06 }} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 shadow-lg shadow-orange-500/20">
              <span className="text-2xl font-black">M</span>
            </motion.div>
            <div className={`min-w-0 whitespace-nowrap ${labelVisibility}`}>
              <span className="text-[25px] font-black tracking-tight">MESSAY<span className="text-orange-500">.</span></span>
              <p className="-mt-1 text-[10px] font-medium uppercase tracking-[0.22em] text-white/40">Admin Dashboard</p>
            </div>
          </Link>
          <button
            type="button"
            aria-label={collapsed ? 'Agrandir le menu' : 'Réduire le menu'}
            aria-pressed={collapsed}
            title={collapsed ? 'Agrandir le menu' : 'Réduire le menu'}
            onClick={() => onCollapsedChange?.(!collapsed)}
            className={`absolute -bottom-4 right-2 z-20 hidden h-8 w-8 items-center justify-center rounded-xl border border-orange-500/30 bg-[#1e1718] text-orange-300 shadow-lg transition hover:scale-105 hover:bg-orange-500/20 lg:flex ${focusRing}`}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav
          aria-label="Menu principal"
          className={`relative min-h-0 flex-1 space-y-2 overflow-x-hidden overflow-y-auto overscroll-contain py-6 [scrollbar-color:#65402e_transparent] [scrollbar-width:thin] ${collapsed ? 'lg:px-2' : 'px-3'}`}
        >
          <NavLink
            to="/" end onClick={closeMobile} title={collapsed ? 'Tableau de bord' : undefined}
            aria-label="Tableau de bord"
            className={({ isActive }) => `${navBase} ${collapsed ? 'lg:justify-center lg:px-2' : 'gap-3 px-3.5'} ${isActive ? 'bg-orange-500/15 font-semibold text-orange-300 shadow-[inset_3px_0_0_#f97316]' : 'text-white/65 hover:bg-white/[0.07] hover:text-white'}`}
          >
            <Home size={19} className="shrink-0" />
            <span className={`whitespace-nowrap text-[13.5px] ${labelVisibility}`}>Tableau de bord</span>
          </NavLink>

          {menuGroups.map((group) => {
            const GroupIcon = group.icon;
            const expanded = openGroup === group.id;
            const activeLink = group.links
              .filter((link) => pathIsActive(pathname, link.path))
              .sort((a, b) => b.path.length - a.path.length)[0];
            const active = Boolean(activeLink);
            return (
              <div key={group.id}>
                <button
                  type="button"
                  title={collapsed ? group.label : undefined}
                  aria-label={group.label}
                  aria-expanded={(!collapsed || mobileOpen) && expanded}
                  aria-controls={`sidebar-group-${group.id}`}
                  onClick={() => {
                    if (collapsed && !mobileOpen) {
                      onCollapsedChange?.(false);
                      setOpenGroup(group.id);
                    } else {
                      setOpenGroup((current) => current === group.id ? null : group.id);
                    }
                  }}
                  className={`${navBase} ${collapsed ? 'lg:justify-center lg:px-2' : 'gap-3 px-3'} ${expanded || active ? 'bg-white/[0.08] text-white' : 'text-white/60 hover:bg-white/[0.06] hover:text-white'}`}
                >
                  {(expanded || active) && <motion.span transition={transition} className="absolute inset-y-3 left-0 w-[3px] rounded-r bg-orange-500" />}
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${expanded || active ? 'bg-orange-500/15 text-orange-400' : 'bg-white/[0.04]'}`}>
                    <GroupIcon size={18} />
                  </span>
                  <span className={`min-w-0 flex-1 whitespace-nowrap text-left text-[13px] font-semibold ${labelVisibility}`}>{group.label}</span>
                  <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={transition} className={`shrink-0 ${labelVisibility}`}>
                    <ChevronDown size={15} />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {(!collapsed || mobileOpen) && expanded && (
                    <motion.div
                      id={`sidebar-group-${group.id}`}
                      initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={transition}
                      className={`ml-5 overflow-hidden border-l border-white/10 pl-3 ${collapsed ? 'lg:hidden' : ''}`}
                    >
                      <div className="space-y-1 py-1">
                        {group.links.map((link) => {
                          const Icon = link.icon;
                          const selected = activeLink?.path === link.path;
                          return (
                            <NavLink
                              key={link.path} to={link.path} end onClick={closeMobile}
                              className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] font-medium transition-colors ${focusRing} ${selected ? 'bg-orange-500/15 text-orange-300' : 'text-white/50 hover:bg-white/[0.06] hover:text-white'}`}
                            >
                              <Icon size={15} className="shrink-0" />
                              <span className="min-w-0 flex-1">{link.label}</span>
                              {selected && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-orange-400" />}
                            </NavLink>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        <footer className={`relative shrink-0 border-t border-white/[0.07] ${collapsed ? 'lg:p-2' : 'p-3'}`}>
          <div className={`rounded-2xl border border-white/[0.08] bg-white/[0.04] ${collapsed ? 'lg:flex lg:justify-center lg:p-3' : 'p-3'}`} title={collapsed ? 'MESSAY PRO — Administration des transports' : undefined}>
            <div className="flex items-center gap-2 text-orange-300">
              <Sparkles size={17} className="shrink-0" />
              <span className={`whitespace-nowrap text-[11px] font-bold tracking-wide ${labelVisibility}`}>MESSAY PRO</span>
            </div>
            <div className={`mt-1 flex items-center gap-2 text-[10px] text-white/40 ${labelVisibility}`}>
              <Settings2 size={12} /> Administration des transports
            </div>
          </div>
        </footer>
      </aside>
    </>
  );
}
