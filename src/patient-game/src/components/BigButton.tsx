import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface BigButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'primary' | 'outline' | 'success' | 'danger' | 'ghost';
  // 'flash' overrides background briefly to show feedback.
  flash?: 'success' | 'danger' | null;
}

const VARIANT_CLASSES: Record<NonNullable<BigButtonProps['variant']>, string> = {
  primary: 'bg-coral text-white hover:bg-coral-dark active:bg-coral-dark shadow-lg',
  outline:
    'border-4 border-coral text-coral bg-white hover:bg-coral hover:text-white active:bg-coral active:text-white',
  success: 'bg-leaf text-white hover:bg-leaf-dark active:bg-leaf-dark shadow-lg',
  danger: 'bg-ember text-white hover:bg-ember-dark active:bg-ember-dark shadow-lg',
  ghost: 'bg-white text-ink hover:bg-gray-50 active:bg-gray-100 shadow-md',
};

export function BigButton({
  children,
  variant = 'primary',
  flash = null,
  className = '',
  ...rest
}: BigButtonProps) {
  // Min 64px tall — exceeds tablet target (≥64). On phone we still use 64.
  const base =
    'w-full min-h-[64px] rounded-2xl text-2xl font-medium px-6 py-4 transition-colors duration-200 flex items-center justify-center gap-3';
  const flashCls =
    flash === 'success'
      ? '!bg-leaf !text-white animate-gentle-bounce'
      : flash === 'danger'
        ? '!bg-ember !text-white animate-shake-x'
        : '';

  return (
    <button
      type="button"
      className={`${base} ${VARIANT_CLASSES[variant]} ${flashCls} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
