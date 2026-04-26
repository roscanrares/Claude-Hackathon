import { createContext, useContext, type ReactNode } from 'react';

/**
 * Shared "juice" hooks that any screen can call without GamePlayer needing
 * to know about that screen's internals. New screen types added by Agent A3
 * can simply `useJuice()` and call `triggerConfetti()`, `incStreak()`,
 * `resetStreak()` — no edits required to this file or to GamePlayer.
 *
 * Implementation note: `triggerConfetti` takes pixel-space coordinates
 * (typically the centre of the tapped element from getBoundingClientRect).
 */
export interface JuiceContextValue {
  triggerConfetti: (x: number, y: number) => void;
  incStreak: () => void;
  resetStreak: () => void;
}

const noop = () => undefined;

const DEFAULT_CTX: JuiceContextValue = {
  triggerConfetti: noop,
  incStreak: noop,
  resetStreak: noop,
};

const JuiceCtx = createContext<JuiceContextValue>(DEFAULT_CTX);

export function JuiceProvider({
  value,
  children,
}: {
  value: JuiceContextValue;
  children: ReactNode;
}) {
  return <JuiceCtx.Provider value={value}>{children}</JuiceCtx.Provider>;
}

/** Read the juice hooks. Falls back to no-ops outside the provider. */
export function useJuice(): JuiceContextValue {
  return useContext(JuiceCtx);
}
