// A1-NARRATION: tiny context that remembers which photo filenames have already
// been narrated this session. Mounted once inside GamePlayer so the set
// survives screen unmount/remount as the patient advances through the game.
//
// Intentionally framework-light: a Set + setter, no reducers, no persistence.
// Subsequent visits to the same photo simply skip the overlay.

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface NarratedPhotosContextValue {
  /** True the FIRST time this photo is asked about; false thereafter. */
  isFirstEncounter: (photo: string) => boolean;
  /** Mark a photo as narrated. Idempotent. */
  markNarrated: (photo: string) => void;
}

const noop = () => undefined;

const DEFAULT_CTX: NarratedPhotosContextValue = {
  isFirstEncounter: () => false,
  markNarrated: noop,
};

const NarratedPhotosCtx =
  createContext<NarratedPhotosContextValue>(DEFAULT_CTX);

export function NarratedPhotosProvider({ children }: { children: ReactNode }) {
  // Stored as a plain object whose keys are photo filenames; we never mutate
  // it in place — every markNarrated returns a brand-new ref so consumers
  // re-render. We only really need a re-render on the FIRST mark per photo,
  // but extra renders are cheap (Set + a few photos).
  const [seen, setSeen] = useState<Record<string, true>>({});

  const isFirstEncounter = useCallback(
    (photo: string) => !seen[photo],
    [seen],
  );

  const markNarrated = useCallback((photo: string) => {
    setSeen((prev) => (prev[photo] ? prev : { ...prev, [photo]: true }));
  }, []);

  const value = useMemo<NarratedPhotosContextValue>(
    () => ({ isFirstEncounter, markNarrated }),
    [isFirstEncounter, markNarrated],
  );

  return (
    <NarratedPhotosCtx.Provider value={value}>
      {children}
    </NarratedPhotosCtx.Provider>
  );
}

/** Read the per-session narrated-photos hook. No-ops outside the provider. */
export function useNarratedPhotos(): NarratedPhotosContextValue {
  return useContext(NarratedPhotosCtx);
}
