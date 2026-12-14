import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, HelpCircle, PhoneCall, Mail, ArrowRight } from 'lucide-react';

const FAQ_CATEGORIES = [
  'All',
  'Membership & Registration',
  'Savings & Share Capital',
  'Loans & Guarantors',
  'Investments & Dividends',
  'Security & Support',
];

const SACCO_FAQS = [
  {
    id: 'faq-eligibility',
    category: 'Membership & Registration',
    question: 'Who is eligible to join Imara SACCO?',
    answer:
      'Any Kenyan resident aged 18 years and above with a valid Kenyan National ID or Passport, an active phone number, and a verifiable source of income—whether formally employed, self-employed, farming, or operating an MSME—can apply to join the SACCO.',
  },
  {
    id: 'faq-join-process',
    category: 'Membership & Registration',
    question: 'How do I apply for membership and activate my portal account?',
    answer:
      'Click "Apply for Membership" to complete the 4-step online application covering your personal details, next-of-kin contacts, identification details, and registration summary, or visit our Kisii desk for assisted registration. Once registered, sign in immediately with your email and password to access your Member Portal.',
  },
  {
    id: 'faq-bosa-shares',
    category: 'Savings & Share Capital',
    question: 'What is the difference between Monthly Savings Deposits and Share Capital?',
    answer:
      'Share Capital represents permanent ownership equity in the SACCO, stays retained to strengthen cooperative capital, and earns annual dividends. Monthly Savings Deposits build your saving habit, qualify for annual interest rebates, and determine the loan multiplier limit you can borrow against.',
  },
  {
    id: 'faq-automated-savings',
    category: 'Savings & Share Capital',
    question: 'How can I make deposits or automate monthly savings contributions?',
    answer:
      'Members can deposit via SACCO branch counters in Kisii, employer payroll check-off remittances, or recurring monthly Standing Orders set inside the Member Portal. Every confirmed transaction posts automatically to your ledger with an updated balance and downloadable statement.',
  },
  {
    id: 'faq-loan-types',
    category: 'Loans & Guarantors',
    question: 'What loan products are available and how much can a member borrow?',
    answer:
      'We offer Normal Development Loans, Instant Emergency Loans, and Business & Asset Booster tiers tailored to salaried members and smallholder entrepreneurs. Eligible members borrow based on configured product ceilings and savings multipliers (such as up to 3x active deposits on development facilities).',
  },
  {
    id: 'faq-guarantors',
    category: 'Loans & Guarantors',
    question: 'How do guarantors approve a loan application in this system?',
    answer:
      'When applying for a loan in our 4-step wizard, you verify up to two active SACCO guarantors by membership number. Entering a member number only sends an invitation—each guarantor must log into their own Member Dashboard and explicitly click Accept or Decline before the application proceeds to final approval.',
  },
  {
    id: 'faq-loan-docs',
    category: 'Loans & Guarantors',
    question: 'What documents are required when applying for a loan?',
    answer:
      'You provide your valid Kenyan National ID number and KRA PIN in Step 1, then attach PDF, JPG, or PNG supporting documents in Step 3—such as your National ID copy or KRA PIN certificate, plus optional payslips, M-Pesa/bank cashflow statements, or business permits for self-employed applicants.',
  },
  {
    id: 'faq-dividends',
    category: 'Investments & Dividends',
    question: 'How are annual dividends and interest rebates calculated and distributed?',
    answer:
      'After annual financial periods close and audited statements are adopted, the SACCO declares dividend rates on Share Capital and interest rebate rates on non-withdrawable deposits. Approved payouts are calculated pro-rata and credited transparently into member ledgers.',
  },
  {
    id: 'faq-fixed-deposits',
    category: 'Investments & Dividends',
    question: 'Can members or chamas invest lump sums in Fixed Deposits?',
    answer:
      'Yes. Registered members can commit surplus funds into Fixed Deposits for agreed tenors (such as 3, 6, or 12 months) to earn higher contracted returns backed by double-entry ledger tracking and liquidity reserve monitoring.',
  },
  {
    id: 'faq-security-audit',
    category: 'Security & Support',
    question: 'How are member savings, privacy, and uploaded documents protected?',
    answer:
      'All financial operations run inside transactional double-entry ledgers with role-based permissions, dual-control loan approvals, strict magic-byte validation on uploaded documents, private access enforcement so no member can view another member’s files, and full audit logging.',
  },
  {
    id: 'faq-support-desk',
    category: 'Security & Support',
    question: 'What should I do if a loan is returned, delayed, or I need help?',
    answer:
      'Open "My Loans" in the Member Portal to inspect exact officer decision notes or guarantor acceptance status, log a complaint or enquiry via Member Support, email hello@imarasacco.co.ke, or call +254 700 412 890 during SACCO working hours.',
  },
];

