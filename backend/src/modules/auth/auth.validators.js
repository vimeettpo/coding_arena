const { z } = require('zod');

// At least 8 characters
const passwordRule = z
  .string()
  .min(8, 'Password must be at least 8 characters.');

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters.').max(120),
  email: z.string().email('Please enter a valid email address.'),
  password: passwordRule,
  role: z.enum(['STUDENT', 'TRAINER']).optional().default('STUDENT'),
  college: z.string().optional().nullable(),
  username: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().min(1, 'Email or username is required.'),
  password: z.string().min(1, 'Password is required.'),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  code: z.string().optional().default(''),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
});

const verifyResetOtpSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  code: z.string().trim().regex(/^\d{6}$/, 'Please enter the 6-digit OTP.'),
});

const resetPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  code: z.string().trim().regex(/^\d{6}$/, 'Please enter the 6-digit OTP.'),
  newPassword: passwordRule.max(72, 'Password must be 72 characters or fewer.'),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required.'),
});

module.exports = {
  registerSchema,
  loginSchema,
  verifyOtpSchema,
  forgotPasswordSchema,
  verifyResetOtpSchema,
  resetPasswordSchema,
  refreshTokenSchema,
};
