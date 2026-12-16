export function LoadingScreen() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="loading__hand" aria-hidden>✋</div>
      <p>Warming up the arena…</p>
    </div>
  )
}
