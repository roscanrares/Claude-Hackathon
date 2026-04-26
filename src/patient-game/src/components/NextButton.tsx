import { ChevronRight } from 'lucide-react';

interface NextButtonProps {
  onClick: () => void;
  /** Optional override; default "Next" reads naturally for elderly users. */
  label?: string;
}

/**
 * Big primary "Next →" button shown after a correct answer once all audio
 * (sound effect + TTS feedback) has finished. Sits in the safe-area-aware
 * bottom-right corner with a min 64px tap target. Auto-focused so a
 * keyboard / switch-control user can press Enter to continue.
 *
 * The component is intentionally dumb: parent decides WHEN to mount it.
 */
export function NextButton({ onClick, label = 'Next' }: NextButtonProps) {
  return (
    <div
      className="absolute z-50 right-5 left-5 sm:left-auto bottom-[max(env(safe-area-inset-bottom),20px)] flex justify-end pointer-events-none"
    >
      <button
        type="button"
        autoFocus
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        aria-label={label}
        className="pointer-events-auto min-h-[72px] min-w-[180px] px-8 rounded-full bg-coral hover:bg-coral-dark active:bg-coral-dark text-white text-3xl shadow-2xl flex items-center justify-center gap-3 animate-fade-in"
      >
        <span>{label}</span>
        <ChevronRight className="w-8 h-8" />
      </button>
    </div>
  );
}
