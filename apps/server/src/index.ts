/** Authoritative multiplayer server entry: config from env, graceful shutdown on SIGTERM/SIGINT. */
import { PROTOCOL_VERSION } from '@slap/shared'
import { loadConfig } from './config'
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
  maxRooms: config.maxRooms,
  log,
})
log(`protocol v${PROTOCOL_VERSION}, trustProxy=${config.trustProxy}`)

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
