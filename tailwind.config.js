/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // PROMORA v2 design tokens — two families only.
      // Display/editorial: Plus Jakarta Sans · Body/UI: Inter
      colors: {
        obsidian: '#0B0B0C',
        gold: '#C9A961', // refined champagne — accent only
        burgundy: '#521D2A',
        navy: '#101D36',
        ivory: '#F7F5F0',
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      letterSpacing: { tightest2: '-0.02em' },
    },
  },
  plugins: [],
};
