/** @type {import('tailwindcss').Config} */
// BoxFit 3D design tokens — "die-line" system.
// paper/ink: cool cutting-mat base; cobalt: actions & focus;
// kraft: reserved for cartons/boxes; ok/warn/bad: PPWR status semantics;
// bay: the dark 3D inspection viewport and handheld terminal.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Archivo', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        paper: { DEFAULT: '#EDF0F4', 2: '#E3E7ED' },
        ink: { DEFAULT: '#0B1626', 2: '#364256', 3: '#5F6B7E', 4: '#949DAD' },
        line: { DEFAULT: '#DCE1E8', strong: '#C4CBD6' },
        cobalt: {
          50: '#EEF2FF', 100: '#DDE5FF', 200: '#BCCBFF', 300: '#93AAFF',
          400: '#6B88FF', 500: '#2E5BFF', 600: '#1F45E0', 700: '#1A37B3', 900: '#0E1D5C',
        },
        kraft: { 50: '#FAF3EA', 100: '#F2E4D0', 300: '#DDB88A', 500: '#B47E3D', 700: '#7A5222' },
        ok: { 50: '#E6F6EF', 100: '#C9EDDD', 500: '#0F9D6B', 600: '#0B8059', 700: '#08694A' },
        warn: { 50: '#FFF4DE', 100: '#FDE6B5', 500: '#D98A00', 700: '#8A5800' },
        bad: { 50: '#FDECEE', 100: '#F9D0D6', 500: '#E0364F', 600: '#C42840', 700: '#9C1C30' },
        bay: { DEFAULT: '#0A1220', 2: '#111B2D', 3: '#18243A', line: '#24324B', text: '#AEB9CC' },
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
        panel: '0 1px 0 rgba(11,22,38,0.03), 0 1px 3px rgba(11,22,38,0.06)',
        lift: '0 2px 4px rgba(11,22,38,0.05), 0 12px 32px -8px rgba(11,22,38,0.18)',
        modal: '0 24px 64px -12px rgba(11,22,38,0.35)',
        focus: '0 0 0 3px rgba(46,91,255,0.28)',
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
