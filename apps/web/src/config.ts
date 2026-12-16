/**
 * Runtime configuration.
 * VITE_SERVER_URL: URL of the multiplayer server (e.g. https://slap-server.onrender.com).
 * In `npm run dev` it defaults to port 3001 on the same host. In production builds it is
 * null unless set at build time, and the UI then says online play is unavailable.
 */
const fromEnv = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim()

export const SERVER_URL: string | null = fromEnv || (import.meta.env.DEV ? `http://${location.hostname}:3001` : null)
