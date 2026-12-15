/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ink: 'var(--text)',
        muted: 'var(--text2)',
        faint: 'var(--text3)',
        pos: 'var(--pos)',
        neg: 'var(--neg)',
        accent: 'var(--accent)',
        accent2: 'var(--accent2)',
        track: 'var(--track)',
        cardbrd: 'var(--card-brd)',
      },
    },
  },
  plugins: [],
}
