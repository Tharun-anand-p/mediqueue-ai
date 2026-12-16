import ReceptionConsole from '../../pages/ReceptionConsole.jsx'
import { useMeta } from '../../useMeta.js'
import StaffShell from './StaffShell.jsx'

export default function ReceptionRoot() {
  const { meta, error } = useMeta()
  return (
    <StaffShell
      role="Reception"
      subtitle="Hospital desk: today's queues, walk-in tokens, doctor availability"
      meta={meta}
      metaError={error}
    >
      <ReceptionConsole meta={meta} />
    </StaffShell>
  )
}
