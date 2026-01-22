/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        gemini: '#4285F4',
        claude: '#D97706',
        codex: '#10A37F',
        qwen: '#7C3AED',
        iflow: '#06B6D4',
        antigravity: '#EC4899',
        vertex: '#EA4335',
        kiro: '#9046FF',
        copilot: '#238636',
        cursor: '#00D4AA',
        trae: '#00B4D8',
        glm: '#3B82F6',
        warp: '#01E5FF',
      },
      animation: {
        'spin-slow': 'spin 2s linear infinite',
        'pulse-slow': 'pulse 3s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
