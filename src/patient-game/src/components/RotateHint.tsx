import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';

/** Show a "please rotate" overlay if the user is in landscape on a small device. */
export function RotateHint() {
  const [landscape, setLandscape] = useState(false);

  useEffect(() => {
    const check = () => {
      // Only show on actual landscape phones — never on desktop windows.
      // Desktop = width >= 1024 OR height >= 700. A real landscape phone is
      // landscape AND below those thresholds on both axes.
      const w = window.innerWidth;
      const h = window.innerHeight;
      const isLandscape = w > h;
      const isPhoneSize = w < 1024 && h < 700;
      setLandscape(isLandscape && isPhoneSize);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!landscape) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-ink text-white flex flex-col items-center justify-center gap-6 p-8 text-center">
      <RotateCcw className="w-20 h-20 text-coral animate-gentle-bounce" />
      <h1 className="text-3xl">Please rotate</h1>
      <p className="text-lg opacity-80">Hold your device upright.</p>
    </div>
  );
}
