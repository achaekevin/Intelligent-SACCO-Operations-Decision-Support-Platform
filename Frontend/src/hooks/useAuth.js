import { useSelector, useDispatch } from 'react-redux'
import { logoutUser } from '../redux/slices/authSlice'

export const useAuth = () => {
  const dispatch = useDispatch()
  const { user, token, isAuthenticated, loading, error } = useSelector((s) => s.auth)

  const logout = () => dispatch(logoutUser())

  return { user, token, isAuthenticated, loading, error, logout }
}
