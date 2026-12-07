import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Plus, Eye, Check, X, ShieldCheck } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const MemberLoans = () => {
  const [myLoans, setMyLoans] = useState([])
  const [products, setProducts] = useState([])
  const [guarantors, setGuarantors] = useState([])
  const [loading, setLoading] = useState(true)
  const [showApply, setShowApply] = useState(false)
  const [scheduleData, setScheduleData] = useState(null)
  const [form, setForm] = useState({ loanProductId: '', principalAmount: '', termMonths: 12, purpose: '' })

  const loadAll = async () => {
    setLoading(true)
    try {
      const [lRes, pRes, gRes] = await Promise.all([
        axios.get(`${API_URL}/loans/my?limit=50`, authHeader()),
        axios.get(`${API_URL}/loans/products`, authHeader()),
        axios.get(`${API_URL}/loans/guarantors/my?limit=50`, authHeader()),
      ])
      setMyLoans(lRes.data?.data || [])
      const prods = pRes.data?.data || []
      setProducts(prods)
      if (!form.loanProductId && prods.length > 0) {
        setForm((f) => ({ ...f, loanProductId: prods[0].id }))
      }
      setGuarantors(gRes.data?.data || [])
    } catch {
      toast.error('Failed to load your loan portfolio')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const submitApplication = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/loans/apply`, {
        loanProductId: form.loanProductId || products[0]?.id,
        principalAmount: Number(form.principalAmount),
        termMonths: Number(form.termMonths),
        purpose: form.purpose,
        disbursementMethod: 'account_credit',
      }, authHeader())
      toast.success('Loan application submitted for Loan Officer appraisal')
      setShowApply(false)
      setForm({ ...form, principalAmount: '', purpose: '' })
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit loan application')
    }
  }

  const openSchedule = async (loan) => {
    try {
      const res = await axios.get(`${API_URL}/loans/${loan.id}/schedule`, authHeader())
      setScheduleData(res.data?.data || null)
    } catch {
      toast.error('Could not load repayment schedule')
    }
  }

  const respondGuarantor = async (id, action) => {
    try {
      await axios.patch(`${API_URL}/loans/guarantors/${id}/${action}`, {}, authHeader())
      toast.success(`Guarantor request ${action === 'accept' ? 'accepted' : 'declined'}`)
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Loans &amp; Guarantor Commitments"
        subtitle="Apply for loans, inspect repayment schedules, and manage guarantor invitations"
        actions={<Button icon={Plus} onClick={() => setShowApply((s) => !s)}>{showApply ? 'Cancel Application' : 'Apply for a Loan'}</Button>}
      />

      {showApply && (
        <Card title="Personal Loan Application">
          <form onSubmit={submitApplication} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="text-xs font-bold text-[#746C64]">Loan Product</label>
              <select
                required value={form.loanProductId}
                onChange={(e) => setForm({ ...form, loanProductId: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.interestRate}% · Max {formatKES(p.maxAmount)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-[#746C64]">Amount Requested (KES)</label>
              <input
                required type="number" min="1000" value={form.principalAmount}
                onChange={(e) => setForm({ ...form, principalAmount: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#746C64]">Repayment Period (Months)</label>
              <input
                required type="number" min="1" max="60" value={form.termMonths}
                onChange={(e) => setForm({ ...form, termMonths: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#746C64]">Loan Purpose</label>
              <input
                required minLength={10} placeholder="e.g. Home improvement or education fees"
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                className="w-full px-3 py-2 border rounded-xl mt-1"
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit">Submit Loan Application</Button>
            </div>
          </form>
        </Card>
      )}

      <Card title="My Loan Applications &amp; Active Facilities">
        {loading ? (
          <p className="text-sm text-[#746C64] py-4">Loading your loans...</p>
        ) : myLoans.length === 0 ? (
          <p className="text-sm text-[#746C64] py-4">You have no loan applications or active loans yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                  <th className="p-3">Reference</th>
                  <th className="p-3">Product</th>
                  <th className="p-3 text-right">Principal</th>
                  <th className="p-3 text-right">Outstanding</th>
                  <th className="p-3">Term</th>
                  <th className="p-3">Applied</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Schedule</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {myLoans.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 font-mono font-bold text-xs">{l.loanNumber}</td>
                    <td className="p-3 text-xs">{l.product?.name || l.type}</td>
                    <td className="p-3 text-right font-bold">{formatKES(l.principalAmount)}</td>
                    <td className="p-3 text-right">{formatKES(l.principalBalance)}</td>
                    <td className="p-3 text-xs">{l.termMonths} mo</td>
                    <td className="p-3 text-xs">{formatDate(l.applicationDate)}</td>
                    <td className="p-3"><Badge>{l.status}</Badge></td>
                    <td className="p-3">
                      <button onClick={() => openSchedule(l)} className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1">
                        <Eye size={13} /> Schedule
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {scheduleData && (
        <Card title={`Repayment Schedule — ${scheduleData.loan?.loanNumber}`}>
          <div className="flex justify-end mb-2">
            <button onClick={() => setScheduleData(null)} className="text-xs font-bold text-[#746C64] hover:underline">Close Schedule</button>
          </div>
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bg-[#FAF7F1] uppercase text-[#746C64]">
                  <th className="p-2">#</th>
                  <th className="p-2">Due Date</th>
                  <th className="p-2 text-right">Total Due</th>
                  <th className="p-2 text-right">Principal</th>
                  <th className="p-2 text-right">Interest</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(scheduleData.schedule || []).map((s) => (
                  <tr key={s.installmentNumber}>
                    <td className="p-2">{s.installmentNumber}</td>
                    <td className="p-2">{formatDate(s.dueDate)}</td>
                    <td className="p-2 text-right font-bold">{formatKES(s.dueAmount)}</td>
                    <td className="p-2 text-right">{formatKES(s.principalDue)}</td>
                    <td className="p-2 text-right">{formatKES(s.interestDue)}</td>
                    <td className="p-2"><Badge>{s.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card title="My Guarantor Commitments">
        {guarantors.length === 0 ? (
          <p className="text-xs text-[#746C64] py-3 flex items-center gap-2">
            <ShieldCheck size={15} className="text-[#79563F]" /> You currently have no guarantor requests or commitments.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {guarantors.map((g) => (
              <div key={g.id} className="flex flex-wrap justify-between items-center p-3 rounded-xl bg-[#FAF7F1] border gap-2">
                <div>
                  <p className="font-bold">
                    Borrower: {g.loan?.member?.firstName} {g.loan?.member?.lastName} ({g.loan?.loanNumber})
                  </p>
                  <p className="text-[#746C64]">Guaranteed Amount: {formatKES(g.amountGuaranteed)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{g.status}</Badge>
                  {g.status === 'pending' && (
                    <>
                      <Button size="sm" icon={Check} onClick={() => respondGuarantor(g.id, 'accept')}>Accept</Button>
                      <Button size="sm" variant="outline" icon={X} onClick={() => respondGuarantor(g.id, 'decline')}>Decline</Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

export default MemberLoans
