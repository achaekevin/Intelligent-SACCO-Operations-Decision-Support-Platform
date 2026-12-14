import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import LandingNavbar from '../../components/landing/LandingNavbar';
import LandingFooter from '../../components/landing/LandingFooter';
import { usePublicPageMetadata } from '../../utils/documentMeta';

const LEGAL_DOCUMENTS = {
  privacy: {
    eyebrow: 'Legal & Data Stewardship',
    title: 'Privacy Policy',
    updated: 'Effective December 2026',
    intro:
      'Imara SACCO Operations Suite is committed to protecting institutional member records, financial ledgers, and operational telemetry in accordance with cooperative governance standards.',
    sections: [
      {
        heading: '1. Information We Process',
        body: 'We process member registration profiles, national identification verification records, savings and share capital balances, loan application evaluations, and system audit logs strictly on behalf of authorized SACCO institutions.',
      },
      {
        heading: '2. Purpose of Data Processing',
        body: 'Data is used solely to administer member accounts, execute deposits and withdrawals, evaluate loan eligibility, generate statutory financial statements, and maintain fraud and anomaly monitoring.',
      },
      {
        heading: '3. Security & Access Controls',
        body: 'All accounts are protected by role-based access permissions, encrypted credential storage, session timeouts, and immutable audit trails covering sensitive ledger and approval actions.',
      },
      {
        heading: '4. Data Retention & Inquiries',
        body: 'Financial records are retained in line with cooperative regulatory obligations. For data governance inquiries, contact hello@imarasacco.co.ke.',
      },
    ],
  },
  terms: {
    eyebrow: 'Platform Governance',
    title: 'Terms & Conditions',
    updated: 'Effective December 2026',
    intro:
      'These Terms & Conditions govern institutional and member access to the Imara SACCO Operations & Decision Support Platform.',
    sections: [
      {
        heading: '1. Authorized Use',
        body: 'Access to staff consoles, approval engines, and member portals is restricted to verified cooperative institutions and their registered members under assigned role permissions.',
      },
      {
        heading: '2. Operational & Credit Decisions',
        body: 'Automated eligibility checks, workflow routing, and financial health indicators provide decision support based on configured SACCO rules. Final lending and governance responsibility remains with authorized SACCO officers and committees.',
      },
      {
        heading: '3. Account Integrity',
        body: 'Users must safeguard login credentials and report unauthorized activity immediately. Actions performed under authenticated sessions are logged for audit compliance.',
      },
      {
        heading: '4. Platform Availability & Contact',
        body: 'We maintain disciplined operational uptime and scheduled maintenance practices. Questions regarding institutional licensing may be directed to hello@imarasacco.co.ke.',
      },
    ],
  },
};

const LegalPage = ({ type = 'privacy' }) => {
  const doc = LEGAL_DOCUMENTS[type] || LEGAL_DOCUMENTS.privacy;

  usePublicPageMetadata({
    title: doc.title,
    description: doc.intro,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [type]);

  return (
    <div className="landing-readable min-h-dvh flex flex-col bg-[#F8F6F2] text-[#1F1B18]">
      <LandingNavbar />

      <main className="flex-1 py-14 sm:py-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#493326] hover:text-[#614432] transition-colors mb-8"
          >
            <ArrowLeft size={16} />
            Back to Home
          </Link>

          <article className="bg-white border border-[#E8E1D8] rounded-lg p-8 sm:p-12 shadow-card">
            <div className="border-b border-[#E8E1D8] pb-6 mb-8">
              <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
                {doc.eyebrow}
              </span>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#1F1B18] mt-2">
                {doc.title}
              </h1>
              <p className="text-sm text-[#4B433C] font-medium mt-2">{doc.updated}</p>
            </div>

            <p className="text-base text-[#3D3630] leading-relaxed mb-8">{doc.intro}</p>

            <div className="space-y-7">
              {doc.sections.map((section) => (
                <section key={section.heading} className="space-y-2">
                  <h2 className="font-display text-lg font-bold text-[#1F1B18]">
                    {section.heading}
                  </h2>
                  <p className="text-[15px] text-[#4B433C] leading-relaxed">{section.body}</p>
                </section>
              ))}
            </div>
          </article>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
};

export default LegalPage;
