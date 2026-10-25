/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        nexora: {
          canvas: '#070B14',
          surface: '#0C1220',
          card: '#111A2B',
          hover: '#172338',
          cyan: '#42E8F5',
          blue: '#5685FF',
          violet: '#A78BFA',
          text: '#F3F7FF',
          muted: '#A3B2C7',
          border: '#25334A',
          success: '#35D6A0',
          warning: '#FFCB70',
          error: '#FF718A',
        },
      },
      fontFamily: {
        display: ['Manrope', 'sans-serif'],
        body: ['Hanken Grotesk', 'sans-serif'],
      },
      boxShadow: {
        photon: '0 0 24px rgba(66, 232, 245, 0.24)',
        blue: '0 0 24px rgba(86, 133, 255, 0.22)',
      },
      backgroundImage: {
        'clinical-grid':
          'linear-gradient(rgba(37, 51, 74, 0.15) 1px, transparent 1px), linear-gradient(90deg, rgba(37, 51, 74, 0.15) 1px, transparent 1px)',
      },
    },
  },
  plugins: [],
}
