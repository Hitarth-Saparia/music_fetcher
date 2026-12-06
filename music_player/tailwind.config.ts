import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--mp-bg)",
        elevated: "var(--mp-bg-elevated)",
        card: "var(--mp-card)",
        cardHover: "var(--mp-card-hover)",
        ink: "var(--mp-text)",
        inkMuted: "var(--mp-text-muted)",
        accent: "var(--mp-accent)",
        accentInk: "var(--mp-accent-ink)",
        borderSubtle: "var(--mp-border)",
      },
      fontFamily: {
        sans: ["var(--mp-font-sans)"],
        mono: ["var(--mp-font-mono)"],
      },
    },
  },
  plugins: [animate],
};

export default config;
