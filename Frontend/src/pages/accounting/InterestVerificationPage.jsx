import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import { formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const InterestVerificationPage = () => {
  const [data, setData] = useState({ summary: {}, loans: [] })

  useEffect(() => {
    axios.get(`${API_URL}/accounting/interest-verification`, authHeader())
      .then((res) => setData(res.data?.data || { summary: {}, loans: [] }))
      .catch(() => toast.error('Failed to load interest verification'))
  }, [])

  const s = data.summary || {}

  return (
    <div className="space-y-6">
      <PageHeader title="Interest Calculation & Verification" subtitle="Cross-check expected loan interest yield, collected interest, and savings interest liability" />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card title="Expected Portfolio Interest"><p className="text-xl font-black">{formatKES(s.expectedLoanInterestPortfolio || 0)}</p></Card>
        <Card title="Collected Interest To Date"><p className="text-xl font-black text-[#287A52]">{formatKES(s.collectedLoanInterestToDate || 0)}</p></Card>
        <Card title="Receivable Interest"><p className="text-xl font-black text-[#79563F]">{formatKES(s.unearnedOrReceivableInterest || 0)}</p></Card>
        <Card title="Est. Annual Savings Interest"><p className="text-xl font-black text-[#B42318]">{formatKES(s.projectedAnnualSavingsInterestExpense || 0)}</p></Card>
      </div>

      <Card title="Per-Loan Interest Reconciliation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Loan #</th>
                <th className="p-3">Member</th>
                <th className="p-3 text-right">Principal</th>
                <th className="p-3 text-right">Rate</th>
                <th className="p-3 text-right">Expected Interest</th>
                <th className="p-3 text-right">Collected Interest</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(data.loans || []).length === 0 ? (
                <tr><td colSpan="6" className="p-4 text-center text-[#746C64]">No disbursed loans to verify yet.</td></tr>
              ) : data.loans.map((l) => (
                <tr key={l.loan_number}>
                  <td className="p-3 font-mono font-bold">{l.loan_number}</td>
                  <td className="p-3">{l.first_name} {l.last_name} ({l.member_number})</td>
                  <td className="p-3 text-right">{formatKES(l.principal_amount)}</td>
                  <td className="p-3 text-right">{l.interest_rate}%</td>
                  <td className="p-3 text-right font-semibold">{formatKES(l.total_interest)}</td>
                  <td className="p-3 text-right font-bold text-[#287A52]">{formatKES(l.interest_collected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default InterestVerificationPage
