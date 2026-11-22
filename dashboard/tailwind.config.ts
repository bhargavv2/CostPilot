import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        glass: {
          50: "rgba(255, 255, 255, 0.05)",
          100: "rgba(255, 255, 255, 0.08)",
          200: "rgba(255, 255, 255, 0.12)",
          300: "rgba(255, 255, 255, 0.18)",
          400: "rgba(255, 255, 255, 0.25)",
          border: "rgba(255, 255, 255, 0.18)",
          "border-light": "rgba(255, 255, 255, 0.1)",
        },
        accent: {
          purple: "#7c5cff",
          cyan: "#00d4ff",
          pink: "#ff5ea8",
          green: "#22c55e",
          amber: "#f59e0b",
          red: "#ef4444",
        },
      },
      backdropBlur: {
        xs: "4px",
        glass: "24px",
        "glass-sm": "16px",
        "glass-lg": "32px",
      },
      borderRadius: {
        glass: "24px",
        "glass-sm": "16px",
        "glass-lg": "32px",
      },
      animation: {
        float: "float 6s ease-in-out infinite",
        "glow-pulse": "glow-pulse 3s ease-in-out infinite",
        "fade-in": "fade-in 0.6s ease-out",
        "slide-up": "slide-up 0.5s ease-out",
        "slide-in-right": "slide-in-right 0.4s ease-out",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
        "glow-pulse": {
          "0%, 100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in-right": {
          "0%": { opacity: "0", transform: "translateX(20px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
      },
      boxShadow: {
        glass:
          "inset 0 1px 0 rgba(255,255,255,0.35), inset 0 -1px 0 rgba(255,255,255,0.05), 0 8px 32px rgba(0,0,0,0.35)",
        "glass-sm":
          "inset 0 1px 0 rgba(255,255,255,0.2), 0 4px 16px rgba(0,0,0,0.25)",
        glow: "0 0 20px rgba(124,92,255,0.3), 0 0 40px rgba(0,212,255,0.15)",
      },
    },
  },
  plugins: [],
};

export default config;
