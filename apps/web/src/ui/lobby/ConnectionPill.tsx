/** Connection status + ping indicator for the lobby header. */
import { useNet } from '../../net/netStore'

export function ConnectionPill() {
  const status = useNet((s) => s.status)
  const rtt = useNet((s) => s.rttMs)
  const resuming = useNet((s) => s.resuming)

  let tone: 'good' | 'ok' | 'bad' | 'wait' = 'wait'
  let label: string
  if (status === 'connected' && !resuming) {
    if (rtt === null) label = 'Online'
    else {
      tone = rtt < 90 ? 'good' : rtt < 180 ? 'ok' : 'bad'
      label = `${Math.round(rtt)} ms`
    }
  } else if (status === 'reconnecting' || resuming) label = 'Reconnecting…'
  else if (status === 'connecting') label = 'Connecting…'
  else if (status === 'offline') {
    tone = 'bad'
    label = 'Offline'
  } else label = 'Not connected'

  return (
    <span
      className={`lobby-pill lobby-pill--${tone}`}
      role="status"
      title={status === 'connected' && rtt !== null ? `Round-trip time to the server: ${Math.round(rtt)} ms` : undefined}
    >
      <span className="lobby-pill__dot" aria-hidden="true" />
      {status === 'connected' && rtt !== null && !resuming && <span className="lobby-pill__sr">Ping </span>}
      {label}
    </span>
  )
}
