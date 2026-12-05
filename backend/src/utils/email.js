const env = require('../config/env');

async function sendEmail({ to, subject, html, text }) {
  const apiKey = env.email?.resendApiKey;
  if (!apiKey) {
    return { sent: false, reason: 'RESEND_API_KEY not configured' };
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.email.fromEmail,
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
  return { sent: true, id: data.id || null };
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
      console.info(`[AUTH OTP] Password reset OTP for ${to}: ${otp} (set RESEND_API_KEY in backend/.env to send via email)`);
    }
    return res;
  } catch (err) {
    console.error(`[AUTH OTP] Failed to send email to ${to}:`, err.message);
    if (env.nodeEnv === 'production') {
      throw err;
    }
    console.info(`[AUTH OTP] Dev fallback OTP for ${to}: ${otp}`);
    return { sent: false, reason: err.message };
  }
}

module.exports = { sendOtp, sendEmail };
