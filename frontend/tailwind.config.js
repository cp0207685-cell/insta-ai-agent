/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#000000',
        panel: '#09090D',
        panel2: '#111117',
        accent: '#8B5CF6',
        accent2: '#22C55E',
        warn: '#F59E0B',
        danger: '#EF4444',
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(255,255,255,0.06), 0 18px 40px rgba(0,0,0,0.85)',
      },
    },
  },
  plugins: [],
};
