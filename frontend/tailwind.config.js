/** Design tokens from docs/CVSmith_UI_Design_System.md (dark navy look, 2026-11-04). */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    screens: { md: '768px', lg: '1024px' },
    extend: {
      colors: {
        // The dark navy look (docs/CVSmith_UI_Design_System.md, "Dark navy look"). One look, always on. The names are
        // the old ones, so every page follows: slate-50 is the page, white is a card, slate-900 is the main text.
        white: '#111A2E',
        paper: '#FFFFFF', // a real white sheet (a CV sample), never a card
        brand: { DEFAULT: '#60A5FA', dark: '#93C5FD', light: '#1B2E57' },
        success: { DEFAULT: '#34D399', text: '#34D399', bg: '#0F2E26' },
        warning: { DEFAULT: '#FBBF24', text: '#FBBF24', bg: '#3A2E10' },
        error: { DEFAULT: '#F87171', text: '#FCA5A5', bg: '#3B1D22', border: '#7F2D35' },
        slate: {
          50: '#0B1220',
          100: '#17223A',
          200: '#25324D',
          300: '#31405F',
          400: '#6B7A95',
          500: '#8D9BB5',
          600: '#A9B6CC',
          700: '#C5D0E2',
          800: '#E2E8F0',
          900: '#F1F5F9',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { sm: '6px', md: '12px', lg: '16px' },
      boxShadow: {
        sm: '0 1px 3px rgba(0,0,0,0.1)',
        md: '0 4px 6px rgba(0,0,0,0.1)',
        lg: '0 10px 25px rgba(0,0,0,0.1)',
      },
      maxWidth: { page: '1280px' },
    },
  },
  plugins: [],
};
