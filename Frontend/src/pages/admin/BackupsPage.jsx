import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Database, Download, RefreshCw } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatDateTime } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const BackupsPage = () => {
  const [backups, setBackups] = useState([])
  const [notes, setNotes] = useState('')
  const [creating, setCreating] = useState(false)

  const loadBackups = async () => {
    try {
      const res = await axios.get(`${API_URL}/admin/backups`, authHeader())
      setBackups(res.data?.data || [])
    } catch {
      setBackups([])
    }
  }

  useEffect(() => {
    loadBackups()
  }, [])

  const triggerBackup = async () => {
    setCreating(true)
    try {
      await axios.post(`${API_URL}/admin/backups`, { scope: 'FULL_ORGANIZATION', notes }, authHeader())
      toast.success('Organization backup snapshot created and verified')
      setNotes('')
      loadBackups()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Backup creation failed')
    } finally {
      setCreating(false)
    }
  }

  const downloadBackup = async (bkp) => {
    try {
      const res = await axios.get(`${API_URL}/admin/backups/${bkp.id}/download`, {
        ...authHeader(),
        responseType: 'blob',
      })
      const url = window.URL.createObjectURL(new window.Blob([res.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = bkp.file_name || `${bkp.backup_ref}.json`
      a.click()
      window.URL.revokeObjectURL(url)
    } catch {
      toast.error('Failed to download snapshot')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup & Recovery Management"
        subtitle="Create verifiable system data snapshots and download organization backups"
      />

      <Card title="Create Verified Snapshot">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            placeholder="Snapshot description (e.g. Pre-EOM reconciliation backup)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="flex-1 px-3 py-2 border rounded-xl text-sm"
          />
          <Button icon={Database} loading={creating} onClick={triggerBackup}>
            Run Backup Snapshot
          </Button>
          <Button icon={RefreshCw} variant="outline" onClick={loadBackups}>
            Refresh
          </Button>
        </div>
      </Card>

      <Card title="Snapshot History">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-[#FAF7F1] text-xs uppercase text-[#746C64]">
                <th className="p-3">Backup Ref</th>
                <th className="p-3">Scope</th>
                <th className="p-3">Summary Counts</th>
                <th className="p-3">Created By</th>
                <th className="p-3">Date</th>
                <th className="p-3">Status</th>
                <th className="p-3">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {backups.length === 0 ? (
                <tr><td colSpan="7" className="p-4 text-center text-[#746C64]">No backup snapshots created yet.</td></tr>
              ) : backups.map((b) => {
                let c = {}
                try { c = typeof b.record_counts === 'string' ? JSON.parse(b.record_counts) : (b.record_counts || {}) } catch { c = {} }
                return (
                  <tr key={b.id} className="hover:bg-[#FAF7F1]">
                    <td className="p-3 font-mono font-bold">{b.backup_ref}</td>
                    <td className="p-3 text-xs">{b.scope}</td>
                    <td className="p-3 text-xs text-[#746C64]">
                      Members: {c.members ?? 0} · Loans: {c.loans ?? 0} · Journals: {c.journalEntries ?? 0}
                    </td>
                    <td className="p-3 text-xs">{b.created_by_email || 'System Admin'}</td>
                    <td className="p-3 text-xs">{formatDateTime(b.created_at)}</td>
                    <td className="p-3"><Badge>{b.status}</Badge></td>
                    <td className="p-3">
                      <button
                        onClick={() => downloadBackup(b)}
                        className="flex items-center gap-1 text-xs font-bold text-[#493326] hover:underline"
                      >
                        <Download size={14} /> JSON
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export default BackupsPage
