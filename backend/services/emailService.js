const nodemailer = require('nodemailer');

function requiredSmtpConfig() {
  const { SMTP_HOST, SMTP_PORT, SMTP_FROM } = process.env;
  const port = Number(SMTP_PORT || 587);
  if (!SMTP_HOST || !Number.isInteger(port) || port < 1 || port > 65535 || !SMTP_FROM) {
    throw new Error('SMTP_HOST, a valid SMTP_PORT, and SMTP_FROM must be configured to send verification emails.');
  }
  if (Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASS)) {
    throw new Error('Configure both SMTP_USER and SMTP_PASS, or leave both unset for an unauthenticated SMTP relay.');
  }
  return {
    host: SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    from: SMTP_FROM
  };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

async function sendVerificationEmail({ email, fullName, verificationUrl }) {
  const config = requiredSmtpConfig();
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth
  });
  const safeName = escapeHtml(fullName);
  const safeUrl = escapeHtml(verificationUrl);
  await transporter.sendMail({
    from: config.from,
    to: email,
    subject: 'Verify your Youth Opportunity Portal email',
    text: `Hello ${fullName},\n\nVerify your email address within one hour by opening this link:\n${verificationUrl}\n\nIf you did not create this account, you can ignore this message.`,
    html: `<p>Hello ${safeName},</p><p>Verify your email address within one hour by opening the link below:</p><p><a href="${safeUrl}">Verify my email address</a></p><p>If you did not create this account, you can ignore this message.</p>`
  });
}

module.exports = { sendVerificationEmail };
