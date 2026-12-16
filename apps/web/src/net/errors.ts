/** Player-facing copy for every way an online session can fail. */
import type { RoomError } from '@slap/shared'

export type NetErrorCode = RoomError | 'CONNECTION_FAILED' | 'TIMEOUT' | 'BAD_LINK' | 'SEAT_LOST' | 'SEAT_TAKEN'

export interface FriendlyError {
  title: string
  body: string
  /** Whether trying the same thing again can help. */
  retryable: boolean
  /** Whether the fix is reloading the page (new client version). */
  reload?: boolean
}

export function describeError(code: NetErrorCode): FriendlyError {
  switch (code) {
    case 'ROOM_NOT_FOUND':
      return {
        title: 'Room not found',
        body: "That room doesn't exist or has already closed. Double-check the code, or ask your friend to send a fresh invite.",
        retryable: false,
      }
    case 'ROOM_FULL':
      return { title: 'Room is full', body: 'That room already has two slappers. Ask for a new invite, or create your own room.', retryable: false }
    case 'RATE_LIMITED':
      return { title: 'Easy there, champ', body: 'Too many attempts in a short time. Wait a few seconds and try again.', retryable: true }
    case 'VERSION_MISMATCH':
      return {
        title: 'Update needed',
        body: "Your copy of the game doesn't match the server's version. Reload the page to get the latest one.",
        retryable: false,
        reload: true,
      }
    case 'BAD_TOKEN':
    case 'SEAT_LOST':
      return {
        title: 'Seat lost',
        body: 'You were away too long and your place in the room was given up. Create a new room or join again.',
        retryable: false,
      }
    case 'SEAT_TAKEN':
      return {
        title: 'Playing in another tab',
        body: 'This room was reopened in another tab or window, so this one stepped aside. Keep playing over there.',
        retryable: false,
      }
    case 'BAD_REQUEST':
      return { title: 'Request refused', body: "The server didn't accept that request. Try again, or reload the page.", retryable: true }
    case 'CONNECTION_FAILED':
      return {
        title: "Can't reach the server",
        body: 'The game server is not answering. Check your connection. We keep retrying in the background (a sleeping server can take up to a minute to wake).',
        retryable: true,
      }
    case 'TIMEOUT':
      return { title: 'Server too slow', body: 'The server took too long to answer. Try again.', retryable: true }
    case 'BAD_LINK':
      return { title: 'Broken invite link', body: "That invite link doesn't contain a valid room code. Ask your friend to share it again.", retryable: false }
  }
}
