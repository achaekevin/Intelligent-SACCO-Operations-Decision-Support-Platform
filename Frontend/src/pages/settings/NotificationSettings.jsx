import { useState, useEffect } from 'react'
import { Send, Users, Mail, MessageSquare, Bell, AlertCircle, DollarSign } from 'lucide-react'
import PageHeader from '../../components/common/PageHeader'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Badge from '../../components/common/Badge'
import { toast } from 'react-toastify'
import api from '../../services/api'

const NotificationSettings = () => {
  const [members, setMembers] = useState([])
  const [selectedMembers, setSelectedMembers] = useState([])
  const [smsBalance, setSmsBalance] = useState(null)
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState({
    type: 'system',
    title: '',
    message: '',
    channels: ['in_app']
  })

  useEffect(() => {
    fetchMembers()
    fetchSmsBalance()
  }, [])

  const fetchMembers = async () => {
    try {
      const response = await api.get('/api/v1/members?status=active')
      setMembers(response.data.data || [])
    } catch (error) {
      console.error('Failed to fetch members:', error)
    }
  }

  const fetchSmsBalance = async () => {
    try {
      const response = await api.get('/api/v1/notifications/sms-balance')
      setSmsBalance(response.data.data)
    } catch (error) {
      console.error('Failed to fetch SMS balance:', error)
    }
  }

  const handleChannelToggle = (channel) => {
    if (formData.channels.includes(channel)) {
      setFormData({
        ...formData,
        channels: formData.channels.filter(c => c !== channel)
      })
    } else {
      setFormData({
        ...formData,
        channels: [...formData.channels, channel]
      })
    }
  }

  const handleMemberToggle = (memberId) => {
    if (selectedMembers.includes(memberId)) {
      setSelectedMembers(selectedMembers.filter(id => id !== memberId))
    } else {
      setSelectedMembers([...selectedMembers, memberId])
    }
  }

  const handleSelectAll = () => {
    if (selectedMembers.length === members.length) {
      setSelectedMembers([])
    } else {
      setSelectedMembers(members.map(m => m.id))
    }
  }

  const handleSendNotification = async () => {
    if (!formData.title || !formData.message) {
      toast.error('Please fill in title and message')
      return
    }

    if (formData.channels.length === 0) {
      toast.error('Please select at least one channel')
      return
    }

    if (selectedMembers.length === 0) {
      toast.error('Please select at least one member')
      return
    }

    try {
      setLoading(true)
      await api.post('/api/v1/notifications', {
        memberIds: selectedMembers,
        type: formData.type,
        title: formData.title,
        message: formData.message,
        channels: formData.channels
      })

      toast.success(`Notification sent to ${selectedMembers.length} members`)
      
      // Reset form
      setFormData({
        type: 'system',
        title: '',
        message: '',
        channels: ['in_app']
      })
      setSelectedMembers([])
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to send notification')
    } finally {
      setLoading(false)
    }
  }

  const handleSendSystemNotification = async () => {
    if (!formData.title || !formData.message) {
      toast.error('Please fill in title and message')
      return
    }

    if (!confirm('Send this notification to ALL active members?')) {
      return
    }

    try {
      setLoading(true)
      await api.post('/api/v1/notifications/system', {
        title: formData.title,
        message: formData.message
      })

      toast.success('System notification sent to all members')
      
      // Reset form
      setFormData({
        type: 'system',
        title: '',
        message: '',
        channels: ['in_app']
      })
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to send system notification')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <PageHeader 
        title="Notification Settings" 
        subtitle="Send custom notifications to members via in-app, email, and SMS channels"
      />

      {/* SMS Balance Card */}
      {smsBalance && (
        <Card className="mb-6 bg-[#FAF7F1] border-[#D7BE9D]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-[#493326] rounded-lg flex items-center justify-center">
                <MessageSquare className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[#292521]">SMS Balance</h3>
                <p className="text-sm text-[#746C64]">Current SMS credit balance</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold text-[#493326]">
                {smsBalance.balance || 0}
              </p>
              <p className="text-sm text-[#746C64]">{smsBalance.currency}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Notification Form */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <h3 className="text-lg font-semibold text-[#292521] mb-4">
              Create Notification
            </h3>

            <div className="space-y-4">
              {/* Type */}
              <div>
                <label className="block text-sm font-medium text-[#292521] mb-2">
                  Notification Type
                </label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className="w-full px-4 py-2 border border-[#E8E1D8] rounded-lg focus:ring-2 focus:ring-[#79563F] focus:border-transparent"
                >
                  <option value="system">System Announcement</option>
                  <option value="transaction">Transaction Alert</option>
                  <option value="loan">Loan Update</option>
                  <option value="member">Member Information</option>
                </select>
              </div>

              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-[#292521] mb-2">
                  Title <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Enter notification title"
                  className="w-full px-4 py-2 border border-[#E8E1D8] rounded-lg focus:ring-2 focus:ring-[#79563F] focus:border-transparent"
                  maxLength={255}
                />
                <p className="text-xs text-[#746C64] mt-1">
                  {formData.title.length}/255 characters
                </p>
              </div>

              {/* Message */}
              <div>
                <label className="block text-sm font-medium text-[#292521] mb-2">
                  Message <span className="text-danger">*</span>
                </label>
                <textarea
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Enter notification message"
                  rows={5}
                  className="w-full px-4 py-2 border border-[#E8E1D8] rounded-lg focus:ring-2 focus:ring-[#79563F] focus:border-transparent"
                  maxLength={500}
                />
                <p className="text-xs text-[#746C64] mt-1">
                  {formData.message.length}/500 characters
                  {formData.channels.includes('sms') && formData.message.length > 160 && (
                    <span className="text-warning ml-2">
                      (SMS will be truncated to 160 characters)
                    </span>
                  )}
                </p>
              </div>

              {/* Channels */}
              <div>
                <label className="block text-sm font-medium text-[#292521] mb-3">
                  Delivery Channels <span className="text-danger">*</span>
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-3 p-3 border border-[#E8E1D8] rounded-lg cursor-pointer hover:bg-[#FAF7F1]">
                    <input
                      type="checkbox"
                      checked={formData.channels.includes('in_app')}
                      onChange={() => handleChannelToggle('in_app')}
                      className="w-5 h-5 text-[#493326] rounded focus:ring-2 focus:ring-[#79563F]"
                    />
                    <Bell className="w-5 h-5 text-[#493326]" />
                    <div className="flex-1">
                      <span className="font-medium text-[#292521]">In-App Notification</span>
                      <p className="text-xs text-[#746C64]">Show notification within the application</p>
                    </div>
                    <Badge variant="info">Free</Badge>
                  </label>

                  <label className="flex items-center gap-3 p-3 border border-[#E8E1D8] rounded-lg cursor-pointer hover:bg-[#FAF7F1]">
                    <input
                      type="checkbox"
                      checked={formData.channels.includes('email')}
                      onChange={() => handleChannelToggle('email')}
                      className="w-5 h-5 text-success rounded focus:ring-2 focus:ring-[#287A52]"
                    />
                    <Mail className="w-5 h-5 text-success" />
                    <div className="flex-1">
                      <span className="font-medium text-[#292521]">Email Notification</span>
                      <p className="text-xs text-[#746C64]">Send to member&apos;s email address</p>
                    </div>
                    <Badge variant="success">Free</Badge>
                  </label>

                  <label className="flex items-center gap-3 p-3 border border-[#E8E1D8] rounded-lg cursor-pointer hover:bg-[#FAF7F1]">
                    <input
                      type="checkbox"
                      checked={formData.channels.includes('sms')}
                      onChange={() => handleChannelToggle('sms')}
                      className="w-5 h-5 text-[#79563F] rounded focus:ring-2 focus:ring-[#79563F]"
                    />
                    <MessageSquare className="w-5 h-5 text-[#79563F]" />
                    <div className="flex-1">
                      <span className="font-medium text-[#292521]">SMS Notification</span>
                      <p className="text-xs text-[#746C64]">Send text message to member&apos;s phone</p>
                    </div>
                    <Badge variant="warning">Paid</Badge>
                  </label>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-4">
                <Button
                  onClick={handleSendNotification}
                  disabled={loading || selectedMembers.length === 0}
                  className="flex-1"
                >
                  <Send className="w-4 h-4 mr-2" />
                  {loading ? 'Sending...' : `Send to ${selectedMembers.length} Selected`}
                </Button>
                
                <Button
                  variant="outline"
                  onClick={handleSendSystemNotification}
                  disabled={loading}
                >
                  <AlertCircle className="w-4 h-4 mr-2" />
                  Send to All
                </Button>
              </div>
            </div>
          </Card>
        </div>

        {/* Member Selection */}
        <div>
          <Card>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-[#292521]">
                Select Members
              </h3>
              <Badge variant="info">{selectedMembers.length} selected</Badge>
            </div>

            <button
              onClick={handleSelectAll}
              className="w-full py-2 px-4 mb-3 text-sm font-medium text-[#493326] hover:text-[#79563F] hover:bg-[#FAF7F1] rounded-lg transition-colors border border-[#D7BE9D]"
            >
              {selectedMembers.length === members.length ? 'Deselect All' : 'Select All'}
            </button>

            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {members.map((member) => (
                <label
                  key={member.id}
                  className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:bg-[#FAF7F1] transition-colors ${
                    selectedMembers.includes(member.id) ? 'bg-[#FAF7F1] border-[#493326]' : 'border-[#E8E1D8]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedMembers.includes(member.id)}
                    onChange={() => handleMemberToggle(member.id)}
                    className="w-4 h-4 text-[#493326] rounded focus:ring-2 focus:ring-[#79563F]"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-[#292521] text-sm">
                      {member.firstName} {member.lastName}
                    </p>
                    <p className="text-xs text-[#746C64] truncate">
                      {member.memberNumber}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Info Card */}
      <Card className="mt-6 bg-[#FAF7F1] border-[#D7BE9D]">
        <div className="flex gap-3">
          <AlertCircle className="w-5 h-5 text-[#493326] flex-shrink-0 mt-0.5" />
          <div>
            <h4 className="font-medium text-[#292521] mb-1">Notification Tips</h4>
            <ul className="text-sm text-[#746C64] space-y-1">
              <li>• Use &quot;Send to All&quot; for critical system announcements</li>
              <li>• Select specific members for targeted notifications</li>
              <li>• SMS messages are limited to 160 characters</li>
              <li>• In-app and email notifications are free</li>
              <li>• SMS notifications consume SMS credits</li>
            </ul>
          </div>
        </div>
      </Card>
    </div>
  )
}

export default NotificationSettings
