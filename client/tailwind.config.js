/** @type {import('tailwindcss').Config} */
// BoxFit 3D design tokens — "die-line" system.
// paper/ink: cool cutting-mat base; cobalt: actions & focus;
// kraft: reserved for cartons/boxes; ok/warn/bad: PPWR status semantics;
// bay: the dark 3D inspection viewport and handheld terminal.
export default {
  // Theme is switched by data-theme on <html>; tokens live in src/styles/tokens.css.
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Archivo Variable', 'Archivo', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        paper: { DEFAULT: 'oklch(var(--paper) / <alpha-value>)', 2: 'oklch(var(--paper-2) / <alpha-value>)' },
        inverse: 'oklch(var(--inverse) / <alpha-value>)',
        surface: { DEFAULT: 'oklch(var(--surface) / <alpha-value>)', 2: 'oklch(var(--surface-2) / <alpha-value>)' },
        ink: { DEFAULT: 'oklch(var(--ink) / <alpha-value>)', 2: 'oklch(var(--ink-2) / <alpha-value>)', 3: 'oklch(var(--ink-3) / <alpha-value>)', 4: 'oklch(var(--ink-4) / <alpha-value>)' },
        // Borders are alpha of the ink channel, so they adapt to both themes.
        line: { DEFAULT: 'oklch(var(--ink) / 0.11)', strong: 'oklch(var(--ink) / 0.2)' },
        cobalt: {
          50: 'oklch(var(--cobalt-50) / <alpha-value>)', 100: 'oklch(var(--cobalt-100) / <alpha-value>)', 200: 'oklch(var(--cobalt-200) / <alpha-value>)', 300: 'oklch(var(--cobalt-300) / <alpha-value>)',
          400: 'oklch(var(--cobalt-400) / <alpha-value>)', 500: 'oklch(var(--cobalt-500) / <alpha-value>)', 600: 'oklch(var(--cobalt-600) / <alpha-value>)', 700: 'oklch(var(--cobalt-700) / <alpha-value>)', 900: 'oklch(var(--cobalt-900) / <alpha-value>)',
        },
        kraft: { 50: 'oklch(var(--kraft-50) / <alpha-value>)', 100: 'oklch(var(--kraft-100) / <alpha-value>)', 300: 'oklch(var(--kraft-300) / <alpha-value>)', 500: 'oklch(var(--kraft-500) / <alpha-value>)', 700: 'oklch(var(--kraft-700) / <alpha-value>)' },
        ok: { 50: 'oklch(var(--ok-50) / <alpha-value>)', 100: 'oklch(var(--ok-100) / <alpha-value>)', 500: 'oklch(var(--ok-500) / <alpha-value>)', 600: 'oklch(var(--ok-600) / <alpha-value>)', 700: 'oklch(var(--ok-700) / <alpha-value>)' },
        warn: { 50: 'oklch(var(--warn-50) / <alpha-value>)', 100: 'oklch(var(--warn-100) / <alpha-value>)', 500: 'oklch(var(--warn-500) / <alpha-value>)', 700: 'oklch(var(--warn-700) / <alpha-value>)' },
        bad: { 50: 'oklch(var(--bad-50) / <alpha-value>)', 100: 'oklch(var(--bad-100) / <alpha-value>)', 500: 'oklch(var(--bad-500) / <alpha-value>)', 600: 'oklch(var(--bad-600) / <alpha-value>)', 700: 'oklch(var(--bad-700) / <alpha-value>)' },
        bay: { DEFAULT: 'oklch(var(--bay) / <alpha-value>)', 2: 'oklch(var(--bay-2) / <alpha-value>)', 3: 'oklch(var(--bay-3) / <alpha-value>)', line: 'oklch(var(--bay-line) / <alpha-value>)', text: 'oklch(var(--bay-text) / <alpha-value>)' },
      },
      fontSize: {
        micro: ['11px', { lineHeight: '14px' }],
        caption: ['12px', { lineHeight: '16px' }],
        small: ['13px', { lineHeight: '18px' }],
        body: ['14px', { lineHeight: '20px' }],
        h2: ['16px', { lineHeight: '22px' }],
        h1: ['22px', { lineHeight: '28px' }],
        display: ['30px', { lineHeight: '32px' }],
      },
      borderRadius: {
        chip: '6px',
        ctl: '9px',
        panel: '14px',
      },
      boxShadow: {
        panel: 'var(--shadow-panel)',
        lift: 'var(--shadow-lift)',
        modal: 'var(--shadow-modal)',
        focus: 'var(--shadow-focus)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'rise-in': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        'pop-in': { from: { opacity: '0', transform: 'translateY(8px) scale(0.98)' }, to: { opacity: '1', transform: 'none' } },
        'scan-sweep': { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(100%)' } },
        'scan-line': { '0%,100%': { top: '8%' }, '50%': { top: '88%' } },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out both',
        'rise-in': 'rise-in 220ms cubic-bezier(.2,.7,.2,1) both',
        'pop-in': 'pop-in 200ms cubic-bezier(.2,.7,.2,1) both',
        'scan-sweep': 'scan-sweep 520ms cubic-bezier(.4,0,.2,1) 1',
        'scan-line': 'scan-line 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
