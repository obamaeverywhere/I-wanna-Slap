import { useEffect } from "react";
import { GAME_NAME, LOGO_LINES, MAKER, TAGLINE } from "../game/brand";
import { DISPLAY_NAME_MAX } from "@slap/shared";
import { useGameStore } from "../state/gameStore";
import { useBotName, withBotName } from "../game/practice/botName";
import { SERVER_URL } from "../config";
import { startPlayerCount, usePlayerCount } from "../net/playerCount";
import { usePad } from "../game/input/GamepadInput";
import { PAD_LABELS } from "../game/input/padMap";
import { setVersus } from "../game/practice/versus";
import { ARENA_INFO, cycleArena, useArena } from "../game/arenas";

/** Keeps its line free while the number loads, so the buttons never jump under a finger. */
function PlayerCount() {
  const players = usePlayerCount((s) => s.players);
  useEffect(startPlayerCount, []);
  if (!SERVER_URL) return null;
  return (
    <p className="menu__players">
      {players !== null && (
        <>
          <strong>{players.toLocaleString("en-US")}</strong>{" "}
          {players === 1 ? "person has" : "people have"} played
        </>
      )}
    </p>
  );
}

/** Cycles through the arenas (and Random). The arena behind the menu changes straight away. */
function ArenaButton() {
  const choice = useArena((s) => s.choice);
  const current = useArena((s) => s.current);
  const label = choice === "random" ? "Random" : ARENA_INFO[choice].name;
  return (
    <button
      className="btn btn--ghost menu__arena menu__pair-btn"
      onClick={cycleArena}
      aria-label={`Arena: ${label}${choice === "random" ? `, now ${ARENA_INFO[current].name}` : ""}. Press to change.`}
    >
      <span className="menu__pair-label">
        Arena ·{" "}
        <span lang="bn">{choice === "random" ? "প্রতি ম্যাচে নতুন" : ARENA_INFO[choice].bangla}</span>
      </span>
      <strong>{label}</strong>
    </button>
  );
}

/** Title screen (owned by integration). Every button is a real action. */
export function MainMenu() {
  const phase = useGameStore((s) => s.phase);
  const quality = useGameStore((s) => s.quality);
  const player = useGameStore((s) => s.playerAppearance);
  const startMatch = useGameStore((s) => s.startMatch);
  const openLobby = useGameStore((s) => s.openLobby);
  const openCreator = useGameStore((s) => s.openCreator);
  const toggleQuality = useGameStore((s) => s.toggleQuality);
  // The rival already on stage is the one you fight, so nothing has to be built when the match starts.
  const rival = useGameStore((s) => s.fighters[1]);
  const botName = useBotName((s) => s.botName);
  const setBotName = useBotName((s) => s.setBotName);
  const startPractice = () => {
    setVersus(false);
    startMatch("practice", [player, withBotName(rival)]);
  };
  const padCount = usePad((s) => s.pads.filter((p) => !p.lost).length);
  const padKind = usePad((s) => s.pads[0]?.kind ?? null);
  // Two controllers: player 2 takes the rival on stage, named from the same field.
  const startVersus = () => {
    setVersus(true);
    startMatch("practice", [player, withBotName(rival)]);
  };
  const visible = phase === "menu";
  const onlineAvailable = SERVER_URL !== null;

  return (
    <>
      <p className={`credit ${visible ? 'is-visible' : ''}`} aria-hidden={!visible}>
        made by <strong>@{MAKER.name}</strong>
      </p>
      <section
        className={`menu ${visible ? "is-visible" : ""}`}
        aria-hidden={!visible}
        inert={!visible}
      >
        <h1 className="logo" aria-label={GAME_NAME}>
          <span className="logo__small">{LOGO_LINES[0]}</span>
          <span className="logo__big">{LOGO_LINES[1]}</span>
        </h1>
        <div className="menu__sub">
          <p className="menu__tagline" lang="bn">
            {TAGLINE}
          </p>
          <PlayerCount />
        </div>

        <nav className="menu__actions">
          {padCount >= 2 ? (
            // Side by side, so the menu doesn't grow (it is already tight on sideways phones).
            <div className="menu__duo">
              <button className="btn btn--primary" onClick={startPractice} autoFocus>
                Vs Bot
              </button>
              <button className="btn btn--primary" onClick={startVersus} aria-label="2 Players on one screen">
                2 Players
              </button>
            </div>
          ) : (
            <button
              className="btn btn--primary"
              onClick={startPractice}
              autoFocus
            >
              Practice vs Bot
            </button>
          )}
          <label className="menu__field">
            <span>{padCount >= 2 ? "Bot / Player 2 name" : "Bot name"}</span>
            <input
              value={botName}
              placeholder={rival.displayName}
              maxLength={DISPLAY_NAME_MAX}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
              onChange={(e) => setBotName(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && startPractice()}
            />
          </label>
          <button
            className="btn btn--secondary"
            onClick={openLobby}
            disabled={!onlineAvailable}
            aria-describedby={onlineAvailable ? undefined : "online-note"}
          >
            Play Online
          </button>
          {!onlineAvailable && (
            <p id="online-note" className="menu__note">
              Online play needs the game server, which isn't hosted for this
              site yet.
            </p>
          )}
          <button className="btn btn--ghost" onClick={openCreator}>
            Character: <strong>{player.displayName}</strong>
            <span className="btn__hint">Edit</span>
          </button>
          <div className="menu__pair">
            <ArenaButton />
            <button
              className="btn btn--ghost menu__pair-btn"
              onClick={toggleQuality}
              aria-pressed={quality === "high"}
              aria-label={`Graphics: ${quality === "high" ? "High" : "Low"}`}
            >
              <span className="menu__pair-label">Graphics</span>
              <strong>{quality === "high" ? "High" : "Low"}</strong>
            </button>
          </div>
        </nav>
        {padKind && (
          <p className="menu__pad">
            🎮 <kbd>{PAD_LABELS[padKind].south}</kbd> choose ·{" "}
            <kbd>{PAD_LABELS[padKind].east}</kbd> back
            {padCount < 2 && " · add a 2nd controller for 2 players"}
          </p>
        )}
      </section>
    </>
  );
}
