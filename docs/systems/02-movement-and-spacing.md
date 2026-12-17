# Movement, jumping and spacing

Fighters walk left and right freely and can jump over each other. Where you stand decides whether a slap lands.

## Rules (`packages/shared/src/sim`)
- `FighterInput.move` is a held world direction: -1 is screen left, +1 is screen right, for both seats.
- Walking works only from `idle`, after any knockback slide has finished. Walking away is slower than walking in (`MOVEMENT`).
- Fighters stay where they are. They no longer drift back to their start marks.
- Bodies cannot overlap (`SEPARATION`), and walking into the opponent does not push them.
- **Jumping** (`JUMP`): the direction is committed at takeoff. Bodies pass each other only when their feet are `SEPARATION.bodyHeight` apart. Free fighters turn to face each other, so a jump-over swaps sides. Never use a player's index to mean left or right.
- **In the air:** one slap per jump, no block or dodge. `canReach` also checks height, so a jump clears grounded slaps.
- **Landing after an air slap** always costs a full recover. Without it, jump-in spam could not be punished.
- A round opens at `2 * START_X`, just outside `REACH`. One step in is enough to connect.
- Hitting a cornered fighter pushes the attacker back instead, so the stage edge is not an infinite trap.
- `BLOCK.blockstun` is shorter than `SLAP.quick.recover`. Whoever blocks acts first, so mashing loses to guarding.

## Showing the range
One constant, `REACH`, drives all three of these. Change it there only.
- **Simulation:** whether a slap connects (`canReach`).
- **Floor arc** (`scene/effects/ReachMarker.tsx`) and the glow on the touch slap buttons.
- **Step-in** (`lungeFor` in `animation/attack.ts`): the attacker lunges by what the arm is missing, so the palm meets the cheek. If `REACH` changes a lot, check the contact pose again.

## Input
- `game/input/bindings.ts` tracks held keys and fingers by source. The latest direction wins, and releasing it falls back to the other one.
- Held state is released on pause, blur and tab hide, and repeated every 500 ms during a match. A rematch, a reconnect or a rate-limited message therefore cannot leave a fighter walking forever.
- The server accepts only -1, 0 or 1 as a direction. Positions are never sent by clients.
- `PROTOCOL_VERSION` is 2. Client and server must be deployed together.

## Not included
- Crouching.
- Client-side prediction. Online, your own walk shows after the network round trip plus about 83 ms of smoothing.
