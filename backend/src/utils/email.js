const nodemailer = require('nodemailer');
const env = require('../config/env');
const { AppError } = require('../common/errors');

let cachedTransporter = null;

function inferSmtpHost(user) {
  const lower = String(user || '').toLowerCase();
  if (lower.endsWith('@gmail.com') || lower.endsWith('@googlemail.com')) return 'smtp.gmail.com';
  if (lower.endsWith('@outlook.com') || lower.endsWith('@hotmail.com') || lower.endsWith('@live.com')) return 'smtp.office365.com';
  return '';
}

function getSmtpTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass } = env.email || {};
  const resolvedHost = smtpHost || inferSmtpHost(smtpUser);

  if (resolvedHost && smtpUser && smtpPass) {
    cachedTransporter = nodemailer.createTransport({
      host: resolvedHost,
      port: smtpPort || 587,
      secure: Boolean(smtpSecure),
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });
    return cachedTransporter;
  }

  // Allow unauthenticated local SMTP servers (e.g. MailHog / Mailpit) only for local hosts.
  const isLocalSmtp = /^(localhost|127\.0\.0\.1|mailhog|mailpit)$/i.test(smtpHost);
  if (smtpHost && isLocalSmtp) {
    cachedTransporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort || 1025,
      secure: Boolean(smtpSecure),
    });
    return cachedTransporter;
  }

  return null;
}

function formatFromAddress() {
  const raw = env.email?.fromEmail || 'CodeArena <no-reply@codearena.local>';
  return raw.includes('<') ? raw : `CodeArena <${raw}>`;
}

async function sendViaResend({ to, subject, html, text }) {
  const apiKey = env.email?.resendApiKey;
  if (!apiKey) return null;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: formatFromAddress(),
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Resend HTTP ${response.status}: ${errBody}`);
  }

  const data = await response.json().catch(() => ({}));
  return { sent: true, provider: 'resend', id: data.id || null };
}

async function sendEmail({ to, subject, html, text }) {
  const transporter = getSmtpTransporter();
  if (transporter) {
    const info = await transporter.sendMail({
      from: formatFromAddress(),
      to: Array.isArray(to) ? to.join(', ') : to,
      subject,
      text,
      html,
    });
    return { sent: true, provider: 'smtp', id: info.messageId || null };
  }

  const resendResult = await sendViaResend({ to, subject, html, text });
  if (resendResult) return resendResult;

  return { sent: false, reason: 'SMTP_USER/SMTP_PASS (or RESEND_API_KEY) not configured' };
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

async function sendOtp({ to, name, otp, expiryMinutes = 10 }) {
  const displayName = name || 'User';
  const safeName = escapeHtml(displayName);
  const subject = 'CodeArena Password Reset OTP';
  const text = `Hi ${displayName},\n\nYour CodeArena password reset OTP is: ${otp}\nThis code expires in ${expiryMinutes} minutes.\n\nIf you did not request a password reset, you can ignore this email.`;
  const html = `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px; background: #FFFFFF;">
      <h2 style="margin: 0 0 12px; color: #0F172A;">Reset your CodeArena password</h2>
      <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">Hi ${safeName}, use the 6-digit verification code below to reset your password:</p>
      <div style="padding: 16px; text-align: center; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px; margin-bottom: 16px;">
        <span style="font-family: monospace; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #B45309;">${otp}</span>
      </div>
      <p style="margin: 0; color: #64748B; font-size: 12px;">This OTP expires in ${expiryMinutes} minutes. If you did not request this, please ignore this email.</p>
    </div>
  `;

  try {
    const res = await sendEmail({ to, subject, html, text });
    if (!res.sent) {
      if (env.nodeEnv === 'production') {
        throw new AppError(500, 'Email service is not configured. Please configure SMTP settings.');
      }
      console.info(`[AUTH OTP] Password reset OTP for ${to}: ${otp} (configure SMTP_USER & SMTP_PASS in backend/.env to send real emails)`);
    }
    return res;
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error(`[AUTH OTP] SMTP/email delivery failed for ${to}:`, err.message);
    throw new AppError(502, `Failed to send OTP email: ${err.message}`);
  }
}

module.exports = { sendOtp, sendEmail };
