import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, ArrowUpRight, MapPin, Phone, Mail, ShieldCheck } from 'lucide-react';
import ImaraLogo from '../common/ImaraLogo';
import { useAuth } from '../../hooks/useAuth';
import { ROLES } from '../../constants/roles';

export const TOP_HEADER_LINKS = [
  { label: 'Requirements', id: 'requirements', path: '/requirements' },
  { label: 'Live Figures', id: 'statistics', path: '/statistics' },
  { label: 'Branches & Support', id: 'support', path: '/support' },
  { label: 'FAQs', id: 'faqs', path: '/faqs' },
];

export const MAIN_HEADER_LINKS = [
  { label: 'Home', id: 'home', path: '/' },
  { label: 'Features', id: 'features', path: '/features' },
  { label: 'Invest With Us', id: 'invest', path: '/invest' },
  { label: 'Member Benefits', id: 'benefits', path: '/benefits' },
  { label: 'Workflow', id: 'workflow', path: '/workflow' },
  { label: 'About', id: 'about', path: '/about' },
];

const LandingNavbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const { isAuthenticated, user } = useAuth();

  const dashboardPath =
    (user?.role || '').toLowerCase() === ROLES.MEMBER ? '/portal' : '/dashboard';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  const handleNavClick = () => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <>
      <div
        role="region"
        aria-label="Institutional contact and quick resources"
        className="bg-[#493326] text-[#FAF7F1] border-b border-[#3A271C] text-xs"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to="/support"
              onClick={handleNavClick}
              className="inline-flex items-center gap-1.5 text-[#D7BE9D] hover:text-white transition-colors truncate"
            >
              <MapPin size={13} className="shrink-0" />
              <span className="truncate">Kisii, Kenya · Branch Network</span>
            </Link>
            <a
              href="tel:+254700412890"
              className="hidden sm:inline-flex items-center gap-1.5 text-[#FAF7F1]/85 hover:text-white transition-colors whitespace-nowrap"
            >
              <Phone size={12} className="text-[#D7BE9D] shrink-0" />
              <span>+254 700 412 890</span>
            </a>
            <a
              href="mailto:hello@imarasacco.co.ke"
              className="hidden lg:inline-flex items-center gap-1.5 text-[#FAF7F1]/85 hover:text-white transition-colors whitespace-nowrap"
            >
              <Mail size={12} className="text-[#D7BE9D] shrink-0" />
              <span>hello@imarasacco.co.ke</span>
            </a>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden xl:inline-flex items-center gap-1 text-[11px] font-mono text-[#D7BE9D] pr-2 border-r border-[#79563F]/60">
              <ShieldCheck size={12} />
              <span>SASRA-Aligned Cooperative</span>
            </span>

            <nav aria-label="Secondary quick links" className="hidden md:flex items-center gap-4">
              {TOP_HEADER_LINKS.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={handleNavClick}
                    className={`text-[11px] whitespace-nowrap transition-colors ${
                      active
                        ? 'font-semibold text-[#D7BE9D] underline underline-offset-4'
                        : 'font-medium text-[#FAF7F1]/90 hover:text-[#D7BE9D]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <Link
              to="/faqs"
              onClick={handleNavClick}
              className="md:hidden text-[11px] font-semibold text-[#D7BE9D] hover:text-white whitespace-nowrap"
            >
              FAQs
            </Link>
          </div>
        </div>
      </div>

      <header
        className={`sticky top-0 z-40 transition-all duration-200 border-b ${
          scrolled
            ? 'landing-glass-nav border-[#D7BE9D]/60'
            : 'landing-glass-nav-top border-[#E8E1D8]/80'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-[72px] flex items-center justify-between gap-4">
            <Link
              to="/"
              onClick={handleNavClick}
              className="flex items-center gap-2.5 shrink-0 focus:outline-none"
            >
              <ImaraLogo size={34} variant="editorial" />
              <div className="leading-tight">
                <span className="font-display font-semibold text-base tracking-tight text-[#292521] block">
                  Imara SACCO
                </span>
                <span className="text-[11px] uppercase tracking-[0.12em] text-[#746C64] font-medium block">
                  Operations Suite
                </span>
              </div>
            </Link>

            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-5 xl:gap-6">
              {MAIN_HEADER_LINKS.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={handleNavClick}
                    className={`text-sm whitespace-nowrap transition-colors relative py-1 after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:bg-[#79563F] after:transition-all after:duration-200 ${
                      active
                        ? 'font-semibold text-[#292521] after:w-full'
                        : 'font-medium text-[#746C64] hover:text-[#292521] after:w-0 hover:after:w-full'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="hidden lg:flex items-center gap-2.5 shrink-0">
              {isAuthenticated && (
                <Link
                  to={dashboardPath}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#493326] bg-[#F1ECE4] border border-[#D7BE9D] rounded-md hover:bg-[#E8E1D8] transition-colors whitespace-nowrap"
                >
                  Workspace
                  <ArrowUpRight size={14} />
                </Link>
              )}
              <Link
                to="/join-member"
                className="inline-flex items-center justify-center px-3.5 py-2 text-sm font-medium text-white bg-[#493326] hover:bg-[#3A271C] rounded-md transition-colors whitespace-nowrap"
              >
                Become a Member
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-[#292521] bg-white border border-[#E8E1D8] rounded-md hover:border-[#79563F] hover:bg-[#FAF7F1] transition-colors whitespace-nowrap"
              >
                Login
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="lg:hidden p-2 rounded-md border border-[#E8E1D8] bg-white text-[#292521] hover:bg-[#F1ECE4] transition-colors"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-[#E8E1D8] bg-white px-4 py-5 space-y-4">
            <div className="space-y-1">
              <p className="px-3 text-[10px] font-mono uppercase tracking-[0.14em] text-[#79563F]">
                Main Menu
              </p>
              <nav aria-label="Mobile primary navigation" className="flex flex-col space-y-1">
                {MAIN_HEADER_LINKS.map((item) => (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={handleNavClick}
                    className={`px-3 py-2 text-sm rounded-md transition-colors ${
                      location.pathname === item.path
                        ? 'bg-[#FAF7F1] font-semibold text-[#493326]'
                        : 'font-medium text-[#292521] hover:bg-[#FAF7F1]'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="pt-3 border-t border-[#E8E1D8] space-y-1">
              <p className="px-3 text-[10px] font-mono uppercase tracking-[0.14em] text-[#79563F]">
                Resources &amp; Help
              </p>
              <nav aria-label="Mobile quick links" className="grid grid-cols-2 gap-1">
                {TOP_HEADER_LINKS.map((item) => (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={handleNavClick}
                    className={`px-3 py-2 text-xs rounded-md transition-colors ${
                      location.pathname === item.path
                        ? 'bg-[#FAF7F1] font-semibold text-[#493326]'
                        : 'font-medium text-[#574E47] hover:bg-[#FAF7F1]'
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="pt-3 border-t border-[#E8E1D8] flex flex-col gap-2.5">
              {isAuthenticated && (
                <Link
                  to={dashboardPath}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#493326] bg-[#F1ECE4] border border-[#D7BE9D] rounded-md"
                >
                  Go to Workspace
                  <ArrowUpRight size={15} />
                </Link>
              )}
              <Link
                to="/join-member"
                className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#493326] rounded-md hover:bg-[#3A271C]"
              >
                Become a Member
              </Link>
              <Link
                to="/login"
                className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-[#292521] bg-white border border-[#E8E1D8] rounded-md hover:bg-[#FAF7F1]"
              >
                Login
              </Link>
            </div>
          </div>
        )}
      </header>
    </>
  );
};

export default LandingNavbar;
