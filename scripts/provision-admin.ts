import { pathToFileURL } from "node:url";
import { UserRole } from "@prisma/client";
import { ProvisionCliConfig, runProvisionCli } from "./lib/provision-user";

export const ADMIN_PROVISION_CONFIG: ProvisionCliConfig = {
  role: UserRole.ADMIN,
  minPasswordLength: 12,
  passwordLabel: "Administrator password",
  defaultPasswordEnv: "ADMIN_PROVISION_PASSWORD",
  usageExample:
    'npm run staff:provision-admin -- --email admin.ops@mediserve.local --name "Platform Admin"',
  source: "scripts/provision-admin.ts",
  eventName: "admin_provisioned",
  auditAction: "STAFF_ADMIN_PROVISIONED_CLI",
  title: "Administrator",
};

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  void runProvisionCli(ADMIN_PROVISION_CONFIG);
}
