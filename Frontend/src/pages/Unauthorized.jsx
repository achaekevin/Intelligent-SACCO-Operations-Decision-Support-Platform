import { Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import Button from '../components/common/Button'

const Unauthorized = () => (
  <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8F6F2] dark:bg-ink-900 text-center px-6">
    <ShieldAlert size={40} className="text-danger mb-4" />
    <h1 className="text-2xl font-display font-bold text-[#292521] dark:text-ivory">Access Restricted</h1>
    <p className="text-[#746C64] mt-2 mb-6">Your role doesn't have permission to view this page.</p>
    <Link to="/dashboard"><Button>Back to Dashboard</Button></Link>
  </div>
)

export default Unauthorized
