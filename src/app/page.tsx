import { LandingExperience } from "@/components/landing/landing-experience";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ fallback?: string }>;
}) {
  const resolved = await searchParams;
  const forceFallback = resolved.fallback === "1";

  return <LandingExperience forceFallback={forceFallback} />;
}
