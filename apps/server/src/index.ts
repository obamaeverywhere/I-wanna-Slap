/** Authoritative multiplayer server entry: config from env, graceful shutdown on SIGTERM/SIGINT. */
import { PROTOCOL_VERSION } from '@slap/shared'
import { loadConfig } from './config'
import { createPlayerCount } from './playerCount'
import { createSlapServer } from './server'

const log = (m: string) => console.log(`[slap-server] ${m}`)

const config = loadConfig()
const server = await createSlapServer({
  port: config.port,
  origins: config.origins,
  graceSeconds: config.graceSeconds,
  idleTtlSeconds: config.idleTtlSeconds,
  roomAttemptsPerMinute: config.roomAttemptsPerMinute,
  trustProxy: config.trustProxy,
  clientIpHeader: config.clientIpHeader,
  maxRooms: config.maxRooms,
  maxConnections: config.maxConnections,
  maxConnectionsPerIp: config.maxConnectionsPerIp,
  playerCount: config.playerCountStore && createPlayerCount(config.playerCountStore, log),
  log,
})
log(`protocol v${PROTOCOL_VERSION}, clientIpHeader=${config.clientIpHeader ?? 'none'}, trustProxy=${config.trustProxy}, playerCount=${config.playerCountStore ? 'on' : 'off'}`)

let stopping = false
async function shutdown(signal: string) {
  if (stopping) return
  stopping = true
  log(`${signal} received, shutting down`)
  const force = setTimeout(() => process.exit(1), 5000)
  force.unref()
  await server.close()
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
