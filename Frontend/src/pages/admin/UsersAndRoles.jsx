import { useState, useEffect } from 'react'
import { useSelector } from 'react-redux'
import { toast } from 'react-toastify'
import { Users, Shield, Plus, UserCheck, UserX, Save, Trash2, AlertTriangle, CheckCircle2, X, Monitor } from 'lucide-react'
import api from '../../services/api'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import Modal from '../../components/modals/Modal'
import { ROLE_LABELS } from '../../constants/roles'
import { formatErrorMessage } from '../../utils/apiError'
import { formatDateTime } from '../../utils/format'

const INITIAL_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  role: 'loan_officer',
  branchId: '',
  password: '',
}

const UsersAndRoles = () => {
  const currentUser = useSelector((s) => s.auth.user)
  const [tab, setTab] = useState('staff')
  const [users, setUsers] = useState([])
  const [branches, setBranches] = useState([])
  const [rolesData, setRolesData] = useState({ roles: [], permissions: [] })
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [selectedPerms, setSelectedPerms] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [createdBanner, setCreatedBanner] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [sessionsTarget, setSessionsTarget] = useState(null)
  const [targetSessions, setTargetSessions] = useState([])
  const [sessionsBusy, setSessionsBusy] = useState(false)
  const [form, setForm] = useState(INITIAL_FORM)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [uRes, bRes, rpRes] = await Promise.all([
        api.get('/api/v1/users?limit=100'),
        api.get('/api/v1/branches?limit=100').catch(() => ({ data: { data: [] } })),
        api.get('/api/v1/admin/roles-permissions').catch(() => ({ data: { data: { roles: [], permissions: [] } } })),
      ])
      setUsers(uRes.data?.data || [])
      setBranches(bRes.data?.data || [])
      const rp = rpRes.data?.data || { roles: [], permissions: [] }
      setRolesData(rp)
      if (rp.roles?.length > 0 && !selectedRoleId) {
        setSelectedRoleId(rp.roles[0].id)
        setSelectedPerms(new Set(rp.roles[0].permissionIds || []))
      }
    } catch {
      toast.error('Failed to load staff & roles directory')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSelectRole = (roleId) => {
    setSelectedRoleId(roleId)
    const r = rolesData.roles.find((x) => x.id === roleId)
    setSelectedPerms(new Set(r?.permissionIds || []))
  }

  const togglePerm = (permId) => {
    const next = new Set(selectedPerms)
    if (next.has(permId)) next.delete(permId)
    else next.add(permId)
    setSelectedPerms(next)
  }

  const savePermissions = async () => {
    try {
      await api.put(`/api/v1/admin/roles/${selectedRoleId}/permissions`, {
        permissionIds: Array.from(selectedPerms),
      })
      toast.success('Role permissions saved')
      loadAll()
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to save permissions'))
    }
  }

  const handleCreateUser = async (e) => {
    e.preventDefault()
    if (submitting) return

    const firstName = form.firstName.trim()
    const lastName = form.lastName.trim()
    const email = form.email.trim().toLowerCase()
    const phone = form.phone.trim()
    const password = form.password.trim()

    if (firstName.length < 2 || lastName.length < 2) {
      const msg = 'First name and last name must each be at least 2 characters.'
      setFormError(msg)
      toast.error(msg)
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      const msg = 'Please enter a valid staff email address.'
      setFormError(msg)
      toast.error(msg)
      return
    }
    if (!/^\+?[\d\s-]{9,15}$/.test(phone)) {
      const msg = 'Enter a valid phone number (9 to 15 digits, e.g. +254712345678).'
      setFormError(msg)
      toast.error(msg)
      return
    }
    if (password && password.length < 8) {
      const msg = 'Initial password must be at least 8 characters (or leave blank to auto-generate).'
      setFormError(msg)
      toast.error(msg)
      return
    }

    setFormError('')
    setSubmitting(true)
    try {
      const res = await api.post('/api/v1/users', {
        firstName,
        lastName,
        email,
        phone,
        role: form.role,
        branchId: form.branchId || null,
        password: password || undefined,
      })
      const created = res.data?.data || {}
      toast.success(res.data?.message || 'Staff account created')
      setCreatedBanner({
        name: `${firstName} ${lastName}`,
        email: created.email || email,
        roleLabel: ROLE_LABELS[created.role || form.role] || created.role || form.role,
        temporaryPassword: created.temporaryPassword || null,
      })
      setShowForm(false)
      setForm(INITIAL_FORM)
      loadAll()
    } catch (err) {
      const serverErr = err.response?.data?.errors?.[0]?.message || formatErrorMessage(err, 'Could not create user')
      setFormError(serverErr)
      toast.error(serverErr)
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleStatus = async (u) => {
    try {
      const action = u.status === 'active' ? 'suspend' : 'activate'
      await api.patch(`/api/v1/users/${u.id}/${action}`, {})
      toast.success(`User ${action === 'suspend' ? 'deactivated' : 'activated'}`)
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed')
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await api.delete(`/api/v1/users/${deleteTarget.id}`)
      toast.success(res.data?.message || 'User permanently deleted and access revoked.')
      setDeleteTarget(null)
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete user')
    } finally {
      setDeleting(false)
    }
  }

  const openUserSessions = async (u) => {
    setSessionsTarget(u)
    setSessionsBusy(true)
    try {
      const res = await api.get(`/api/v1/users/${u.id}/sessions`)
      setTargetSessions(res.data?.data || [])
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to load user sessions'))
      setTargetSessions([])
    } finally {
      setSessionsBusy(false)
    }
  }

  const revokeStaffSession = async (sessionId) => {
    if (!sessionsTarget) return
    try {
      await api.delete(`/api/v1/users/${sessionsTarget.id}/sessions/${sessionId}`)
      toast.success('Staff session revoked')
      openUserSessions(sessionsTarget)
    } catch (err) {
      toast.error(formatErrorMessage(err, 'Failed to revoke session'))
    }
  }

  const permsByModule = rolesData.permissions.reduce((acc, p) => {
    const mod = p.module || 'General'
    if (!acc[mod]) acc[mod] = []
    acc[mod].push(p)
    return acc
  }, {})

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Accounts, Roles & Permissions"
        subtitle="Manage SACCO staff accounts, role assignments, and granular RBAC permissions"
        actions={
          <Button
            type="button"
            icon={Plus}
            onClick={() => {
              setFormError('')
              setForm(INITIAL_FORM)
              setShowForm((s) => !s)
            }}
          >
            {showForm ? 'Cancel' : 'New Staff User'}
          </Button>
        }
      />

      {createdBanner && (
        <div className="p-4 rounded-2xl bg-[#ECFDF3] dark:bg-ink-800 border border-[#A6F4C5] dark:border-success flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="text-[#287A52] shrink-0 mt-0.5" size={18} />
            <div className="text-sm text-[#1F1B18] dark:text-ivory">
              <p className="font-semibold">
                Staff account created for {createdBanner.name} ({createdBanner.email}) — {createdBanner.roleLabel}
              </p>
              {createdBanner.temporaryPassword ? (
                <p className="text-xs text-[#4B433C] dark:text-ink-200 mt-1">
                  Temporary password: <code className="px-2 py-0.5 rounded bg-white dark:bg-ink-900 border font-mono font-bold">{createdBanner.temporaryPassword}</code>
                </p>
              ) : (
                <p className="text-xs text-[#4B433C] dark:text-ink-200 mt-1">
                  Configured password saved. This staff member can sign in immediately with their email and password.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCreatedBanner(null)}
            className="text-[#746C64] hover:text-[#292521] p-1"
            aria-label="Dismiss"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('staff')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
            tab === 'staff' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8] text-[#292521]'
          }`}
        >
          <Users size={15} /> Staff Accounts ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('roles')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer ${
            tab === 'roles' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8] text-[#292521]'
          }`}
        >
          <Shield size={15} /> Role Permission Matrix ({rolesData.roles.length})
        </button>
      </div>

      {showForm && (
        <Card className="relative z-10">
          <div className="mb-4">
            <h2 className="text-base font-display font-semibold text-[#292521] dark:text-ivory">
              Create Staff Account
            </h2>
            <p className="text-xs text-[#746C64] dark:text-ink-400">
              All fields marked * are required. Leave password blank to auto-generate a secure temporary password.
            </p>
          </div>

          {formError && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-xs font-medium text-[#B42318]">
              {formError}
            </div>
          )}

          <form onSubmit={handleCreateUser} noValidate autoComplete="off" className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">First Name *</label>
              <input
                name="staffFirstName"
                autoComplete="off"
                value={form.firstName}
                onChange={(e) => { setFormError(''); setForm({ ...form, firstName: e.target.value }) }}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">Last Name *</label>
              <input
                name="staffLastName"
                autoComplete="off"
                value={form.lastName}
                onChange={(e) => { setFormError(''); setForm({ ...form, lastName: e.target.value }) }}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">Staff Email *</label>
              <input
                type="email"
                name="staffEmail"
                autoComplete="off"
                value={form.email}
                onChange={(e) => { setFormError(''); setForm({ ...form, email: e.target.value }) }}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">Phone *</label>
              <input
                type="tel"
                name="staffPhone"
                autoComplete="off"
                value={form.phone}
                onChange={(e) => { setFormError(''); setForm({ ...form, phone: e.target.value }) }}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">Role *</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              >
                <option value="manager">Manager</option>
                <option value="accountant">Accountant</option>
                <option value="loan_officer">Loan Officer</option>
                <option value="sacco_admin">SACCO Administrator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">Branch</label>
              <select
                value={form.branchId}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              >
                <option value="">Default Branch (HQ)</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-[#1F1B18] dark:text-ivory mb-1">
                Initial Password (optional — min 8 chars if entered)
              </label>
              <input
                type="password"
                name="staffPassword"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => { setFormError(''); setForm({ ...form, password: e.target.value }) }}
                className="w-full md:max-w-md px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 rounded-xl text-sm bg-white dark:bg-ink-900 text-[#1F1B18] dark:text-ivory"
              />
            </div>
            <div className="md:col-span-3 flex items-center justify-end gap-3 pt-3 border-t border-[#E8E1D8] dark:border-ink-700">
              <Button
                type="button"
                variant="outline"
                onClick={() => { setShowForm(false); setFormError(''); setForm(INITIAL_FORM) }}
              >
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Create Staff Account
              </Button>
            </div>
          </form>
        </Card>
      )}

      {tab === 'staff' ? (
        <Card>
          <div className="mb-4">
            <h2 className="text-base font-display font-semibold text-[#292521] dark:text-ivory">
              Staff &amp; User Directory
            </h2>
          </div>
          {loading ? (
            <p className="text-sm text-[#746C64] py-4">Loading staff accounts...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-[#FAF7F1] dark:bg-ink-900 text-xs uppercase text-[#746C64]">
                    <th className="p-3">Name</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Branch</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E1D8] dark:divide-ink-700">
                  {users.map((u) => {
                    const isSelf = currentUser?.id && String(u.id) === String(currentUser.id)
                    return (
                      <tr key={u.id} className="hover:bg-[#FAF7F1] dark:hover:bg-ink-700/40">
                        <td className="p-3 font-bold">
                          {u.firstName} {u.lastName}
                          {isSelf && (
                            <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F1ECE4] text-[#493326]">
                              You
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-xs">{u.email}</td>
                        <td className="p-3"><Badge>{ROLE_LABELS[u.role] || u.role}</Badge></td>
                        <td className="p-3 text-xs">{u.branch?.name || 'Headquarters'}</td>
                        <td className="p-3"><Badge>{u.status}</Badge></td>
                        <td className="p-3">
                          {isSelf ? (
                            <span className="text-xs text-[#746C64]">Current session</span>
                          ) : (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(u)}
                                className="text-xs font-bold text-[#493326] dark:text-[#D7BE9D] hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                {u.status === 'active' ? <><UserX size={14} /> Deactivate</> : <><UserCheck size={14} /> Activate</>}
                              </button>
                              <button
                                type="button"
                                onClick={() => openUserSessions(u)}
                                className="text-xs font-bold text-[#79563F] hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <Monitor size={14} /> Sessions
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                className="text-xs font-bold text-[#B42318] hover:underline flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <div className="flex flex-col md:flex-row gap-4 mb-5 items-start md:items-center justify-between">
            <select
              value={selectedRoleId}
              onChange={(e) => handleSelectRole(e.target.value)}
              className="px-3 py-2 border rounded-xl text-sm font-semibold"
            >
              {rolesData.roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name} ({r.code})</option>
              ))}
            </select>
            <Button type="button" icon={Save} onClick={savePermissions}>Save Role Permissions</Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Object.entries(permsByModule).map(([mod, perms]) => (
              <div key={mod} className="p-4 rounded-xl border border-[#E8E1D8] bg-[#FAF7F1] space-y-2">
                <h4 className="font-bold text-xs uppercase text-[#493326]">{mod}</h4>
                {perms.map((p) => (
                  <label key={p.id} className="flex items-start gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedPerms.has(p.id)}
                      onChange={() => togglePerm(p.id)}
                      className="mt-0.5"
                    />
                    <span>{p.name} <span className="text-[#746C64]">({p.code})</span></span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Permanently Delete User Account"
        footer={
          <>
            <Button type="button" variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button type="button" variant="danger" icon={Trash2} loading={deleting} onClick={handleConfirmDelete}>
              Delete Permanently
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-[#292521] dark:text-ivory">
          <div className="p-3 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] flex items-start gap-2.5 text-xs">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Permanent Access Revocation</p>
              <p className="mt-1">
                Deleting this user removes their credentials, terminates all active refresh/JWT sessions, and permanently denies future login access.
              </p>
            </div>
          </div>
          {deleteTarget && (
            <p className="text-xs text-[#746C64] dark:text-ink-300">
              Account: <strong className="text-[#292521] dark:text-ivory">{deleteTarget.firstName} {deleteTarget.lastName}</strong> ({deleteTarget.email})
            </p>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(sessionsTarget)}
        onClose={() => setSessionsTarget(null)}
        title={`Active Sessions — ${sessionsTarget?.firstName || ''} ${sessionsTarget?.lastName || ''}`}
      >
        <div className="space-y-3 text-xs">
          {sessionsBusy ? (
            <p className="text-[#746C64]">Loading active sessions...</p>
          ) : targetSessions.length === 0 ? (
            <p className="text-[#746C64]">No active sessions for this user.</p>
          ) : (
            targetSessions.map((s) => (
              <div key={s.id} className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] flex items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-[#292521]">IP: {s.ipAddress || 'Unknown'}</p>
                  <p className="text-[#5A524B] truncate max-w-xs">{s.userAgent || 'Unknown client'}</p>
                  <p className="text-[#746C64]">Started {formatDateTime(s.createdAt)}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => revokeStaffSession(s.id)}>Revoke</Button>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  )
}

export default UsersAndRoles
