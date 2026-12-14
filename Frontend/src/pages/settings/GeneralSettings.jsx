import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Save, Sliders, ShieldCheck, Smartphone } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const GeneralSettings = () => {
  const navigate = useNavigate()
  const [settings, setSettings] = useState([])
  const [workflows, setWorkflows] = useState([])
  const [org, setOrg] = useState({ name: '', email: '', phone: '', address: '' })
  const [saving, setSaving] = useState(false)

  const loadAll = async () => {
    try {
      const [sRes, wRes, oRes] = await Promise.all([
        axios.get(`${API_URL}/admin/settings`, authHeader()),
        axios.get(`${API_URL}/admin/workflows`, authHeader()),
        axios.get(`${API_URL}/organizations/me`, authHeader()),
      ])
      setSettings(sRes.data?.data?.settings || [])
      setWorkflows(wRes.data?.data || [])
      if (oRes.data?.data) setOrg(oRes.data.data)
    } catch {
      toast.error('Failed to load settings')
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const updateField = (key, value) => {
    setSettings((prev) => prev.map((s) => (s.setting_key === key ? { ...s, setting_value: value } : s)))
  }

  const saveSettings = async () => {
    setSaving(true)
    try {
      await Promise.all([
        axios.put(`${API_URL}/admin/settings`, { settings }, authHeader()),
        axios.put(`${API_URL}/organizations/me`, { name: org.name, email: org.email, phone: org.phone, address: org.address }, authHeader()),
      ])
      toast.success('System & M-Pesa settings saved')
      loadAll()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save configuration')
    } finally {
      setSaving(false)
    }
  }

  const toggleWorkflow = async (wf) => {
    try {
      await axios.patch(`${API_URL}/admin/workflows/${wf.id}`, { isActive: !wf.is_active }, authHeader())
      toast.success(`Workflow ${wf.name} ${wf.is_active ? 'paused' : 'activated'}`)
      loadAll()
    } catch {
      toast.error('Failed to update workflow')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Configuration & Integration Controls"
        subtitle="Configure SACCO identity, transaction limits, charges, M-Pesa gateway, and approval workflows"
        actions={<Button icon={Save} loading={saving} onClick={saveSettings}>Save All Configuration</Button>}
      />

      <div className="flex flex-wrap gap-2">
        <button onClick={() => navigate('/settings/loans')} className="px-3 py-1.5 rounded-xl bg-white border border-[#E8E1D8] text-xs font-bold hover:bg-[#FAF7F1]">Loan Products</button>
        <button onClick={() => navigate('/settings/interest-rates')} className="px-3 py-1.5 rounded-xl bg-white border border-[#E8E1D8] text-xs font-bold hover:bg-[#FAF7F1]">Interest Rates</button>
        <button onClick={() => navigate('/settings/savings')} className="px-3 py-1.5 rounded-xl bg-white border border-[#E8E1D8] text-xs font-bold hover:bg-[#FAF7F1]">Savings Products</button>
        <button onClick={() => navigate('/settings/branches')} className="px-3 py-1.5 rounded-xl bg-white border border-[#E8E1D8] text-xs font-bold hover:bg-[#FAF7F1]">Branch Settings</button>
        <button onClick={() => navigate('/settings/notifications')} className="px-3 py-1.5 rounded-xl bg-white border border-[#E8E1D8] text-xs font-bold hover:bg-[#FAF7F1]">System Notifications</button>
      </div>

      <Card title="SACCO Organization Profile">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#746C64] mb-1">Organization Name</label>
            <input value={org.name || ''} onChange={(e) => setOrg({ ...org, name: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#746C64] mb-1">Official Email</label>
            <input value={org.email || ''} onChange={(e) => setOrg({ ...org, email: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#746C64] mb-1">Phone</label>
            <input value={org.phone || ''} onChange={(e) => setOrg({ ...org, phone: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#746C64] mb-1">Address</label>
            <input value={org.address || ''} onChange={(e) => setOrg({ ...org, address: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
          </div>
        </div>
      </Card>

      <Card title="Transaction Limits, System Charges & M-Pesa Configuration">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {settings.map((s) => (
            <div key={s.setting_key} className="p-3 rounded-xl bg-[#FAF7F1] border border-[#E8E1D8] space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold uppercase text-[#493326] flex items-center gap-1">
                  {s.setting_key.includes('mpesa') ? <Smartphone size={13} /> : <Sliders size={13} />}
                  {s.setting_key.replace(/_/g, ' ')}
                </label>
                <span className="text-xs font-mono text-[#5A524B] dark:text-ink-300">{s.data_type}</span>
              </div>
              <input
                value={s.setting_value}
                onChange={(e) => updateField(s.setting_key, e.target.value)}
                className="w-full px-3 py-2 border border-[#E8E1D8] dark:border-ink-600 bg-white dark:bg-ink-900 text-[#292521] dark:text-ivory rounded-lg text-sm"
              />
              {s.description && <p className="text-xs text-[#5A524B] dark:text-ink-300">{s.description}</p>}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Approval Workflow Configuration">
        <div className="space-y-2">
          {workflows.map((wf) => (
            <div key={wf.id} className="flex items-center justify-between p-3 rounded-xl border bg-white">
              <div>
                <p className="font-bold text-sm flex items-center gap-2"><ShieldCheck size={15} className="text-[#493326]" /> {wf.name}</p>
                <p className="text-xs text-[#746C64]">{wf.code} · Module: {wf.module}</p>
              </div>
              <button
                onClick={() => toggleWorkflow(wf)}
                className={`px-3 py-1 rounded-lg text-xs font-bold ${wf.is_active ? 'bg-[#EAF5EF] text-[#287A52]' : 'bg-[#F1ECE4] text-[#746C64]'}`}
              >
                {wf.is_active ? 'Active' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export default GeneralSettings
