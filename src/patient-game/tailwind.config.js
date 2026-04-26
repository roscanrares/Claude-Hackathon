/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Match wireframe palette
        bg: '#FAFAF8',
        ink: '#1A1A1A',
        coral: {
          DEFAULT: '#D4725C',
          dark: '#C66550',
          light: '#E08873',
        },
        leaf: {
          DEFAULT: '#4A9E6B',
          dark: '#3E8A5B',
        },
        ember: {
          DEFAULT: '#D94F4F',
          dark: '#C23E3E',
        },
      },
      keyframes: {
        'soft-pulse': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(212,114,92,0.55)' },
          '50%': { boxShadow: '0 0 0 18px rgba(212,114,92,0)' },
        },
        'green-pulse': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(74,158,107,0.6)' },
          '50%': { boxShadow: '0 0 0 22px rgba(74,158,107,0)' },
        },
        'shake-x': {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-8px)' },
          '40%': { transform: 'translateX(8px)' },
          '60%': { transform: 'translateX(-6px)' },
          '80%': { transform: 'translateX(6px)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'gentle-bounce': {
          '0%, 100%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.05)' },
        },
      },
      animation: {
        'soft-pulse': 'soft-pulse 1.6s ease-in-out infinite',
        'green-pulse': 'green-pulse 1.4s ease-in-out infinite',
        'shake-x': 'shake-x 0.45s ease-in-out',
        'fade-in': 'fade-in 0.4s ease-out',
        'gentle-bounce': 'gentle-bounce 0.5s ease-in-out',
      },
    },
  },
  plugins: [],
};
