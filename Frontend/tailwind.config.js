/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ["'Plus Jakarta Sans'", "'Inter'", "'Segoe UI'", 'system-ui', 'sans-serif'],
        body: ["'Inter'", "'Segoe UI'", 'system-ui', '-apple-system', 'sans-serif'],
        mono: ["'JetBrains Mono'", 'Consolas', 'monospace'],
      },
      colors: {
        bronze: {
          50: '#FAF7F1',
          100: '#F1ECE4',
          200: '#E8E1D8',
          300: '#D7BE9D', // Warm Sand
          400: '#BC9A74',
          500: '#9A7456',
          600: '#79563F', // Bronze
          700: '#614432',
          800: '#493326', // Deep Bronze (Primary)
          900: '#33231A',
          950: '#1F150F',
        },
        sand: {
          50: '#FAF7F1', // Ivory
          100: '#F4EDE0',
          200: '#E8D8BF',
          300: '#D7BE9D', // Warm Sand
          400: '#C4A277',
          500: '#A98256',
          600: '#8A6740',
          700: '#6B4F30',
        },
        teal: {
          50: '#FAF7F1',
          100: '#F1ECE4',
          200: '#E8E1D8',
          300: '#D7BE9D',
          400: '#B58F6A',
          500: '#79563F',
          600: '#493326',
          700: '#3D2A1F',
          800: '#33231A',
          900: '#271A13',
          950: '#19100B',
        },
        gold: {
          50: '#FAF7F1',
          100: '#F4EDE0',
          200: '#E8D8BF',
          300: '#DFC9AA',
          400: '#D7BE9D',
          500: '#B8956B',
          600: '#79563F',
          700: '#614432',
          800: '#493326',
          900: '#2E1F16',
        },
        ink: {
          50: '#FAF7F1', // Ivory
          100: '#F1ECE4', // Muted background
          200: '#E8E1D8', // Borders
          300: '#D5CBC0',
          400: '#8E857C',
          500: '#746C64', // Secondary text
          600: '#5A524B',
          700: '#3F3832',
          800: '#292521', // Primary text / dark surface
          900: '#1D1815', // Dark canvas
          950: '#130F0D',
        },
        ivory: '#FAF7F1',
        cream: '#F8F6F2', // Main background
        muted: '#F1ECE4',
        line: '#E8E1D8',
        success: { DEFAULT: '#287A52', light: '#EAF5EF' },
        danger: { DEFAULT: '#B42318', light: '#FDECEC' },
        warning: { DEFAULT: '#B7791F', light: '#FDF4E6' },
        info: { DEFAULT: '#52677A', light: '#EEF2F5' },
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.25rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(73,51,38,0.05), 0 4px 14px -6px rgba(73,51,38,0.08)',
        'card-hover': '0 4px 12px rgba(73,51,38,0.08), 0 12px 24px -10px rgba(73,51,38,0.14)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #493326 0%, #79563F 55%, #D7BE9D 100%)',
        'ledger-stripe': 'repeating-linear-gradient(90deg, transparent, transparent 7px, rgba(121,86,63,0.14) 7px, rgba(121,86,63,0.14) 8px)',
      },
    },
  },
  plugins: [],
}
