import type { Config } from 'tailwindcss'

// Visual system shared with buscajobs: warm paper neutrals and a deep green
// accent. Instead of rewriting every page, the palettes the pages already use
// are remapped here: gray/slate become the warm neutral scale and indigo
// (the old brand accent, plus violet in gradients) becomes the green one.
const warm = {
  50: '#f7f4ec',
  100: '#efebe1',
  200: '#e3ddd0',
  300: '#cfc7b7',
  400: '#a69d8c',
  500: '#7d7466',
  600: '#5f574b',
  700: '#4a4339',
  800: '#2f2a24',
  900: '#221e1a',
  950: '#171411',
}

const pine = {
  50: '#eef6f1',
  100: '#d7eadf',
  200: '#b2d5c1',
  300: '#84b99c',
  400: '#5a9a78',
  500: '#3f7d5e',
  600: '#2f5e45',
  700: '#274f3a',
  800: '#1f3f2f',
  900: '#193326',
  950: '#0e1f17',
}

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        gray: warm,
        slate: warm,
        indigo: pine,
        violet: pine,
        primary: pine,
      },
      fontFamily: {
        sans: ['var(--font-outfit)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['var(--font-fraunces)', 'ui-serif', 'Georgia', 'serif'],
      },
      padding: {
        safe: 'env(safe-area-inset-bottom)',
      },
    },
  },
  plugins: [],
}

export default config
