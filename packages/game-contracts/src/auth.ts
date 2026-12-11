import { z } from 'zod';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EmailSchema = z.string().min(3).max(254).regex(EMAIL_PATTERN);
export const PasswordSchema = z.string().min(8).max(128);

export const RegisterCommandSchema = z
  .object({
    email: EmailSchema,
    password: PasswordSchema,
  })
  .strict();

export type RegisterCommand = z.infer<typeof RegisterCommandSchema>;

export const LoginCommandSchema = z
  .object({
    email: EmailSchema,
    password: PasswordSchema,
  })
  .strict();

export type LoginCommand = z.infer<typeof LoginCommandSchema>;

export const RefreshCommandSchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .strict();

export type RefreshCommand = z.infer<typeof RefreshCommandSchema>;

export const RecoverCommandSchema = z
  .object({
    email: EmailSchema,
  })
  .strict();

export type RecoverCommand = z.infer<typeof RecoverCommandSchema>;

export const UpdatePasswordCommandSchema = z
  .object({
    password: PasswordSchema,
  })
  .strict();

export type UpdatePasswordCommand = z.infer<typeof UpdatePasswordCommandSchema>;

export const AuthSessionSchema = z
  .object({
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1).optional(),
    tokenType: z.literal('Bearer'),
    expiresInSeconds: z.number().int().positive(),
  })
  .strict();

export type AuthSession = z.infer<typeof AuthSessionSchema>;
