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
    <footer className="bg-[#493326] text-[#FAF7F1] border-t border-[#3A271C]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#79563F]/50">
          {/* Platform Information */}
          <div className="md:col-span-5 space-y-4">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <ImaraLogo size={32} variant="editorial" />
              <div>
                <span className="font-display font-semibold text-base text-white block leading-tight">
                  Imara SACCO
                </span>
                <span className="text-[11px] uppercase tracking-[0.12em] text-[#D7BE9D] block">
                  Operations &amp; Decision Support
                </span>
              </div>
            </Link>
            <p className="text-sm text-[#FAF7F1]/80 leading-relaxed max-w-sm">
              A cooperative banking and loan workflow platform built for disciplined member records,
              rule-based policy checks, human-led appraisal, and real-time financial oversight.
            </p>
          </div>

          {/* Navigation Links */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#D7BE9D]">
              Platform
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a
                  href="/#home"
                  onClick={(e) => handleAnchor(e, 'home')}
                  className="text-[#FAF7F1]/85 hover:text-white transition-colors"
                >
                  Home
                </a>
              </li>
              <li>
                <a
                  href="/#features"
                  onClick={(e) => handleAnchor(e, 'features')}
                  className="text-[#FAF7F1]/85 hover:text-white transition-colors"
                >
                  Features
                </a>
              </li>
              <li>
                <a
                  href="/#workflow"
                  onClick={(e) => handleAnchor(e, 'workflow')}
                  className="text-[#FAF7F1]/85 hover:text-white transition-colors"
                >
                  Loan Workflow
                </a>
              </li>
              <li>
                <a
                  href="/#requirements"
                  onClick={(e) => handleAnchor(e, 'requirements')}
                  className="text-[#FAF7F1]/85 hover:text-white transition-colors"
                >
                  Loan Requirements
                </a>
              </li>
              <li>
                <a
                  href="/#support"
                  onClick={(e) => handleAnchor(e, 'support')}
                  className="text-[#FAF7F1]/85 hover:text-white transition-colors"
                >
                  Branches &amp; Support
                </a>
              </li>
              <li>
                <a
                  href="/#about"
                  onClick={(e) => handleAnchor(e, 'about')}
                  className="text-[#FAF7F1]/85 hover:text-white transition-colors"
                >
                  About
                </a>
              </li>
            </ul>
          </div>

          {/* Contact Information */}
          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#D7BE9D]">
              Contact
            </h3>
            <ul className="space-y-3 text-sm text-[#FAF7F1]/85">
              <li className="flex items-start gap-2.5">
                <Mail size={16} className="text-[#D7BE9D] mt-0.5 shrink-0" />
                <a href="mailto:hello@imarasacco.co.ke" className="hover:text-white transition-colors">
                  hello@imarasacco.co.ke
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone size={16} className="text-[#D7BE9D] mt-0.5 shrink-0" />
                <a href="tel:+254700412890" className="hover:text-white transition-colors">
                  +254 700 412 890
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin size={16} className="text-[#D7BE9D] mt-0.5 shrink-0" />
                <span>Upper Hill Financial District, Nairobi, Kenya</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Legal & Bottom Bar */}
        <div className="pt-7 flex items-center justify-center sm:justify-end gap-6 text-xs text-[#D7BE9D]">
          <Link to="/privacy" className="hover:text-white transition-colors">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-white transition-colors">
            Terms &amp; Conditions
          </Link>
        </div>
      </div>
    </footer>
  );
};

export default LandingFooter;
