export const calculateLoanQuote = (principalAmount, annualRatePercent, interestMethod = 'reducing_balance', termMonths = 12) => {
  const principal = Number(principalAmount) || 0
  const rate = Number(annualRatePercent) || 0
  const months = Math.max(1, parseInt(termMonths, 10) || 1)
  const method = String(interestMethod || 'reducing_balance').toLowerCase()

  if (principal <= 0) {
    return {
      principal: 0,
      annualRate: rate,
      interestMethod: method,
      termMonths: months,
      totalInterest: 0,
      totalRepayable: 0,
      monthlyInstallment: 0,
    }
  }

  if (method === 'flat') {
    const totalInterest = Math.round((principal * (rate / 100) * (months / 12)) * 100) / 100
    const totalRepayable = Math.round((principal + totalInterest) * 100) / 100
    const monthlyInstallment = Math.round((totalRepayable / months) * 100) / 100
    return {
      principal,
      annualRate: rate,
      interestMethod: 'flat',
      termMonths: months,
      totalInterest,
      totalRepayable,
      monthlyInstallment,
    }
  }

  const monthlyRate = rate / 100 / 12
  const monthlyInstallmentRaw = monthlyRate === 0
    ? principal / months
    : (principal * monthlyRate * Math.pow(1 + monthlyRate, months)) / (Math.pow(1 + monthlyRate, months) - 1)
  const monthlyInstallment = Math.round(monthlyInstallmentRaw * 100) / 100
  const totalRepayable = Math.round((monthlyInstallment * months) * 100) / 100
  const totalInterest = Math.round(Math.max(0, totalRepayable - principal) * 100) / 100

  return {
    principal,
    annualRate: rate,
    interestMethod: 'reducing_balance',
    termMonths: months,
    totalInterest,
    totalRepayable,
    monthlyInstallment,
  }
}
