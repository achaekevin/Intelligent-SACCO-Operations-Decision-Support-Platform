import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { ROLES, isStaffRole } from '../constants/roles'

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { isAuthenticated, user } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  const roleLower = (user?.role || '').toLowerCase()

  // Members are restricted strictly to /portal/*
  if (roleLower === ROLES.MEMBER && !location.pathname.startsWith('/portal')) {
    return <Navigate to="/portal" replace />
  }

  // Staff roles must not enter the member self-service portal
  if (isStaffRole(roleLower) && location.pathname.startsWith('/portal')) {
    return <Navigate to="/dashboard" replace />
  }

  // Enforce explicit per-route allowedRoles
  if (
    allowedRoles &&
    !allowedRoles.includes(user?.role) &&
    !allowedRoles.map((r) => String(r).toLowerCase()).includes(roleLower)
  ) {
    return <Navigate to="/unauthorized" replace />
  }

  return children
}

export default ProtectedRoute
