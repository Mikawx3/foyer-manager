import type { Context } from "hono";
import { assertHouseholdAccess, assertHouseholdAdmin, currentUserId } from "../lib/household-access.js";
import { withoutEmail } from "../lib/mappers.js";
import { parseOrThrow } from "../lib/validation.js";
import { tenantService, type TenantService } from "../services/tenant.service.js";
import {
  createTenantSchema,
  listTenantsQuerySchema,
  tenantIdParamSchema,
} from "../validators/tenant.validator.js";

export class TenantController {
  constructor(private readonly service: TenantService = tenantService) {}

  list = async (c: Context) => {
    const query = parseOrThrow(listTenantsQuerySchema, c.req.query());
    const role = assertHouseholdAccess(c, query.householdId);
    const tenants = await this.service.listByHousehold(
      query.householdId,
      { includeArchived: query.includeArchived },
      currentUserId(c),
    );
    return c.json(role === "guest" ? tenants.map(withoutEmail) : tenants, 200);
  };

  get = async (c: Context) => {
    const { id } = parseOrThrow(tenantIdParamSchema, c.req.param());
    const tenant = await this.service.getById(id, currentUserId(c));
    const role = assertHouseholdAccess(c, tenant.householdId);
    return c.json(role === "guest" ? withoutEmail(tenant) : tenant, 200);
  };

  create = async (c: Context) => {
    const body = parseOrThrow(createTenantSchema, await c.req.json());
    assertHouseholdAdmin(c, body.householdId);
    const tenant = await this.service.create(body);
    return c.json(tenant, 201);
  };

  remove = async (c: Context) => {
    const { id } = parseOrThrow(tenantIdParamSchema, c.req.param());
    const tenant = await this.service.getById(id);
    assertHouseholdAdmin(c, tenant.householdId);
    const removed = await this.service.delete(id);
    return c.json(removed, 200);
  };
}

export const tenantController = new TenantController();
