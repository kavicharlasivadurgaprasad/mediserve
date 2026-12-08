export const designTokens = {
  colors: {
    midnightNavy: "#080D19",
    deepNavy: "#14243D",
    sapphire600: "#2563EB",
    sapphire700: "#1D4ED8",
    iceBlue: "#7DD3FC",
    iceWash: "#DFF4FF",
    mistCanvas: "#EEF4F8",
    cloudWhite: "#F8FAFC",
    surface: "#FFFFFF",
    ink900: "#0F172A",
    ink600: "#475569",
    ink400: "#94A3B8",
    border: "#DCE6F2",
  },
  motion: {
    spring: { type: "spring" as const, stiffness: 320, damping: 28, mass: 0.8 },
    easeOut: [0.22, 1, 0.36, 1] as const,
  },
} as const;
