/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // PROMORA v2 design tokens — two families only.
      // Display/editorial: Plus Jakarta Sans · Body/UI: Inter
      colors: {
        // PROMORA global tokens — cinematic black + neon red (homepage reference)
        obsidian: '#050506',
        brand: '#FF1738',
        crimson: '#C8102E',
        deepred: '#8F0E24',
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
