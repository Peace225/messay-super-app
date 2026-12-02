import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';

export default function DashboardLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const previousOpen = useRef(false);

  useEffect(() => { setMobileMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    const wasOpen = previousOpen.current;
    previousOpen.current = mobileMenuOpen;
    if (!mobileMenuOpen) {
      if (wasOpen) menuButtonRef.current?.focus();
      return;
    }
    // Conserver la position de défilement derrière le tiroir mobile.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onEscape);
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-[#F8F9FB]">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onMobileClose={() => setMobileMenuOpen(false)}
      />
      <div className="flex min-h-screen min-w-0 flex-col lg:ml-72">
        <Header
          onMenuClick={() => setMobileMenuOpen(open => !open)}
          mobileMenuOpen={mobileMenuOpen}
          menuButtonRef={menuButtonRef}
        />
        <main id="messay-main-content" className="min-w-0 flex-1 p-3 sm:p-5 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
