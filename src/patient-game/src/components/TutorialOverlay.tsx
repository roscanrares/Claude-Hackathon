import { useState } from 'react';

interface TutorialOverlayProps {
  onDone: () => void;
}

export function TutorialOverlay({ onDone }: TutorialOverlayProps) {
  const [slide, setSlide] = useState(0);

  const slides = [
    {
      icon: '👆',
      text: 'Tap on objects in the photo when asked',
    },
    {
      icon: '🔊',
      text: 'Listen carefully — you\'ll hear instructions',
    },
    {
      icon: '💡',
      text: 'Need help? Tap the hint button anytime',
    },
  ];

  const current = slides[slide];
  const isLastSlide = slide === slides.length - 1;

  const handleNext = () => {
    if (isLastSlide) {
      localStorage.setItem('patient-game.tutorial-seen', '1');
      onDone();
    } else {
      setSlide(slide + 1);
    }
  };

  const handleSkip = () => {
    localStorage.setItem('patient-game.tutorial-seen', '1');
    onDone();
  };

  return (
    <div className="full-screen flex flex-col items-center justify-center bg-gradient-to-b from-amber-50 to-orange-100">
      {/* Skip button top-right */}
      <button
        onClick={handleSkip}
        className="absolute top-6 right-6 px-3 py-1.5 text-sm font-medium text-amber-800 hover:opacity-70 transition-opacity"
      >
        Skip
      </button>

      {/* Animated icon centered */}
      <div
        className="tutorial-slide-icon"
        key={`slide-${slide}`}
      >
        {slide === 0 && <div className="hand-tap-icon">{current.icon}</div>}
        {slide === 1 && <div className="speaker-ripple-icon">{current.icon}</div>}
        {slide === 2 && <div className="lightbulb-glow-icon">{current.icon}</div>}
      </div>

      {/* Text below icon */}
      <p className="mt-8 text-center text-2xl font-semibold text-amber-900 px-6 max-w-xs">
        {current.text}
      </p>

      {/* Slide indicator dots */}
      <div className="mt-12 flex gap-2">
        {slides.map((_, i) => (
          <div
            key={i}
            className={`w-2 h-2 rounded-full transition-all ${
              i === slide ? 'bg-orange-500 w-8' : 'bg-orange-300'
            }`}
          />
        ))}
      </div>

      {/* Next / Let's go button bottom */}
      <button
        onClick={handleNext}
        className="absolute bottom-8 left-1/2 transform -translate-x-1/2 px-8 py-4 bg-orange-500 hover:bg-orange-600 text-white font-bold text-lg rounded-full transition-colors shadow-lg active:scale-95 transition-transform min-w-[200px]"
      >
        {isLastSlide ? "Let's go!" : 'Next →'}
      </button>
    </div>
  );
}
