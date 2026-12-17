import { useState } from 'react'
import Splash from '../../components/Splash.jsx'
import HostAdmin from '../../pages/HostAdmin.jsx'
import { useMeta } from '../../useMeta.js'

export default function HostRoot() {
  const { meta, error } = useMeta()
  const [booting, setBooting] = useState(true)
  if (booting) return <Splash subtitle="Platform host" minMs={1100} onDone={() => setBooting(false)} />
  return <HostAdmin meta={meta} metaError={error} />
}
