import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import Button from '../components/common/Button'

const NotFound = () => (
  <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8F6F2] dark:bg-ink-900 text-center px-6">
    <Compass size={40} className="text-[#79563F] mb-4" />
    <h1 className="text-4xl font-display font-bold text-[#292521] dark:text-ivory">404</h1>
    <p className="text-[#746C64] mt-2 mb-6">The page you're looking for doesn't exist.</p>
    <Link to="/dashboard"><Button>Back to Dashboard</Button></Link>
  </div>
)

export default NotFound
