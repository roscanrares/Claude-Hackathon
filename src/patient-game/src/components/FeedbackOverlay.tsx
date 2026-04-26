import { CheckCircle2, XCircle } from 'lucide-react';

interface FeedbackOverlayProps {
  kind: 'correct' | 'incorrect';
  text: string;
}

/** Brief floating banner shown after a tap. Auto-fades; parent controls lifecycle. */
export function FeedbackOverlay({ kind, text }: FeedbackOverlayProps) {
  const isOk = kind === 'correct';
  return (
    <div
      className={`absolute left-1/2 -translate-x-1/2 top-[40%] z-40 px-7 py-5 rounded-3xl shadow-2xl flex items-center gap-3 animate-fade-in pointer-events-none ${
        isOk ? 'bg-leaf text-white' : 'bg-ember text-white'
      }`}
      role="status"
      aria-live="polite"
    >
      {isOk ? <CheckCircle2 className="w-9 h-9" /> : <XCircle className="w-9 h-9" />}
      <span className="text-2xl">{text}</span>
    </div>
  );
}
