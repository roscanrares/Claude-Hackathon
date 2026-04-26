/**
 * TASK 23: Pre-approval gate for the patient game.
 *
 * Rendered when GET /api/sessions/{id}/game.json returns 423 Locked, meaning
 * the therapist has not yet approved the generated game. Friendly waiting
 * screen with a manual retry button — we deliberately do NOT auto-poll so
 * the patient never sees "loading…" flicker on a slow network.
 */
interface Props {
  message: string;
  onRetry: () => void;
}

export function NotApprovedYet({ message, onRetry }: Props) {
  return (
    <div className="full-screen flex items-center justify-center bg-ink text-white p-8">
      <div className="bg-white/10 rounded-3xl p-8 max-w-md text-center space-y-4">
        <h1 className="text-2xl">Almost ready…</h1>
        <p className="opacity-90">{message}</p>
        <p className="opacity-60 text-sm">
          Tap "Try Again" once your therapist tells you the game is ready.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 px-6 py-3 rounded-2xl bg-coral text-white text-lg"
        >
          Try Again
        </button>
      </div>
    </div>
  );
}
