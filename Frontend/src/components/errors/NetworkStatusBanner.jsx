import { useState, useEffect } from 'react'
import { WifiOff } from 'lucide-react'

const NetworkStatusBanner = () => {
  const [isOffline, setIsOffline] = useState(
    typeof window !== 'undefined' && window.navigator ? !window.navigator.onLine : false
  )

  useEffect(() => {
    const goOffline = () => setIsOffline(true)
    const goOnline = () => setIsOffline(false)
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    return () => {
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    }
  }, [])

  if (!isOffline) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-[#D7BE9D] bg-[#493326] text-[#FAF7F1] px-4 py-3 shadow-lg flex items-start gap-3 text-xs"
    >
      <WifiOff size={16} className="shrink-0 mt-0.5 text-[#D7BE9D]" />
      <div>
        <p className="font-bold text-white">No Network Connection</p>
        <p className="text-[#FAF7F1]/90 mt-0.5">
          Check your internet connection. Pending financial submissions should be verified before retrying.
        </p>
      </div>
    </div>
  )
}

export default NetworkStatusBanner