const SaccoFaqsSection = () => {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [openId, setOpenId] = useState(SACCO_FAQS[0].id);

  const visibleFaqs =
    selectedCategory === 'All'
      ? SACCO_FAQS
      : SACCO_FAQS.filter((item) => item.category === selectedCategory);

  const handleCategoryChange = (cat) => {
    setSelectedCategory(cat);
    const matching = cat === 'All' ? SACCO_FAQS : SACCO_FAQS.filter((item) => item.category === cat);
    if (matching.length > 0) {
      setOpenId(matching[0].id);
    }
  };

  return (
    <section
      id="faqs"
      className="relative overflow-hidden scroll-mt-24 py-20 sm:py-24 bg-[#F1ECE4] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#D7BE9D]/40 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-0 -left-24 w-80 h-80 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-4 space-y-5">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
                Frequently Asked Questions
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
                Answers on Kenyan SACCO membership, savings, loans, and dividends
              </h2>
              <p className="text-sm text-[#746C64] mt-3 leading-relaxed">
                Browse clear guidance modeled on SASRA-aligned cooperative practices and how Imara
                SACCO processes every application and transaction.
              </p>
            </div>

            <div className="landing-glass-ivory rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#292521]">
                <HelpCircle size={17} className="text-[#493326]" />
                <span>Need direct assistance?</span>
              </div>
              <p className="text-xs text-[#746C64] leading-relaxed">
                Visit our Kisii branch counter or reach our member enquiries team directly for
                onboarding, guarantor, or statement help.
              </p>
              <div className="space-y-2 text-xs text-[#292521]">
                <a
                  href="tel:+254700412890"
                  className="flex items-center gap-2 hover:text-[#79563F] transition-colors font-medium"
                >
                  <PhoneCall size={14} className="text-[#79563F]" />
                  <span>+254 700 412 890</span>
                </a>
                <a
                  href="mailto:hello@imarasacco.co.ke"
                  className="flex items-center gap-2 hover:text-[#79563F] transition-colors font-medium"
                >
                  <Mail size={14} className="text-[#79563F]" />
                  <span>hello@imarasacco.co.ke</span>
                </a>
              </div>
              <Link
                to="/join-member"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#493326] hover:text-[#79563F] pt-1"
              >
                Open Membership Application
                <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-5">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="FAQ categories">
              {FAQ_CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleCategoryChange(category)}
                    className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors border ${
                      active
                        ? 'bg-[#493326] text-white border-[#493326]'
                        : 'bg-white/80 text-[#574E47] border-[#D7BE9D]/80 hover:border-[#79563F] hover:text-[#292521]'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3">
              {visibleFaqs.map((faq) => {
                const isOpen = openId === faq.id;
                return (
                  <div
                    key={faq.id}
                    className="landing-glass-ivory rounded-xl overflow-hidden transition-colors"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`${faq.id}-panel`}
                      onClick={() => setOpenId((prev) => (prev === faq.id ? null : faq.id))}
                      className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#FAF7F1]/70 transition-colors"
                    >
                      <div className="space-y-1">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#79563F] block">
                          {faq.category}
                        </span>
                        <span className="font-display text-sm sm:text-base font-semibold text-[#292521] block">
                          {faq.question}
                        </span>
                      </div>
                      <ChevronDown
                        size={18}
                        className={`text-[#79563F] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div
                        id={`${faq.id}-panel`}
                        className="px-5 pb-5 pt-1 border-t border-[#E8E1D8]/80 text-sm text-[#574E47] leading-relaxed"
                      >
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SaccoFaqsSection;
