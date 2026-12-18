import { useEffect } from "react";
import { GAME_NAME, LOGO_LINES, MAKER, TAGLINE } from "../game/brand";
import { DISPLAY_NAME_MAX } from "@slap/shared";
import { useGameStore } from "../state/gameStore";
import { useBotName, withBotName } from "../game/practice/botName";
import { SERVER_URL } from "../config";
import { startPlayerCount, usePlayerCount } from "../net/playerCount";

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
  const startPractice = () =>
    startMatch("practice", [player, withBotName(rival)]);
  const visible = phase === "menu";
  const onlineAvailable = SERVER_URL !== null;

  return (
    <>
      <a
        className={`credit ${visible ? "is-visible" : ""}`}
        href={MAKER.url}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={visible ? 0 : -1}
        aria-hidden={!visible}
      >
        made by <strong>@{MAKER.name}</strong>
      </a>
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
          <button
            className="btn btn--primary"
            onClick={startPractice}
            autoFocus
          >
            Practice vs Bot
          </button>
          <label className="menu__field">
            <span>Bot name</span>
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
          <button
            className="btn btn--ghost"
            onClick={toggleQuality}
            aria-pressed={quality === "high"}
          >
            Graphics: <strong>{quality === "high" ? "High" : "Low"}</strong>
          </button>
        </nav>
      </section>
    </>
  );
}
