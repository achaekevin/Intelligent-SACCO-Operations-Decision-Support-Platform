import { Link } from 'react-router-dom';
import { Globe, Building2, PhoneCall, MapPin, ArrowRight } from 'lucide-react';
import { formatCompactKES } from './publicStats';

const ACCESS_CHANNELS = [
  {
    icon: Globe,
    tag: 'Digital Self-Service',
    title: 'Online Member Portal',
    description:
      'Designed for low-bandwidth web access. Submit applications, upload required checklists, read return-for-correction reasons, and follow status milestones.',
    actionLabel: 'Member Portal Sign In',
    actionTo: '/login',
  },
  {
    icon: Building2,
    tag: 'Zero Exclusion Policy',
    title: 'Walk-In Staff-Assisted Desk',
    description:
      'Members using basic phones, facing connectivity limits, or preferring in-person assistance can complete and track applications at any SACCO branch counter.',
    actionLabel: 'Register Membership',
    actionTo: '/join-member',
  },
  {
    icon: PhoneCall,
    tag: 'Help & Escalation',
    title: 'Enquiries & Complaints Desk',
    description:
      'Have a delayed application or service issue? Contact our support desk on +254 700 412 890, email hello@imarasacco.co.ke, or log a ticket in Member Support.',
    actionLabel: 'Open Support via Portal',
    actionTo: '/login',
  },
];

const InclusionBranchesSection = ({
  branches = [],
  statsLoading = false,
  organizationName = 'Imara SACCO',
}) => {
  return (
    <section
      id="support"
      className="relative overflow-hidden scroll-mt-20 py-20 sm:py-24 bg-[#F8F6F2] border-b border-[#E8E1D8]"
    >
      <div className="pointer-events-none absolute top-10 -left-16 w-80 h-80 rounded-full bg-[#D7BE9D]/35 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-10 -right-16 w-96 h-96 rounded-full bg-[#79563F]/15 blur-3xl" aria-hidden="true" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <div>
          <div className="max-w-2xl mb-10">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#79563F] font-medium">
              Member Inclusion &amp; Access
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#292521] mt-2">
              Multiple ways to apply, track, and get support
            </h2>
            <p className="text-sm sm:text-base text-[#746C64] mt-3 leading-relaxed">
              Digital service does not replace personal member assistance. Every member has equal
              access through online self-service or staff-assisted branch counters.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {ACCESS_CHANNELS.map((channel) => {
              const Icon = channel.icon;
              return (
                <div
                  key={channel.title}
                  className="landing-glass-ivory rounded-xl p-6 flex flex-col justify-between gap-6"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-[#79563F]">
                        {channel.tag}
                      </span>
                      <span className="w-9 h-9 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-center">
                        <Icon size={17} className="text-[#493326]" />
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#292521]">
                      {channel.title}
                    </h3>
                    <p className="text-sm text-[#746C64] leading-relaxed">{channel.description}</p>
                  </div>

                  <div className="pt-4 border-t border-[#E8E1D8]">
                    <Link
                      to={channel.actionTo}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#493326] hover:text-[#79563F] transition-colors"
                    >
                      {channel.actionLabel}
                      <ArrowRight size={14} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Branch Directory from /public/stats */}
        <div className="landing-glass-ivory rounded-xl p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-[#E8E1D8]">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#292521]">
                Active {organizationName || 'Imara SACCO'} Branches
              </h3>
              <p className="text-xs text-[#746C64] mt-0.5">
                Walk-in assistance, document scanning, and member help desks are available at active
                branches below.
              </p>
            </div>
            <span className="font-mono text-xs text-[#79563F] self-start sm:self-auto">
              {statsLoading
                ? 'Syncing branches...'
                : `${branches.length} active branch${branches.length === 1 ? '' : 'es'}`}
            </span>
          </div>

          {branches.length === 0 ? (
            <p className="text-xs sm:text-sm text-[#746C64] pt-5">
              For assisted in-person loan filing or accessibility support, contact{' '}
              <a
                href="tel:+254700412890"
                className="font-medium text-[#493326] underline underline-offset-4"
              >
                +254 700 412 890
              </a>{' '}
              or visit our Kisii, Kenya office.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-5">
              {branches.map((branch) => (
                <div
                  key={branch.name}
                  className="p-4 rounded-md bg-[#FAF7F1] border border-[#E8E1D8] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-[#292521]">
                      <MapPin size={14} className="text-[#79563F] shrink-0" />
                      {branch.name}
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-white border border-[#E8E1D8] text-[#493326]">
                      Assisted Desk
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#746C64] font-mono pt-1 border-t border-[#E8E1D8]/70">
                    <span>{branch.members} members</span>
                    <span>{formatCompactKES(branch.savings)} savings</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default InclusionBranchesSection;
