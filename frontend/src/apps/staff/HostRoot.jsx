import HostAdmin from '../../pages/HostAdmin.jsx'
import { useMeta } from '../../useMeta.js'
import StaffShell from './StaffShell.jsx'

export default function HostRoot() {
  const { meta, error } = useMeta()
  return (
    <StaffShell
      role="Host admin"
      subtitle="Approve hospitals and watch the network"
      meta={meta}
      metaError={error}
    >
      <HostAdmin meta={meta} />
    </StaffShell>
  )
}
