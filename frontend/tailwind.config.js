/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#0A0F1C',
        panel: '#121A2B',
        panel2: '#182235',
        accent: '#7C5CFC',
        accent2: '#22C55E',
        warn: '#F59E0B',
        danger: '#EF4444',
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(124,92,252,0.25), 0 10px 30px rgba(0,0,0,0.35)',
      }
    },
  },
  plugins: [],
};
