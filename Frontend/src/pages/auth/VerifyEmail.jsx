import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle, XCircle, Loader2 } from 'lucide-react'
import axios from 'axios'
import Button from '../../components/common/Button'

const VerifyEmail = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState('verifying') // verifying, success, error
  const [message, setMessage] = useState('')

  useEffect(() => {
    const verifyEmail = async () => {
      const token = searchParams.get('token')
      
      if (!token) {
        setStatus('error')
        setMessage('Invalid verification link. No token provided.')
        return
      }

      try {
        const apiRoot = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1').replace(/\/api\/v1\/?$/, '')
        const response = await axios.post(
          `${apiRoot}/api/v1/auth/verify-email`,
          { token }
        )
        setStatus('success')
        setMessage(response.data.message || 'Email verified successfully!')
      } catch (error) {
        setStatus('error')
        setMessage(error.response?.data?.message || 'Email verification failed. Token may be expired or invalid.')
      }
    }

    verifyEmail()
  }, [searchParams])

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#F8F6F2] flex items-center justify-center p-4">
      <div className="pointer-events-none absolute top-0 left-0 right-0 h-2 bg-brand-gradient" />

      <div className="relative z-10 w-full max-w-md">
        <div className="bg-white rounded-3xl p-8 md:p-10 border border-[#E8E1D8] shadow-card text-center">
          {/* Status Icon */}
          <div className="flex items-center justify-center mb-6">
            {status === 'verifying' && (
              <div className="w-20 h-20 bg-[#EEF2F5] rounded-full flex items-center justify-center">
                <Loader2 className="w-10 h-10 text-[#52677A] animate-spin" />
              </div>
            )}
            {status === 'success' && (
              <div className="w-20 h-20 bg-[#EAF5EF] rounded-full flex items-center justify-center">
                <CheckCircle className="w-10 h-10 text-[#287A52]" />
              </div>
            )}
            {status === 'error' && (
              <div className="w-20 h-20 bg-[#FDECEC] rounded-full flex items-center justify-center">
                <XCircle className="w-10 h-10 text-[#B42318]" />
              </div>
            )}
          </div>

          {/* Title */}
          <h1 className="text-2xl md:text-3xl font-bold text-[#292521] mb-4">
            {status === 'verifying' && 'Verifying Your Email'}
            {status === 'success' && 'Email Verified!'}
            {status === 'error' && 'Verification Failed'}
          </h1>

          {/* Message */}
          <p className="text-[#746C64] mb-6">
            {status === 'verifying' && 'Please wait while we verify your email address...'}
            {status === 'success' && message}
            {status === 'error' && message}
          </p>

          {/* Actions */}
          {status === 'success' && (
            <Button
              onClick={() => navigate('/login')}
              className="w-full py-3 rounded-xl"
            >
              Go to Login
            </Button>
          )}

          {status === 'error' && (
            <div className="space-y-3">
              <Button
                onClick={() => navigate('/login')}
                className="w-full py-3 rounded-xl"
              >
                Go to Login
              </Button>
              <button
                onClick={() => window.location.reload()}
                className="w-full text-[#79563F] hover:text-[#493326] text-sm font-medium transition"
              >
                Try Again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default VerifyEmail
