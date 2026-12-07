import type { Config } from "tailwindcss";
import forms from "@tailwindcss/forms";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: "class",
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Music Player UI tokens (--mp-*)
        canvas: "var(--mp-bg)",
        elevated: "var(--mp-bg-elevated)",
        card: "var(--mp-card)",
        cardHover: "var(--mp-card-hover)",
        ink: "var(--mp-text)",
        inkMuted: "var(--mp-text-muted)",
        accent: "var(--mp-accent)",
        accentInk: "var(--mp-accent-ink)",
        borderSubtle: "var(--mp-border)",
        // Music Fetcher UI tokens (--mf-*)
        "sky-wave": "var(--mf-sky-wave)",
        "sky-wave-start": "var(--mf-sky-wave-start)",
        "sky-wave-end": "var(--mf-sky-wave-end)",
        "sky-tint": "var(--mf-sky-tint)",
        "youtube-badge": "var(--mf-youtube-badge)",
        "spotify-badge": "var(--mf-spotify-badge)",
        primary: {
          DEFAULT: "var(--mf-primary)",
          foreground: "var(--mf-on-primary)",
          container: "var(--mf-primary-container)",
          "on-container": "var(--mf-on-primary-container)",
        },
        secondary: {
          DEFAULT: "var(--mf-secondary)",
          foreground: "var(--mf-on-secondary)",
          container: "var(--mf-secondary-container)",
          "on-container": "var(--mf-on-secondary-container)",
        },
        surface: {
          DEFAULT: "var(--mf-surface)",
          foreground: "var(--mf-on-surface)",
          variant: "var(--mf-surface-variant)",
          "on-variant": "var(--mf-on-surface-variant)",
          navy: "var(--mf-surface-navy)",
        },
        outline: {
          DEFAULT: "var(--mf-outline)",
          variant: "var(--mf-outline-variant)",
        },
        error: {
          DEFAULT: "var(--mf-error)",
          foreground: "var(--mf-on-error)",
        },
        background: "var(--mf-surface)",
        foreground: "var(--mf-on-surface)",
        muted: {
          DEFAULT: "var(--mf-surface-variant)",
          foreground: "var(--mf-on-surface-variant)",
        },
        border: "var(--mf-outline-variant)",
        input: "var(--mf-outline-variant)",
        ring: "var(--mf-primary)",
      },
      borderRadius: {
        sm: "var(--mf-radius-sm)",
        DEFAULT: "var(--mf-radius-default)",
        md: "var(--mf-radius-md)",
        lg: "var(--mf-radius-lg)",
        xl: "var(--mf-radius-xl)",
        full: "var(--mf-radius-full)",
      },
      spacing: {
        "gutter-xs": "var(--mf-gutter-xs)",
        "gutter-sm": "var(--mf-gutter-sm)",
        "gutter-md": "var(--mf-gutter-md)",
        "gutter-lg": "var(--mf-gutter-lg)",
        "gutter-xl": "var(--mf-gutter-xl)",
        section: "var(--mf-section)",
        "page-margin": "var(--mf-page-margin)",
      },
      fontFamily: {
        sans: ["var(--mp-font-sans)"],
        display: ["var(--mf-font-sans)"],
        headline: ["var(--mf-font-sans)"],
        title: ["var(--mf-font-sans)"],
        body: ["var(--mf-font-sans)"],
        label: ["var(--mf-font-sans)"],
        mono: ["var(--mp-font-mono)"],
      },
      fontSize: {
        "display-lg": ["44px", { lineHeight: "48px", letterSpacing: "-2.2px", fontWeight: "700" }],
        "display-lg-mobile": ["32px", { lineHeight: "36px", letterSpacing: "-1.6px", fontWeight: "700" }],
        "headline-md": ["24px", { lineHeight: "28px", letterSpacing: "-1.2px", fontWeight: "700" }],
        "title-md": ["16px", { lineHeight: "22px", letterSpacing: "-0.25px", fontWeight: "600" }],
        "body-md": ["15px", { lineHeight: "22px", letterSpacing: "-0.1px", fontWeight: "400" }],
        "body-sm": ["13px", { lineHeight: "18px", letterSpacing: "0px", fontWeight: "400" }],
        "label-lg": ["14px", { lineHeight: "18px", letterSpacing: "-0.1px", fontWeight: "600" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0px", fontWeight: "500" }],
        "mono-sm": ["13px", { lineHeight: "18px", letterSpacing: "-0.3px", fontWeight: "600" }],
      },
      transitionDuration: {
        "state-change": "120ms",
        "surface-enter": "220ms",
      },
      transitionTimingFunction: {
        "state-change": "ease-out",
        "surface-enter": "cubic-bezier(0.2, 0, 0, 1)",
      },
      boxShadow: {
        "glass-card": "var(--mf-glass-shadow)",
        "glass-pill": "var(--mf-pill-shadow)",
        "cover-art": "var(--mf-cover-shadow)",
        "cta-dark": "var(--mf-cta-shadow)",
      },
    },
  },
  plugins: [forms({ strategy: "class" }), animate],
};

export default config;
