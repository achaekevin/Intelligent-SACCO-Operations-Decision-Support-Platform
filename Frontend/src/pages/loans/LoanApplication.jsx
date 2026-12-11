import { useState, useEffect, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import UnifiedLoanApplicationForm from '../../components/loans/UnifiedLoanApplicationForm'
import InlineErrorAlert from '../../components/errors/InlineErrorAlert'
import { formatErrorMessage, parseApiError } from '../../utils/apiError'

const LoanApplication = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const prefill = location.state || {}

  const [members, setMembers] = useState([])
  const [products, setProducts] = useState([])
  const [selectedMemberId, setSelectedMemberId] = useState(prefill.memberId ? String(prefill.memberId) : '')
  const [memberContext, setMemberContext] = useState(null)
  const [loadingContext, setLoadingContext] = useState(false)
  const [loadingInitial, setLoadingInitial] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const loadInitialData = useCallback(async () => {
    setLoadingInitial(true)
    setLoadError(null)
    try {
      const [mRes, pRes] = await Promise.all([
        api.get('/api/v1/members', { params: { limit: 100, status: 'active' } }),
        api.get('/api/v1/loans/products'),
      ])
      const memberList = mRes.data?.data || []
      const productList = pRes.data?.data || []
      setMembers(memberList)
      setProducts(productList)
      if (prefill.memberId && memberList.some((m) => String(m.id) === String(prefill.memberId))) {
        setSelectedMemberId(String(prefill.memberId))
      }
    } catch (err) {
      const parsed = parseApiError(err)
      setLoadError(parsed)
      toast.error(formatErrorMessage(parsed, 'Failed to load members or loan products'))
    } finally {
      setLoadingInitial(false)
    }
  }, [prefill.memberId])

  useEffect(() => {
    loadInitialData()
  }, [loadInitialData])

  useEffect(() => {
    if (!selectedMemberId) {
      setMemberContext(null)
      return
    }
    let active = true
    setLoadingContext(true)
    api
      .get(`/api/v1/loans/member-context/${selectedMemberId}`)
      .then((res) => {
        if (active) setMemberContext(res.data?.data || null)
      })
      .catch((err) => {
        if (active) {
          setMemberContext(null)
          toast.warning(formatErrorMessage(err, 'Could not load full financial profile for selected member'))
        }
      })
      .finally(() => {
        if (active) setLoadingContext(false)
      })
    return () => {
      active = false
    }
  }, [selectedMemberId])

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader
        title="Register Loan Application"
        subtitle="Submit a borrower loan application with profile verification, guarantors, document uploads, and borrower declaration"
      />
      {loadError && <InlineErrorAlert error={loadError} onRetry={loadInitialData} />}
      <Card title="Loan Application &amp; Instant Interest Calculator">
        {loadingInitial ? (
          <p className="text-sm text-[#746C64] py-4">Loading active SACCO members and loan products...</p>
        ) : (
          <UnifiedLoanApplicationForm
            staffMode
            products={products}
            members={members}
            selectedMemberId={selectedMemberId}
            onSelectMember={setSelectedMemberId}
            memberContext={memberContext}
            loadingMemberContext={loadingContext}
            initialProductId={prefill.loanProductId ? String(prefill.loanProductId) : ''}
            initialPrincipalAmount={prefill.principalAmount ? String(prefill.principalAmount) : ''}
            onSubmitted={(createdLoan) => {
              navigate(createdLoan?.id ? `/loans/${createdLoan.id}` : '/loans')
            }}
          />
        )}
      </Card>
    </div>
  )
}

export default LoanApplication
