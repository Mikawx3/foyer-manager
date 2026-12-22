import { Hono } from "hono";
import { defaultSplitController } from "../controllers/default-split.controller.js";
import { householdController } from "../controllers/household.controller.js";
import { recurringExpenseController } from "../controllers/recurring-expense.controller.js";
import { settlementController } from "../controllers/settlement.controller.js";
import { bankRoutes } from "./bank.routes.js";
import { expenseStatsRoutes } from "./expense-stats.routes.js";
import { incomeRoutes } from "./income.routes.js";

export const householdRoutes = new Hono();

householdRoutes.get("/", householdController.list);
householdRoutes.post("/", householdController.create);
householdRoutes.get("/:id/access", householdController.listAccess);
householdRoutes.delete("/:id/access/:userId", householdController.removeAccess);
householdRoutes.get("/:id/invites", householdController.listInvites);
householdRoutes.post("/:id/invites", householdController.createInvite);
householdRoutes.delete("/:id/invites/:inviteId", householdController.cancelInvite);
householdRoutes.post("/:id/guest-account", householdController.upgradeGuest);
householdRoutes.post("/:id/tenants", householdController.createTenant);
householdRoutes.post("/:id/tenants/:tenantId/claim", householdController.claimTenant);
householdRoutes.get("/:id/tenants", householdController.listTenants);
householdRoutes.patch("/:id/tenants/:tenantId", householdController.updateTenant);
householdRoutes.get("/:id/tenants/:tenantId/removal-preview", householdController.previewRemoveTenant);
householdRoutes.delete("/:id/tenants/:tenantId", householdController.removeTenant);
householdRoutes.get("/:id/default-splits/resolve", defaultSplitController.resolve);
householdRoutes.get("/:id/default-splits", defaultSplitController.getRules);
householdRoutes.put("/:id/default-splits", defaultSplitController.setRules);
householdRoutes.delete("/:id/default-splits", defaultSplitController.deleteCategoryRules);
householdRoutes.get("/:id/recurring-expenses", recurringExpenseController.list);
householdRoutes.post("/:id/recurring-expenses", recurringExpenseController.create);
householdRoutes.patch("/:id/recurring-expenses/:recurringId", recurringExpenseController.update);
householdRoutes.delete("/:id/recurring-expenses/:recurringId", recurringExpenseController.remove);
householdRoutes.post(
  "/:id/recurring-expenses/:recurringId/generate",
  recurringExpenseController.generate,
);
householdRoutes.get("/:id/settlements", settlementController.list);
householdRoutes.post("/:id/settlements", settlementController.create);
householdRoutes.delete("/:id/settlements/:settlementId", settlementController.remove);
householdRoutes.route("/:id/incomes", incomeRoutes);
householdRoutes.route("/:id/expenses", expenseStatsRoutes);
householdRoutes.route("/:id/bank", bankRoutes);
householdRoutes.get("/:id/deletion-preview", householdController.getDeletionPreview);
householdRoutes.get("/:id/balances", householdController.getBalances);
householdRoutes.patch("/:id", householdController.update);
householdRoutes.get("/:id", householdController.get);
householdRoutes.delete("/:id", householdController.remove);
