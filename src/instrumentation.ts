export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    // Fail closed at production Node.js startup if TRUST_PROXY / ALLOWED_HOSTS / secrets are invalid
    const { getEnv } = await import("@/lib/env");
    getEnv();
  }
}
