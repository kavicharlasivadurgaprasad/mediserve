export interface CategoryTheme {
  slug: string;
  imageUrl: string;
  gradientBg: string;
  cardSurface: string;
  ringColor: string;
  accentText: string;
  accentBg: string;
  glowHex: string;
}

const FALLBACK_THEME: CategoryTheme = {
  slug: "general-healthcare",
  imageUrl: "/images/categories/general-healthcare.webp",
  gradientBg: "from-[#EDF6FF] via-[#DCEEFF] to-[#CEE6FD]",
  cardSurface: "bg-[#F4F9FF]",
  ringColor: "border-[#BFDBFE]",
  accentText: "text-[#0369A1]",
  accentBg: "bg-[#E0F2FE]",
  glowHex: "#7DD3FC",
};

const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  "general-healthcare": FALLBACK_THEME,
  "vitamins-supplements": {
    slug: "vitamins-supplements",
    imageUrl: "/images/categories/vitamins-supplements.webp",
    gradientBg: "from-[#FFF5EC] via-[#FDE6D4] to-[#FAD8BE]",
    cardSurface: "bg-[#FFF9F4]",
    ringColor: "border-[#FED7AA]",
    accentText: "text-[#C2410C]",
    accentBg: "bg-[#FFEDD5]",
    glowHex: "#FDBA74",
  },
  "personal-care": {
    slug: "personal-care",
    imageUrl: "/images/categories/personal-care.webp",
    gradientBg: "from-[#ECFBF5] via-[#D4F2E7] to-[#C0E9DA]",
    cardSurface: "bg-[#F3FCF8]",
    ringColor: "border-[#A7F3D0]",
    accentText: "text-[#0F766E]",
    accentBg: "bg-[#CCFBF1]",
    glowHex: "#5EEAD4",
  },
  "skin-care": {
    slug: "skin-care",
    imageUrl: "/images/categories/skin-care.webp",
    gradientBg: "from-[#F6F2FE] via-[#EAE1FB] to-[#DDD0F7]",
    cardSurface: "bg-[#FBF9FF]",
    ringColor: "border-[#DDD6FE]",
    accentText: "text-[#6D28D9]",
    accentBg: "bg-[#EDE9FE]",
    glowHex: "#C4B5FD",
  },
  "health-devices": {
    slug: "health-devices",
    imageUrl: "/images/categories/health-devices.webp",
    gradientBg: "from-[#F0F5FA] via-[#DEE8F4] to-[#CDDCEC]",
    cardSurface: "bg-[#F6F9FD]",
    ringColor: "border-[#CBD5E1]",
    accentText: "text-[#1E40AF]",
    accentBg: "bg-[#DBEAFE]",
    glowHex: "#93C5FD",
  },
  "first-aid": {
    slug: "first-aid",
    imageUrl: "/images/categories/first-aid.webp",
    gradientBg: "from-[#F5F7EF] via-[#E6ECD9] to-[#D8E1C5]",
    cardSurface: "bg-[#F9FAF5]",
    ringColor: "border-[#D9E2C7]",
    accentText: "text-[#0F766E]",
    accentBg: "bg-[#E6F4EE]",
    glowHex: "#99F6E4",
  },
  "cardiac-diabetes-care": {
    slug: "cardiac-diabetes-care",
    imageUrl: "/images/categories/cardiac-diabetes-care.webp",
    gradientBg: "from-[#FEF2F3] via-[#FADEE1] to-[#F5CACE]",
    cardSurface: "bg-[#FFF7F8]",
    ringColor: "border-[#FECDD3]",
    accentText: "text-[#BE123C]",
    accentBg: "bg-[#FFE4E6]",
    glowHex: "#FDA4AF",
  },
  "respiratory-eye-care": {
    slug: "respiratory-eye-care",
    imageUrl: "/images/categories/respiratory-eye-care.webp",
    gradientBg: "from-[#ECFAFC] via-[#D3F0F5] to-[#BDE7EE]",
    cardSurface: "bg-[#F3FCFE]",
    ringColor: "border-[#A5F3FC]",
    accentText: "text-[#0E7490]",
    accentBg: "bg-[#CFFAFE]",
    glowHex: "#67E8F9",
  },
};

export function getCategoryTheme(categorySlug?: string | null): CategoryTheme {
  if (!categorySlug) return FALLBACK_THEME;
  return CATEGORY_THEMES[categorySlug] ?? FALLBACK_THEME;
}
