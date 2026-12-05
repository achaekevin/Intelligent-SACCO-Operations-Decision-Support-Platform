import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Mail, Phone, MapPin } from 'lucide-react';
import ImaraLogo from '../common/ImaraLogo';

const LandingFooter = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const handleAnchor = (e, id) => {
    e.preventDefault();
    if (location.pathname !== '/') {
      navigate(`/#${id}`);
      return;
    }
    if (id === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      window.history.replaceState(null, '', '/');
      return;
    }
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `/#${id}`);
    }
  };

  return (
    <footer className="bg-[#181C1B] text-[#E6E2D8] border-t border-[#2B312F]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#2B312F]">
          {/* Platform Information */}
          <div className="md:col-span-5 space-y-4">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <ImaraLogo size={32} variant="editorial" />
              <div>
                <span className="font-display font-semibold text-base text-white block leading-tight">
                  Imara SACCO
                </span>
                <span className="text-[11px] uppercase tracking-[0.12em] text-[#B5975B] block">
                  Operations &amp; Decision Support
                </span>
              </div>
            </Link>
            <p className="text-sm text-[#A9AFAC] leading-relaxed max-w-sm">
              An intelligent cooperative banking platform built for disciplined member management,
              automated credit scoring, and real-time financial oversight.
            </p>
          </div>

          {/* Navigation Links */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#C4AA74]">
              Platform
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="/#home"
                  onClick={(e) => handleAnchor(e, 'home')}
                  className="text-[#C7CBC8] hover:text-white transition-colors"
                >
                  Home
                </a>
              </li>
              <li>
                <a
                  href="/#features"
                  onClick={(e) => handleAnchor(e, 'features')}
                  className="text-[#C7CBC8] hover:text-white transition-colors"
                >
                  Features
                </a>
              </li>
              <li>
                <a
                  href="/#about"
                  onClick={(e) => handleAnchor(e, 'about')}
                  className="text-[#C7CBC8] hover:text-white transition-colors"
                >
                  About
                </a>
              </li>
              <li>
                <a
                  href="/#contact"
                  onClick={(e) => handleAnchor(e, 'contact')}
                  className="text-[#C7CBC8] hover:text-white transition-colors"
                >
                  Contact
                </a>
              </li>
              <li>
                <Link to="/login" className="text-[#C7CBC8] hover:text-white transition-colors">
                  Workspace Login
                </Link>
              </li>
              <li>
                <Link to="/register" className="text-[#C7CBC8] hover:text-white transition-colors">
                  Register SACCO
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Information */}
          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#C4AA74]">
              Contact
            </h3>
            <ul className="space-y-3 text-sm text-[#C7CBC8]">
              <li className="flex items-start gap-2.5">
                <Mail size={16} className="text-[#C4AA74] mt-0.5 shrink-0" />
                <a href="mailto:hello@imarasacco.co.ke" className="hover:text-white transition-colors">
                  hello@imarasacco.co.ke
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone size={16} className="text-[#C4AA74] mt-0.5 shrink-0" />
                <a href="tel:+254700412890" className="hover:text-white transition-colors">
                  +254 700 412 890
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin size={16} className="text-[#C4AA74] mt-0.5 shrink-0" />
                <span>Upper Hill Financial District, Nairobi, Kenya</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Legal & Bottom Bar */}
        <div className="pt-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#949A97]">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1">
            <span>© {new Date().getFullYear()} Imara SACCO. All rights reserved.</span>
            <span>
              Designed by <span className="text-[#C4AA74] font-medium">Kevin Achae</span>
            </span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-white transition-colors">
              Terms &amp; Conditions
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default LandingFooter;
