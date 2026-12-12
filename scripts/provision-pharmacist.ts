import { pathToFileURL } from "node:url";
import { UserRole } from "@prisma/client";
import { ProvisionCliConfig, runProvisionCli } from "./lib/provision-user";

export const PHARMACIST_PROVISION_CONFIG: ProvisionCliConfig = {
  role: UserRole.PHARMACIST,
  minPasswordLength: 10,
  passwordLabel: "Pharmacist password",
  defaultPasswordEnv: "PHARMACIST_PROVISION_PASSWORD",
  usageExample:
    'npm run staff:provision-pharmacist -- --email pharmacist.name@mediserve.local --name "Dr. Staff Name"',
  source: "scripts/provision-pharmacist.ts",
  eventName: "pharmacist_provisioned",
  auditAction: "STAFF_PHARMACIST_PROVISIONED_CLI",
  title: "Pharmacist",
};

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  void runProvisionCli(PHARMACIST_PROVISION_CONFIG);
}
