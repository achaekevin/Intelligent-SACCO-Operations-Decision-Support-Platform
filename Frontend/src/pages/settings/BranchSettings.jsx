import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { Landmark, ArrowUpRight } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Badge from '../../components/common/Badge'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1'
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })

const BranchSettings = () => {
  const navigate = useNavigate()
  const [branches, setBranches] = useState([])

  useEffect(() => {
    axios.get(`${API_URL}/branches?limit=50`, authHeader())
      .then((res) => setBranches(res.data?.data || []))
      .catch(() => setBranches([]))
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branch Configuration Overview"
        subtitle="Manage branch locations, managers, and operational status"
      />
      <Card title="Configured SACCO Branches">
        <div className="space-y-3">
          {branches.map((b) => (
            <div key={b.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border bg-[#FAF7F1] gap-3">
              <div className="flex items-start gap-3">
                <Landmark className="w-5 h-5 text-[#493326] mt-0.5" />
                <div>
                  <p className="font-bold text-sm">{b.name} <span className="font-mono text-xs text-[#746C64]">({b.code})</span></p>
                  <p className="text-xs text-[#746C64]">{b.location || b.address} · Manager: {b.managerName || 'Assigned Manager'}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge>{b.status}</Badge>
                <button
                  onClick={() => navigate(`/branches/${b.id}/edit`)}
                  className="text-xs font-bold text-[#493326] hover:underline flex items-center gap-1"
                >
                  Edit Branch <ArrowUpRight size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

export default BranchSettings
