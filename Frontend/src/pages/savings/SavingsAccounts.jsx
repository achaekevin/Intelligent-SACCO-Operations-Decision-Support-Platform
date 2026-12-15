import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { Plus, Search, Filter, Eye, X } from 'lucide-react'
import { toast } from 'react-toastify'
import axios from 'axios'
import PageHeader from '../../components/common/PageHeader'
import DataTable from '../../components/tables/DataTable'
import Badge from '../../components/common/Badge'
import Button from '../../components/common/Button'
import { formatKES, formatDate } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'

const SavingsAccounts = () => {
  const navigate = useNavigate()
  const { user } = useSelector((s) => s.auth)
  const canOpenAccount = ['sacco_admin', 'admin', 'accountant', 'finance_manager'].includes((user?.role || '').toLowerCase())
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [accountTypeFilter, setAccountTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [membersList, setMembersList] = useState([])
  const [creating, setCreating] = useState(false)
  const [createForm, setCreateForm] = useState({
    memberId: '',
    accountType: 'ordinary',
    fixedDepositAmount: '',
    fixedDepositDurationMonths: '12',
  })

  useEffect(() => {
    fetchAccounts()
  }, [])

  const openCreateModal = async () => {
    setShowCreateModal(true)
    if (membersList.length === 0) {
      try {
        const token = localStorage.getItem('accessToken')
        const res = await axios.get(`${API_URL}/members?status=active&limit=100`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        setMembersList(res.data?.data || [])
      } catch {
        toast.error('Unable to load active members')
      }
    }
  }

  const handleCreateAccount = async (e) => {
    e.preventDefault()
    if (!createForm.memberId) {
      toast.error('Please select a member')
      return
    }
    const selectedMember = membersList.find((m) => m.id === createForm.memberId)
    const branchId = selectedMember?.branchId || selectedMember?.branch?.id || user?.branchId
    if (!branchId) {
      toast.error('Selected member has no branch assigned')
      return
    }
    setCreating(true)
    try {
      const token = localStorage.getItem('accessToken')
      const payload = {
        memberId: createForm.memberId,
        branchId,
        accountType: createForm.accountType,
      }
      if (createForm.accountType === 'fixed_deposit') {
        payload.fixedDepositAmount = parseFloat(createForm.fixedDepositAmount)
        payload.fixedDepositDurationMonths = parseInt(createForm.fixedDepositDurationMonths, 10)
      }
      await axios.post(`${API_URL}/savings/accounts`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      })
      toast.success('Savings account opened successfully')
      setShowCreateModal(false)
      setCreateForm({ memberId: '', accountType: 'ordinary', fixedDepositAmount: '', fixedDepositDurationMonths: '12' })
      fetchAccounts()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to open savings account')
    } finally {
      setCreating(false)
    }
  }

  const fetchAccounts = async () => {
    try {
      const token = localStorage.getItem('accessToken')
      const response = await axios.get(`${API_URL}/savings/accounts`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setAccounts(response.data.data || [])
    } catch (error) {
      console.error('Failed to fetch accounts:', error)
      toast.error('Failed to load savings accounts')
    } finally {
      setLoading(false)
    }
  }

  // Filter accounts
  const filteredAccounts = accounts.filter(account => {
    const memberName = account.member 
      ? `${account.member.firstName} ${account.member.lastName}`.toLowerCase()
      : ''
    const accountNumber = (account.accountNumber || '').toLowerCase()
    const search = searchTerm.toLowerCase()

    const matchesSearch = !searchTerm || 
      memberName.includes(search) ||
      accountNumber.includes(search)

    const matchesType = !accountTypeFilter || account.accountType === accountTypeFilter
    const matchesStatus = !statusFilter || account.status === statusFilter

    return matchesSearch && matchesType && matchesStatus
  })

  const getAccountTypeLabel = (type) => {
    const labels = {
      ordinary: 'Ordinary Savings',
      share_capital: 'Share Capital',
      fixed_deposit: 'Fixed Deposit'
    }
    return labels[type] || type
  }

  const columns = [
    {
      key: 'accountNumber',
      label: 'Account Number',
      render: (r) => (
        <div>
          <p className="font-medium text-ink-800 dark:text-ink-50">{r.accountNumber}</p>
          <p className="text-xs text-ink-400">{r.member ? `${r.member.firstName} ${r.member.lastName}` : 'N/A'}</p>
        </div>
      )
    },
    {
      key: 'accountType',
      label: 'Type',
      render: (r) => (
        <span className={`px-2 py-1 rounded text-xs font-semibold ${
          r.accountType === 'ordinary' ? 'bg-[#FAF7F1] text-[#493326] border border-[#D7BE9D] dark:bg-[#493326]/30 dark:text-[#D7BE9D]' :
          r.accountType === 'share_capital' ? 'bg-[#F1ECE4] text-[#79563F] dark:bg-[#79563F]/30 dark:text-[#D7BE9D]' :
          'bg-success-light text-success dark:bg-green-900 dark:text-green-200'
        }`}>
          {getAccountTypeLabel(r.accountType)}
        </span>
      )
    },
    {
      key: 'balance',
      label: 'Balance',
      render: (r) => (
        <span className="font-semibold text-ink-800 dark:text-ink-50">
          {formatKES(r.balance)}
        </span>
      )
    },
    {
      key: 'interestRate',
      label: 'Interest Rate',
      render: (r) => `${r.interestRate}%`
    },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Badge>{r.status}</Badge>
    },
    {
      key: 'lastTransactionAt',
      label: 'Last Transaction',
      render: (r) => r.lastTransactionAt ? formatDate(r.lastTransactionAt) : 'N/A'
    },
    {
      key: 'actions',
      label: '',
      sortable: false,
      render: (r) => (
        <button
          onClick={() => navigate(`/savings/accounts/${r.id}`)}
          className="flex items-center gap-1 text-[#493326] dark:text-[#D7BE9D] text-xs font-semibold hover:underline"
        >
          <Eye size={14} />
          View
        </button>
      )
    }
  ]

  if (loading) {
    return (
      <div>
        <PageHeader title="Savings Accounts" subtitle="Loading accounts..." />
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#493326]"></div>
        </div>
      </div>
    )
  }

  const totalBalance = filteredAccounts.reduce((sum, acc) => sum + parseFloat(acc.balance || 0), 0)

  return (
    <div>
      <PageHeader
        title="Savings Accounts"
        subtitle={`${filteredAccounts.length} accounts • Total Balance: ${formatKES(totalBalance)}`}
        actions={
          canOpenAccount && (
            <Button icon={Plus} onClick={openCreateModal}>
              Open Account
            </Button>
          )
        }
      />

      {/* Search and Filters */}
      <div className="mb-4 bg-white dark:bg-ink-800 rounded-lg p-4 shadow-card border border-ink-50 dark:border-ink-700">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-[#746C64]" size={18} />
            <input
              type="text"
              placeholder="Search by account number or member name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg focus:ring-2 focus:ring-[#79563F] dark:bg-ink-700 dark:text-white"
            />
          </div>

          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-4 py-2 border rounded-lg transition-colors ${
              showFilters 
                ? 'bg-[#FAF7F1] border-[#493326] text-[#493326] dark:bg-[#493326]/30 dark:border-[#79563F] dark:text-[#D7BE9D]' 
                : 'border-[#E8E1D8] dark:border-ink-600 hover:bg-[#FAF7F1] dark:hover:bg-ink-700'
            }`}
          >
            <Filter size={18} />
            <span className="font-medium">Filters</span>
            {(accountTypeFilter || statusFilter) && (
              <span className="bg-[#493326] text-white text-xs px-2 py-0.5 rounded-full">
                {[accountTypeFilter, statusFilter].filter(Boolean).length}
              </span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="mt-4 pt-4 border-t border-[#E8E1D8] dark:border-ink-700">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#292521] dark:text-ink-300 mb-2">
                  Account Type
                </label>
                <select
                  value={accountTypeFilter}
                  onChange={(e) => setAccountTypeFilter(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg focus:ring-2 focus:ring-[#79563F] dark:bg-ink-700 dark:text-white"
                >
                  <option value="">All Types</option>
                  <option value="ordinary">Ordinary Savings</option>
                  <option value="share_capital">Share Capital</option>
                  <option value="fixed_deposit">Fixed Deposit</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#292521] dark:text-ink-300 mb-2">
                  Status
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg focus:ring-2 focus:ring-[#79563F] dark:bg-ink-700 dark:text-white"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="dormant">Dormant</option>
                  <option value="closed">Closed</option>
                  <option value="frozen">Frozen</option>
                </select>
              </div>

              <div className="flex items-end">
                <button
                  onClick={() => {
                    setSearchTerm('')
                    setAccountTypeFilter('')
                    setStatusFilter('')
                  }}
                  className="text-sm text-[#493326] hover:text-[#79563F] dark:text-[#D7BE9D] font-medium"
                >
                  Clear all filters
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Accounts Table */}
      {filteredAccounts.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-ink-800 rounded-lg">
          <p className="text-[#746C64] dark:text-ink-400">
            {searchTerm || accountTypeFilter || statusFilter ? 'No accounts match your filters' : 'No savings accounts yet'}
          </p>
        </div>
      ) : (
        <DataTable columns={columns} data={filteredAccounts} title="savings-accounts" exportable />
      )}

      {showCreateModal && (
        <div className="fixed inset-0 bg-[#292521]/50 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="bg-white dark:bg-ink-800 rounded-2xl max-w-md w-full p-6 shadow-xl border border-[#E8E1D8] dark:border-ink-700">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#292521] dark:text-ivory">Open Savings Account</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-[#FAF7F1] dark:hover:bg-ink-700">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="space-y-4 text-sm">
              <div>
                <label className="block font-medium text-[#292521] dark:text-ink-200 mb-1">Active Member *</label>
                <select
                  required
                  value={createForm.memberId}
                  onChange={(e) => setCreateForm((p) => ({ ...p, memberId: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg dark:bg-ink-700 dark:text-white"
                >
                  <option value="">Select member</option>
                  {membersList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.memberNumber} — {m.firstName} {m.lastName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#292521] dark:text-ink-200 mb-1">Account Type *</label>
                <select
                  value={createForm.accountType}
                  onChange={(e) => setCreateForm((p) => ({ ...p, accountType: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg dark:bg-ink-700 dark:text-white"
                >
                  <option value="ordinary">Ordinary Savings</option>
                  <option value="fixed_deposit">Fixed Deposit</option>
                  <option value="share_capital">Share Capital</option>
                </select>
              </div>
              {createForm.accountType === 'fixed_deposit' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-[#292521] dark:text-ink-200 mb-1">Deposit Amount (KES) *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={createForm.fixedDepositAmount}
                      onChange={(e) => setCreateForm((p) => ({ ...p, fixedDepositAmount: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg dark:bg-ink-700 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#292521] dark:text-ink-200 mb-1">Duration (Months) *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      max="120"
                      value={createForm.fixedDepositDurationMonths}
                      onChange={(e) => setCreateForm((p) => ({ ...p, fixedDepositDurationMonths: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-lg dark:bg-ink-700 dark:text-white"
                    />
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>Cancel</Button>
                <Button type="submit" loading={creating}>Open Account</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default SavingsAccounts
