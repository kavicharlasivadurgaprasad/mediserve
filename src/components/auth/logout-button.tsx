"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCartStore } from "@/stores/cart-store";

export function LogoutButton({
  variant = "outline",
  className,
}: {
  variant?: "default" | "outline" | "ghost";
  className?: string;
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = React.useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      useCartStore.getState().resetCustomerState();
      await signOut({ redirect: false });
      router.replace("/login");
    } catch {
      setSigningOut(false);
    }
  };

  return (
    <Button
      type="button"
      variant={variant}
      onClick={handleSignOut}
      disabled={signingOut}
      className={className}
    >
      {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
      <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
    </Button>
  );
}
