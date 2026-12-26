import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/app/**/*.{ts,tsx}', './src/components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#111827',
        paper: '#F4F5F7',
        surface: '#FFFFFF',
        cyan: '#F59E0B',
        amberBrand: '#F97316',
        blue: '#2563EB',
        muted: '#64748B',
      },
      fontFamily: {
        sans: ['var(--font-figtree)', 'system-ui', 'sans-serif'],
        display: ['var(--font-jakarta)', 'var(--font-figtree)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        bento: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 28px -8px rgba(15, 23, 42, 0.06)',
        pill: '0 1px 2px rgba(15, 23, 42, 0.05), 0 6px 20px -6px rgba(15, 23, 42, 0.08)',
        lift: '0 4px 12px rgba(15, 23, 42, 0.06), 0 16px 36px -12px rgba(15, 23, 42, 0.1)',
      },
    },
  },
  plugins: [],
};

export default config;
