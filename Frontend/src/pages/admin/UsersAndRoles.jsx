import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Users, Shield, Plus, UserCheck, UserX, Save } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { ROLE_LABELS } from '../../constants/roles'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const UsersAndRoles = () => {
  const [tab, setTab] = useState('staff')
  const [users, setUsers] = useState([])
  const [branches, setBranches] = useState([])
  const [rolesData, setRolesData] = useState({ roles: [], permissions: [] })
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [selectedPerms, setSelectedPerms] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '+254700000000',
    role: 'loan_officer',
    branchId: '',
    password: '',
  })

  const loadAll = async () => {
    setLoading(true)
    try {
      const [uRes, bRes, rpRes] = await Promise.all([
        axios.get(`${API_URL}/users?limit=100`, authHeader()),
        axios.get(`${API_URL}/branches?limit=100`, authHeader()).catch(() => ({ data: { data: [] } })),
        axios.get(`${API_URL}/admin/roles-permissions`, authHeader()).catch(() => ({ data: { data: { roles: [], permissions: [] } } })),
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
      await axios.put(
        `${API_URL}/admin/roles/${selectedRoleId}/permissions`,
        { permissionIds: Array.from(selectedPerms) },
        authHeader()
      )
      toast.success('Role permissions saved')
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save permissions')
    }
  }

  const handleCreateUser = async (e) => {
    e.preventDefault()
    try {
      await axios.post(`${API_URL}/users`, {
        ...form,
        branchId: form.branchId || null,
        password: form.password || undefined,
      }, authHeader())
      toast.success('Staff account created')
      setShowForm(false)
      setForm({ firstName: '', lastName: '', email: '', phone: '+254700000000', role: 'loan_officer', branchId: '', password: '' })
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create user')
    }
  }

  const handleToggleStatus = async (u) => {
    try {
      const action = u.status === 'active' ? 'suspend' : 'activate'
      await axios.patch(`${API_URL}/users/${u.id}/${action}`, {}, authHeader())
      toast.success(`User ${action === 'suspend' ? 'deactivated' : 'activated'}`)
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed')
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
          <Button icon={Plus} onClick={() => setShowForm((s) => !s)}>
            {showForm ? 'Cancel' : 'New Staff User'}
          </Button>
        }
      />

      <div className="flex gap-2">
        <button
          onClick={() => setTab('staff')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${
            tab === 'staff' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8] text-[#292521]'
          }`}
        >
          <Users size={15} /> Staff Accounts ({users.length})
        </button>
        <button
          onClick={() => setTab('roles')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${
            tab === 'roles' ? 'bg-[#493326] text-white' : 'bg-white border border-[#E8E1D8] text-[#292521]'
          }`}
        >
          <Shield size={15} /> Role Permission Matrix ({rolesData.roles.length})
        </button>
      </div>

      {showForm && (
        <Card title="Create Staff Account">
          <form onSubmit={handleCreateUser} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              required placeholder="First Name" value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            />
            <input
              required placeholder="Last Name" value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            />
            <input
              required type="email" placeholder="Staff Email" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            />
            <input
              required placeholder="Phone (+2547...)" value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            />
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            >
              <option value="manager">Manager</option>
              <option value="accountant">Accountant</option>
              <option value="loan_officer">Loan Officer</option>
              <option value="sacco_admin">SACCO Administrator</option>
            </select>
            <select
              value={form.branchId}
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            >
              <option value="">Default Branch (HQ)</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input
              type="password" placeholder="Initial Password (min 8 chars)" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="px-3 py-2 border rounded-xl text-sm"
            />
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit">Create Staff Account</Button>
            </div>
          </form>
        </Card>
      )}

      {tab === 'staff' ? (
        <Card title="Staff Directory">
          {loading ? (
            <p className="text-sm text-[#746C64] py-4">Loading staff accounts...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                    <th className="p-3">Name</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Branch</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-[#FAF7F1]">
                      <td className="p-3 font-bold">{u.firstName} {u.lastName}</td>
                      <td className="p-3 text-xs">{u.email}</td>
                      <td className="p-3"><Badge>{ROLE_LABELS[u.role] || u.role}</Badge></td>
                      <td className="p-3 text-xs">{u.branch?.name || 'Headquarters'}</td>
                      <td className="p-3"><Badge>{u.status}</Badge></td>
                      <td className="p-3">
                        <button
                          onClick={() => handleToggleStatus(u)}
                          className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1"
                        >
                          {u.status === 'active' ? <><UserX size={14} /> Deactivate</> : <><UserCheck size={14} /> Activate</>}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card title="Role & Permission Assignment">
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
            <Button icon={Save} onClick={savePermissions}>Save Role Permissions</Button>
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
    </div>
  )
}

export default UsersAndRoles
