import { useParams, useLocation, useSearchParams } from 'react-router-dom'
import ErrorPage from '../../components/errors/ErrorPage'

const StatusErrorPage = ({ forcedStatus = null }) => {
  const { status } = useParams()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const state = location.state || {}

  const resolvedStatus = forcedStatus || status || searchParams.get('status') || '500'

  return (
    <ErrorPage
      status={resolvedStatus}
      message={state.message || null}
      referenceId={state.referenceId || searchParams.get('ref') || null}
      timestamp={state.timestamp || null}
      retryAfterSeconds={state.retryAfterSeconds || null}
      validationErrors={state.validationErrors || []}
      isFinancialUnknown={Boolean(state.isFinancialUnknown)}
    />
  )
}

export default StatusErrorPage
