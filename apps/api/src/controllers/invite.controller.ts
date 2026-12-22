import type { Context } from "hono";
import { UnauthorizedError } from "../errors/app.errors.js";
import { resolveBearerAccess } from "../lib/user-access.js";
import { parseOrThrow } from "../lib/validation.js";
import { inviteService, type InviteService } from "../services/invite.service.js";
import {
  acceptInviteSchema,
  inviteTokenParamSchema,
  registerInviteSchema,
} from "../validators/invite.validator.js";

export class InviteController {
  constructor(private readonly service: InviteService = inviteService) {}

  preview = async (c: Context) => {
    const { token } = parseOrThrow(inviteTokenParamSchema, c.req.param());
    const preview = await this.service.preview(token);
    return c.json(preview, 200);
  };

  accept = async (c: Context) => {
    const { token } = parseOrThrow(inviteTokenParamSchema, c.req.param());
    const body = parseOrThrow(acceptInviteSchema, await c.req.json());
    if (body.mode === "guest") {
      const result = await this.service.acceptAsGuest(
        token,
        body.tenantId,
        (await resolveBearerAccess(c.req.header("Authorization")))?.userId,
      );
      return c.json(result, 201);
    }

    const access = await resolveBearerAccess(c.req.header("Authorization"));
    if (!access) {
      throw new UnauthorizedError("Authentication required");
    }
    const result = await this.service.acceptAsMember(token, access.userId, body.tenantId);
    return c.json(result, 200);
  };

  register = async (c: Context) => {
    const { token } = parseOrThrow(inviteTokenParamSchema, c.req.param());
    const body = parseOrThrow(registerInviteSchema, await c.req.json());
    const result = await this.service.registerAndJoin(token, body);
    return c.json(result, 201);
  };
}

export const inviteController = new InviteController();
