import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(128),
  householdName: z.string().trim().min(1).max(255),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(1024),
});

export const googleAuthSchema = z.object({
  idToken: z.string().trim().min(1).max(8192),
  householdName: z.string().trim().min(1).max(255).optional(),
  confirmExistingAccount: z.boolean().optional(),
});

export const guestStartSchema = z.object({}).strict();

export const signupStartedSchema = z.object({}).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleAuthInput = z.infer<typeof googleAuthSchema>;
