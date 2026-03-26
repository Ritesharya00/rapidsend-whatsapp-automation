/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        base: '#080B10',
        surface: '#0D1117',
        elevated: '#161B22',
        hover: '#21262D',
        border: 'rgba(48,54,61,0.8)',
        green: {
          DEFAULT: '#25D366',
          dim: '#1A7A3C',
          bg: '#0D2818',
        },
        blue: '#3B82F6',
        amber: '#F59E0B',
        red: '#EF4444',
        txt: {
          primary: '#E6EDF3',
          muted: '#8B949E',
          dim: '#484F58',
        },
      },
      fontFamily: {
        sans: ['DM Sans', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['IBM Plex Mono', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.15s ease-out',
        'slide-up': 'slideUp 0.2s ease-out',
        'pulse-slow': 'pulse 3s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
