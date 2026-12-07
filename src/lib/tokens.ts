export const designTokens = {
  colors: {
    canvas: "#F8FAF9",
    surface: "#FFFFFF",
    subtle: "#F1F5F3",
    mint50: "#ECFDF5",
    mint100: "#D1FAE5",
    emerald600: "#059669",
    emerald700: "#047857",
    emerald900: "#064E3B",
    ink900: "#0F172A",
    ink600: "#475569",
    ink400: "#94A3B8",
    border: "#E2E8F0",
  },
  motion: {
    spring: { type: "spring" as const, stiffness: 320, damping: 30, mass: 0.8 },
    easeOut: [0.22, 1, 0.36, 1] as const,
  },
} as const;
