import PatientApp from '../../pages/PatientApp.jsx'
import { useMeta } from '../../useMeta.js'

export default function PatientRoot() {
  const { meta } = useMeta()
  return <PatientApp meta={meta} />
}
