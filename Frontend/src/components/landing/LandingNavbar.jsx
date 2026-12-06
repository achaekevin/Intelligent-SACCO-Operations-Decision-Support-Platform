import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import ImaraLogo from '../common/ImaraLogo';
import { useAuth } from '../../hooks/useAuth';
import { ROLES } from '../../constants/roles';

const NAV_LINKS = [
  { label: 'Home', id: 'home' },
  { label: 'Features', id: 'features' },
  { label: 'About', id: 'about' },
  { label: 'Contact', id: 'contact' },
];

const LandingNavbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();

  const dashboardPath =
    (user?.role || '').toLowerCase() === ROLES.MEMBER ? '/portal' : '/dashboard';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close mobile menu when route changes
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  const handleSectionClick = (e, sectionId) => {
    e.preventDefault();
    setMobileOpen(false);

    if (location.pathname !== '/') {
      navigate(`/#${sectionId}`);
      return;
    }

    if (sectionId === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.history.replaceState(null, '', '/');
      return;
    }

    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `/#${sectionId}`);
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-200 border-b ${
        scrolled
          ? 'landing-glass-nav border-[#D7BE9D]/70 shadow-sm'
          : 'bg-[#F8F6F2]/95 border-[#E8E1D8]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-[72px] flex items-center justify-between gap-6">
          {/* Brand */}
          <Link
            to="/"
            onClick={(e) => location.pathname === '/' && handleSectionClick(e, 'home')}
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

          {/* Desktop Navigation Links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8">
            {NAV_LINKS.map((item) => (
              <a
                key={item.id}
                href={`/#${item.id}`}
                onClick={(e) => handleSectionClick(e, item.id)}
                className="text-sm font-medium text-[#746C64] hover:text-[#292521] transition-colors relative py-1 after:absolute after:left-0 after:bottom-0 after:h-[1.5px] after:w-0 after:bg-[#79563F] hover:after:w-full after:transition-all after:duration-200"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Desktop Auth Actions */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            {isAuthenticated && (
              <Link
                to={dashboardPath}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#493326] bg-[#F1ECE4] border border-[#D7BE9D] rounded-md hover:bg-[#E8E1D8] transition-colors"
              >
                Workspace
                <ArrowUpRight size={14} />
              </Link>
            )}
            <Link
              to="/login"
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-[#292521] bg-white border border-[#E8E1D8] rounded-md hover:border-[#79563F] hover:bg-[#FAF7F1] transition-colors"
            >
              Login
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#493326] hover:bg-[#5E4232] border border-[#493326] rounded-md transition-colors"
            >
              Get Started
            </Link>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden p-2 rounded-md border border-[#E8E1D8] bg-white text-[#292521] hover:bg-[#F1ECE4] transition-colors"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E8E1D8] bg-white px-4 py-5 space-y-4">
          <nav aria-label="Mobile navigation" className="flex flex-col space-y-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.id}
                href={`/#${item.id}`}
                onClick={(e) => handleSectionClick(e, item.id)}
                className="px-3 py-2.5 text-sm font-medium text-[#292521] hover:bg-[#FAF7F1] rounded-md transition-colors"
              >
                {item.label}
              </a>
            ))}
          </nav>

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
              to="/login"
              className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-[#292521] bg-white border border-[#E8E1D8] rounded-md hover:bg-[#FAF7F1]"
            >
              Login
            </Link>
            <Link
              to="/register"
              className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#493326] hover:bg-[#5E4232] rounded-md"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

export default LandingNavbar;
