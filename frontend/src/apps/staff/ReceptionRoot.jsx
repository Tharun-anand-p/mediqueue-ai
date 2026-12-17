import { useState } from 'react'
import Splash from '../../components/Splash.jsx'
import ReceptionConsole from '../../pages/ReceptionConsole.jsx'
import { useMeta } from '../../useMeta.js'

export default function ReceptionRoot() {
  const { meta, error } = useMeta()
  const [booting, setBooting] = useState(true)
  if (booting) return <Splash subtitle="Reception desk" minMs={1100} onDone={() => setBooting(false)} />
  return <ReceptionConsole meta={meta} metaError={error} />
}
