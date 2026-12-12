import { pathToFileURL } from "node:url";
import { UserRole } from "@prisma/client";
import { ProvisionCliConfig, runProvisionCli } from "./lib/provision-user";

export const DELIVERY_PROVISION_CONFIG: ProvisionCliConfig = {
  role: UserRole.DELIVERY_PARTNER,
  minPasswordLength: 10,
  passwordLabel: "Delivery partner password",
  defaultPasswordEnv: "DELIVERY_PROVISION_PASSWORD",
  usageExample:
    'npm run staff:provision-delivery -- --email delivery.ops@mediserve.local --name "Courier Partner"',
  source: "scripts/provision-delivery-partner.ts",
  eventName: "delivery_partner_provisioned",
  auditAction: "STAFF_DELIVERY_PROVISIONED_CLI",
  title: "Delivery Partner",
};

const isDirectExecution =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  void runProvisionCli(DELIVERY_PROVISION_CONFIG);
}
