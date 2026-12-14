import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Database, Download, RefreshCw, ShieldCheck, FlaskConical, FileCheck2 } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { formatDateTime, formatKES } from '../../utils/format'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const BackupsPage = () => {
  const [backups, setBackups] = useState([])
  const [runbook, setRunbook] = useState(null)
  const [notes, setNotes] = useState('')
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [restoreReport, setRestoreReport] = useState(null)

  const loadBackups = async () => {
    try {
      const [bRes, rRes] = await Promise.all([
        axios.get(`${API_URL}/admin/backups`, authHeader()),
        axios.get(`${API_URL}/admin/backups/runbook`, authHeader()).catch(() => ({ data: { data: null } })),
      ])
      setBackups(bRes.data?.data || [])
      setRunbook(rRes.data?.data || null)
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
      toast.success('Organization backup snapshot created and checksummed')
      setNotes('')
      loadBackups()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Backup creation failed')
    } finally {
      setCreating(false)
    }
  }

  const verifyBackup = async (bkp) => {
    if (busyId) return
    setBusyId(bkp.id)
    try {
      const res = await axios.post(`${API_URL}/admin/backups/${bkp.id}/verify`, {}, authHeader())
      toast.success(`Backup ${res.data?.data?.backupRef || bkp.backup_ref} verified cleanly`)
      loadBackups()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Integrity check failed')
      loadBackups()
    } finally {
      setBusyId(null)
    }
  }

  const testIsolatedRestore = async (bkp) => {
    if (busyId) return
    setBusyId(bkp.id)
    try {
      const res = await axios.post(`${API_URL}/admin/backups/${bkp.id}/verify-restore`, {}, authHeader())
      setRestoreReport(res.data?.data || null)
      toast.success('Isolated dry-run restore verification completed without touching live database')
    } catch (err) {
      toast.error(err.response?.data?.message || 'Isolated restore verification failed')
    } finally {
      setBusyId(null)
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
        subtitle="Encrypted snapshots, SHA-256 checksum verification, retention management, and isolated restore testing"
      />

      {runbook && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <Card title="Scheduled Backup Policy">
            <p className="font-bold text-sm text-[#292521] dark:text-ivory">{runbook.scheduleCron}</p>
            <p className="text-[#746C64] mt-1">Retains last {runbook.retentionCount} archives per SACCO</p>
          </Card>
          <Card title="Storage & Encryption">
            <p className="text-[#292521] dark:text-ink-200">{runbook.storageIsolation}</p>
          </Card>
          <Card title="Verified Archives">
            <p className="text-2xl font-black text-[#287A52] tabular-nums">
              {backups.filter((b) => String(b.status).toUpperCase() === 'VERIFIED').length} / {backups.length}
            </p>
            <p className="text-[#746C64] mt-0.5">Checksum &amp; JSON validated</p>
          </Card>
        </div>
      )}

      <Card title="Create Encrypted Snapshot">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            aria-label="Snapshot description"
            placeholder="Snapshot description (e.g. Pre-EOM reconciliation backup)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="flex-1 px-3 py-2 border border-[#E8E1D8] rounded-xl text-sm"
          />
          <Button icon={Database} loading={creating} onClick={triggerBackup}>
            Run Backup Snapshot
          </Button>
          <Button icon={RefreshCw} variant="outline" onClick={loadBackups}>
            Refresh
          </Button>
        </div>
      </Card>

      {restoreReport && (
        <Card title={`Isolated Restore Drill Report — ${restoreReport.backupRef}`}>
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] text-[#067647] flex flex-wrap justify-between gap-2">
              <span className="font-bold">
                Isolated Dry-Run Verified ({restoreReport.liveDatabaseUntouched ? 'Live Database Untouched' : 'Dry-Run'})
              </span>
              <Badge>{restoreReport.restoreReady ? 'READY TO RESTORE' : 'WARNINGS FOUND'}</Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              <div className="p-2.5 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8]">
                <p className="text-[#746C64]">GL Double-Entry</p>
                <p className="font-bold">{restoreReport.integrityChecks?.ledgerDoubleEntryBalanced ? 'Balanced' : 'Unbalanced'}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8]">
                <p className="text-[#746C64]">Snapshot Debits</p>
                <p className="font-bold">{formatKES(restoreReport.integrityChecks?.totalJournalDebits || 0)}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8]">
                <p className="text-[#746C64]">Members / Loans</p>
                <p className="font-bold">{restoreReport.tableSummary?.members ?? 0} / {restoreReport.tableSummary?.loans ?? 0}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#FAF7F1] border border-[#E8E1D8]">
                <p className="text-[#746C64]">Journals / Shares</p>
                <p className="font-bold">{restoreReport.tableSummary?.journalEntries ?? 0} / {restoreReport.tableSummary?.shareAccounts ?? 0}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setRestoreReport(null)}>Close Report</Button>
            </div>
          </div>
        </Card>
      )}

      <Card title="Snapshot History & Integrity Actions">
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
                <th className="p-3">Actions</th>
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
                    <td className="p-3 font-mono font-bold text-xs">{b.backup_ref}</td>
                    <td className="p-3 text-xs">{b.scope}</td>
                    <td className="p-3 text-xs text-[#746C64]">
                      Members: {c.members ?? 0} · Loans: {c.loans ?? 0} · Journals: {c.journalEntries ?? 0} · Shares: {c.shareAccounts ?? 0}
                    </td>
                    <td className="p-3 text-xs">{b.created_by_email || 'Scheduled Cron / System'}</td>
                    <td className="p-3 text-xs">{formatDateTime(b.created_at)}</td>
                    <td className="p-3"><Badge>{b.status}</Badge></td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busyId === b.id}
                          onClick={() => verifyBackup(b)}
                          className="flex items-center gap-1 text-xs font-bold text-[#287A52] hover:underline disabled:opacity-50"
                        >
                          <ShieldCheck size={14} /> Verify
                        </button>
                        <button
                          type="button"
                          disabled={busyId === b.id}
                          onClick={() => testIsolatedRestore(b)}
                          className="flex items-center gap-1 text-xs font-bold text-[#79563F] hover:underline disabled:opacity-50"
                        >
                          <FlaskConical size={14} /> Restore Test
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadBackup(b)}
                          className="flex items-center gap-1 text-xs font-bold text-[#493326] hover:underline"
                        >
                          <Download size={14} /> Archive
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {runbook?.steps?.length > 0 && (
        <Card title="Disaster Recovery & Restoration Runbook">
          <ul className="space-y-2 text-xs text-[#292521] dark:text-ink-200">
            {runbook.steps.map((s) => (
              <li key={s} className="flex items-start gap-2">
                <FileCheck2 size={14} className="text-[#493326] shrink-0 mt-0.5" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

export default BackupsPage
