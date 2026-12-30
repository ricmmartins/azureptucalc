// Every hue the components use maps to one of five scales defined as CSS variables in
// src/index.css. That keeps the palette small and gives dark mode without dark: variants.
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const scale = (name) => Object.fromEntries(
  steps.map((step) => [step, `rgb(var(--${name}-${step}) / <alpha-value>)`])
)
const neutral = scale('neutral')
const brand = scale('accent')
const good = scale('good')
const warn = scale('warn')
const bad = scale('bad')

// Solid fills that carry white text stay dark in both themes.
const solids = {
  'blue-600': '#1450d2', 'blue-700': '#1145b5',
  'green-600': '#14703f', 'green-700': '#125f37',
  'gray-900': '#0d1424', 'slate-950': '#0d1424',
}

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './app/**/*.{js,jsx}',
    './src/**/*.{js,jsx}',
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      backgroundColor: ({ theme }) => ({ ...theme('colors'), ...solids, white: 'hsl(var(--card))' }),
      colors: {
        gray: neutral, slate: neutral,
        blue: brand, indigo: brand, purple: brand, violet: brand, sky: brand,
        green: good, emerald: good,
        amber: warn, yellow: warn, orange: warn,
        red: bad,
        field: "hsl(var(--field))",
        panel: "hsl(var(--panel))",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}

