import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EMPTY_PUBLIC_PRODUCTS, fetchPublicProducts } from './publicStats';
import {
  Smartphone,
  Building2,
  Repeat,
  Landmark,
  ShieldCheck,
  Phone,
  Mail,
  MapPin,
  ArrowRight,
} from 'lucide-react';

const CHANNELS = [
  {
    icon: Smartphone,
    title: 'M-Pesa STK Push & Paybill',
    summary:
      'Initiate deposits and loan installments directly from your member portal with immediate receipt confirmation and ledger reconciliation.',
  },
  {
    icon: Building2,
    title: 'Employer Payroll Check-Off',
    summary:
      'Partner institutions remit monthly BOSA deposits and loan deductions through bulk schedules posted to every employee ledger.',
  },
  {
    icon: Repeat,
    title: 'Automated Standing Orders',
    summary:
      'Schedule recurring transfers between member savings and loan schedules to maintain uninterrupted repayment history and eligibility.',
  },
  {
    icon: Landmark,
    title: 'Physical Branch & Member Desk',
    summary:
      'Assisted onboarding, guarantor verification, and printable statement issuance handled at SACCO service counters.',
  },
];

const SAFEGUARDS = [
  { label: 'Core Liquidity Standard', value: 'SASRA >= 20% benchmark tracked' },
  { label: 'Authorization Model', value: 'Maker-Checker dual approval' },
  { label: 'Audit Accountability', value: 'Immutable transaction reference IDs' },
];

const SaccoChannelsOverviewSection = ({ organization = null }) => {
  const [liveOrg, setLiveOrg] = useState(organization || EMPTY_PUBLIC_PRODUCTS.organization);

  useEffect(() => {
    if (organization) {
      setLiveOrg(organization);
      return undefined;
    }
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchPublicProducts();
        if (mounted && data?.organization) setLiveOrg(data.organization);
      } catch {
        // Default contact info remains active offline
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [organization]);

  const orgName = liveOrg?.name || 'Imara SACCO';
  const orgPhone = liveOrg?.phone || '+254 700 412 890';
  const orgEmail = liveOrg?.email || 'hello@imarasacco.co.ke';
  const orgAddress = liveOrg?.address || 'Kisii, Kenya';

  return (
    <section
      aria-labelledby="channels-heading"
      className="py-16 sm:py-20 bg-[#FAF7F1] border-t border-[#E8E1D8]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="text-xs uppercase tracking-[0.1em] text-[#614432] font-semibold">
              Collection Channels & Safeguards
            </span>
            <h2
              id="channels-heading"
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1F1B18] mt-2"
            >
              Flexible ways to deposit, repay, and engage {orgName}
            </h2>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/support"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold bg-[#493326] text-[#FAF7F1] hover:bg-[#3A271C] transition-colors"
            >
              Submit Inquiry / Employer Check-Off
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link
              to="/about"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold border border-[#D7BE9D] bg-white text-[#493326] hover:bg-[#F3ECE2] transition-colors"
            >
              Governance & Audit Controls
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {CHANNELS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-lg bg-white border border-[#E8E1D8] p-5 space-y-3"
              >
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] text-[#493326]">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <h3 className="font-display text-base font-bold text-[#1F1B18]">
                  {item.title}
                </h3>
                <p className="text-sm text-[#4B433C] leading-relaxed">
                  {item.summary}
                </p>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg bg-white border border-[#E8E1D8] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {SAFEGUARDS.map((item) => (
              <div key={item.label} className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider font-semibold text-[#614432]">
                  <ShieldCheck size={14} aria-hidden="true" />
                  {item.label}
                </span>
                <p className="text-sm font-bold text-[#1F1B18]">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 lg:border-l lg:border-[#E8E1D8] lg:pl-6 flex flex-col gap-2 text-sm text-[#4B433C]">
            <div className="flex items-center gap-2 font-semibold text-[#1F1B18]">
              <MapPin size={15} className="text-[#614432] shrink-0" aria-hidden="true" />
              <span>{orgName} · {orgAddress}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <a
                href={`tel:${orgPhone.replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1.5 font-semibold text-[#493326] hover:text-[#614432] underline underline-offset-4"
              >
                <Phone size={14} aria-hidden="true" />
                {orgPhone}
              </a>
              <a
                href={`mailto:${orgEmail}`}
                className="inline-flex items-center gap-1.5 font-semibold text-[#493326] hover:text-[#614432] underline underline-offset-4"
              >
                <Mail size={14} aria-hidden="true" />
                {orgEmail}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SaccoChannelsOverviewSection;
