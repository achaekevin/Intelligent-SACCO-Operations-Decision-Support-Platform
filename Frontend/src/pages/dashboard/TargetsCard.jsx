import { Target } from 'lucide-react';
import Card from '../../components/common/Card';
import { formatKES, formatNumber } from '../../utils/format';

const TargetsCard = ({ targets }) => {
  if (!targets) return null;

  const targetItems = [
    {
      label: 'Members Served',
      actual: targets.actual.membersServed,
      target: targets.targets.membersServed,
      progress: parseFloat(targets.progress.membersServed),
      format: formatNumber,
    },
    {
      label: 'Total Transactions',
      actual: targets.actual.totalTransactions,
      target: targets.targets.totalTransactions,
      progress: parseFloat(targets.progress.totalTransactions),
      format: formatNumber,
    },
    {
      label: 'Deposits',
      actual: targets.actual.deposits,
      target: targets.targets.deposits,
      progress: parseFloat(targets.progress.deposits),
      format: formatKES,
    },
  ];

  const getProgressColor = (progress) => {
    if (progress >= 100) return 'bg-success';
    if (progress >= 75) return 'bg-[#493326] dark:bg-[#D7BE9D]';
    if (progress >= 50) return 'bg-[#79563F]';
    return 'bg-warning';
  };

  const getProgressTextColor = (progress) => {
    if (progress >= 100) return 'text-success dark:text-[#A7F3D0]';
    if (progress >= 75) return 'text-[#493326] dark:text-[#D7BE9D]';
    if (progress >= 50) return 'text-[#79563F] dark:text-[#D7BE9D]';
    return 'text-warning dark:text-[#FDE68A]';
  };

  const overallProgress = (
    (parseFloat(targets.progress.membersServed) +
      parseFloat(targets.progress.totalTransactions) +
      parseFloat(targets.progress.deposits)) /
    3
  ).toFixed(1);

  return (
    <Card className="mb-6">
      <div className="pb-4 mb-5 border-b border-[#E8E1D8] dark:border-ink-700 flex items-center gap-3">
        <div className="p-2 bg-[#FAF7F1] border border-[#E8E1D8] dark:bg-ink-900 dark:border-ink-700 rounded-lg shrink-0">
          <Target className="text-[#493326] dark:text-[#D7BE9D]" size={22} />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[#292521] dark:text-ivory">
            Daily Targets
          </h2>
          <p className="text-sm text-[#5A524B] dark:text-ink-300">
            Track your progress against today&apos;s goals
          </p>
        </div>
      </div>

      <div className="space-y-5">
        {targetItems.map((item) => (
          <div key={item.label} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#292521] dark:text-ink-200">
                {item.label}
              </span>
              <div className="text-right tabular-nums">
                <span className={`text-lg font-bold ${getProgressTextColor(item.progress)}`}>
                  {item.progress}%
                </span>
                <div className="text-xs text-[#5A524B] dark:text-ink-300">
                  {item.format(item.actual)} / {item.format(item.target)}
                </div>
              </div>
            </div>

            <div className="w-full bg-[#E8E1D8] dark:bg-ink-700 rounded-full h-3 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${getProgressColor(item.progress)}`}
                style={{ width: `${Math.min(item.progress, 100)}%` }}
              />
            </div>
          </div>
        ))}

        <div className="pt-4 border-t border-[#E8E1D8] dark:border-ink-700">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#292521] dark:text-ink-200">
              Overall Progress
            </span>
            <span className="text-lg font-bold text-[#493326] dark:text-[#D7BE9D] tabular-nums">
              {overallProgress}%
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
};

export default TargetsCard;
