import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

export const EMPTY_PUBLIC_DATA = {
  organizationName: 'Imara SACCO',
  stats: {
    totalMembers: 0,
    activeMembers: 0,
    totalBranches: 0,
    totalSavings: 0,
    totalShareCapital: 0,
    activeLoans: 0,
    pendingLoans: 0,
    outstandingLoans: 0,
    loanRecoveryRate: 0,
    par30Ratio: 0,
    liquidityRatio: 0,
    activeLoanProducts: 0,
  },
  monthlySeries: [],
  branches: [],
  recentActivity: [],
};

export const formatCompactKES = (value) => {
  const num = Number(value) || 0;
  if (num >= 1_000_000) {
    return `KES ${(num / 1_000_000).toFixed(2)}M`;
  }
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 0,
  }).format(num);
};

export const fetchPublicLandingStats = async () => {
  const res = await axios.get(`${API_URL}/public/stats`, { timeout: 5000 });
  return res.data?.data || EMPTY_PUBLIC_DATA;
};
