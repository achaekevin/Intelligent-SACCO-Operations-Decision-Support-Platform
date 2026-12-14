import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin } from 'lucide-react';
import ImaraLogo from '../common/ImaraLogo';

const LandingFooter = () => {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <footer className="bg-[#493326] text-[#FAF7F1] border-t border-[#3A271C]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#79563F]/50">
          <div className="md:col-span-5 space-y-4">
            <Link to="/" onClick={scrollToTop} className="inline-flex items-center gap-2.5">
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

          <div className="md:col-span-4 grid grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#D7BE9D]">
                Platform
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link to="/" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Home
                  </Link>
                </li>
                <li>
                  <Link to="/features" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Features
                  </Link>
                </li>
                <li>
                  <Link to="/invest" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Invest With Us
                  </Link>
                </li>
                <li>
                  <Link to="/benefits" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Member Benefits
                  </Link>
                </li>
                <li>
                  <Link to="/about" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    About
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#D7BE9D]">
                Resources
              </h3>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link to="/workflow" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Loan Workflow
                  </Link>
                </li>
                <li>
                  <Link to="/requirements" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Requirements
                  </Link>
                </li>
                <li>
                  <Link to="/statistics" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Live Figures
                  </Link>
                </li>
                <li>
                  <Link to="/support" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    Branches &amp; Support
                  </Link>
                </li>
                <li>
                  <Link to="/faqs" onClick={scrollToTop} className="text-[#FAF7F1]/85 hover:text-white transition-colors">
                    SACCO FAQs
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="md:col-span-3 space-y-3">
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
                <span>Kisii, Kenya</span>
              </li>
            </ul>
          </div>
        </div>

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
