export type PortalKind = "patient" | "employee";
export type EmployeeWorkspace = "admin" | "pharmacist" | "delivery";
export type AuthWorkspace = "patient" | EmployeeWorkspace;
export type KnownRole = "CUSTOMER" | "ADMIN" | "PHARMACIST" | "DELIVERY_PARTNER";

export interface WorkspaceMetadata {
  key: AuthWorkspace;
  portal: PortalKind;
  requiredRole: KnownRole;
  defaultHome: string;
  badge: string;
  title: string;
  subtitle: string;
  shortTitle: string;
  description: string;
  highlights: string[];
  allowPublicRegistration: boolean;
}

export const WORKSPACE_CONFIG: Record<AuthWorkspace, WorkspaceMetadata> = {
  patient: {
    key: "patient",
    portal: "patient",
    requiredRole: "CUSTOMER",
    defaultHome: "/shop",
    badge: "Patient Portal",
    title: "Welcome back to MediServe.",
    subtitle:
      "Sign in to browse verified medicines, upload prescriptions, manage addresses, and track doorstep deliveries.",
    shortTitle: "Patient",
    description: "Medicine shopping, prescription management, and customer order tracking.",
    highlights: [
      "Browse verified medicines & healthcare essentials",
      "Upload prescriptions privately for pharmacist approval",
      "Track live Cash-on-Delivery orders & OTP verification",
    ],
    allowPublicRegistration: true,
  },
  admin: {
    key: "admin",
    portal: "employee",
    requiredRole: "ADMIN",
    defaultHome: "/admin",
    badge: "Administrator Workspace",
    title: "Platform Operations Control.",
    subtitle:
      "Sign in with your administrator credentials to manage staff provisioning, catalogue inventory, dispatch assignments, and COD reconciliation.",
    shortTitle: "Administrator",
    description:
      "Platform administration, staff provisioning, inventory governance, and COD reconciliation.",
    highlights: [
      "User & staff directory governance with strict RBAC",
      "Catalogue, FEFO batch inventory & dispatch oversight",
      "COD collections & delivery settlement reconciliation",
    ],
    allowPublicRegistration: false,
  },
  pharmacist: {
    key: "pharmacist",
    portal: "employee",
    requiredRole: "PHARMACIST",
    defaultHome: "/pharmacist",
    badge: "Pharmacist Workspace",
    title: "Clinical Verification Desk.",
    subtitle:
      "Sign in to review patient prescriptions, enforce medicine-level approvals, monitor stock batches, and prepare orders for dispatch.",
    shortTitle: "Pharmacist",
    description:
      "Prescription verification, medicine preparation, inventory monitoring, and pharmacy fulfillment.",
    highlights: [
      "Private prescription document review & medicine approval",
      "Enforce dosage quantities & validity windows before payment/COD",
      "Pack confirmed orders & hand off ready-for-dispatch parcels",
    ],
    allowPublicRegistration: false,
  },
  delivery: {
    key: "delivery",
    portal: "employee",
    requiredRole: "DELIVERY_PARTNER",
    defaultHome: "/delivery",
    badge: "Delivery Partner Workspace",
    title: "Doorstep Fulfillment Portal.",
    subtitle:
      "Sign in to manage assigned deliveries, pick up packed prescriptions, verify customer delivery PIN/OTP, and record COD collections.",
    shortTitle: "Delivery Partner",
    description:
      "Assigned deliveries, order pickup, delivery tracking, OTP verification, and COD collection.",
    highlights: [
      "View dispatch assignments & pharmacy pickup queue",
      "Cryptographic customer OTP confirmation at doorstep",
      "Track COD cash collections & settlement status",
    ],
    allowPublicRegistration: false,
  },
};

export function normalizeWorkspaceParam(value: unknown): AuthWorkspace | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (
    trimmed === "patient" ||
    trimmed === "admin" ||
    trimmed === "pharmacist" ||
    trimmed === "delivery"
  ) {
    return trimmed;
  }
  return null;
}

export function inferWorkspaceFromCallbackUrl(
  callbackUrl: string | undefined
): AuthWorkspace | null {
  if (!callbackUrl) return null;
  if (callbackUrl === "/admin" || callbackUrl.startsWith("/admin/")) return "admin";
  if (callbackUrl === "/pharmacist" || callbackUrl.startsWith("/pharmacist/")) return "pharmacist";
  if (callbackUrl === "/delivery" || callbackUrl.startsWith("/delivery/")) return "delivery";
  return null;
}

export function resolveLoginWorkspace(params: {
  portal?: string;
  workspace?: string;
  callbackUrl?: string;
}): AuthWorkspace | undefined {
  const explicitWorkspace = normalizeWorkspaceParam(params.workspace);
  if (explicitWorkspace) {
    return explicitWorkspace;
  }
  if (params.portal?.trim().toLowerCase() === "patient") {
    return "patient";
  }
  const inferred = inferWorkspaceFromCallbackUrl(params.callbackUrl);
  if (inferred) {
    return inferred;
  }
  return undefined;
}

export function isRoleAllowedForWorkspace(role: string, workspace: AuthWorkspace): boolean {
  return WORKSPACE_CONFIG[workspace].requiredRole === role;
}

export function getWorkspaceDisplayName(workspace: AuthWorkspace): string {
  return WORKSPACE_CONFIG[workspace].badge;
}

export function sanitizeCallbackUrl(raw?: string | null): {
  url: string;
  hasExplicitCallback: boolean;
} {
  if (!raw || typeof raw !== "string") {
    return { url: "/shop", hasExplicitCallback: false };
  }
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    /[\r\n\t\0]/.test(raw)
  ) {
    return { url: "/shop", hasExplicitCallback: false };
  }
  try {
    const parsed = new URL(raw, "http://mediserve.local");
    if (parsed.origin !== "http://mediserve.local" || !parsed.pathname.startsWith("/")) {
      return { url: "/shop", hasExplicitCallback: false };
    }
    return { url: `${parsed.pathname}${parsed.search}`, hasExplicitCallback: true };
  } catch {
    return { url: "/shop", hasExplicitCallback: false };
  }
}
