import nodemailer from "nodemailer";

function readSmtpConfiguration(env) {
  const host = env.SMTP_HOST?.trim();
  const port = Number(env.SMTP_PORT || 465);
  const secure = env.SMTP_SECURE === "true";
  const from = env.EMAIL_FROM?.trim();
  const publicAppUrl = env.PUBLIC_APP_URL?.trim();

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !from || !publicAppUrl) {
    throw new Error("Password recovery email is not configured.");
  }

  let baseUrl;
  try {
    baseUrl = new URL(publicAppUrl);
  } catch {
    throw new Error("Password recovery email is not configured.");
  }

  if (
    !["http:", "https:"].includes(baseUrl.protocol) ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash ||
    (env.NODE_ENV === "production" && baseUrl.protocol !== "https:")
  ) {
    throw new Error("Password recovery email is not configured.");
  }

  if (env.NODE_ENV === "production" && !secure && port !== 587) {
    throw new Error("Password recovery email requires a TLS SMTP transport.");
  }

  return { host, port, secure, from, baseUrl };
}

export function createPasswordResetUrl(publicAppUrl, token) {
  const baseUrl = new URL(publicAppUrl);
  if (!baseUrl.hostname || !["http:", "https:"].includes(baseUrl.protocol)) {
    throw new Error("A trusted public application URL is required.");
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("A valid password reset token is required.");
  }

  const resetUrl = new URL("/reset-password", baseUrl);
  resetUrl.hash = new URLSearchParams({ token }).toString();
  return resetUrl.toString();
}

export function createPasswordResetEmailSender({
  env = process.env,
  createTransport = nodemailer.createTransport,
} = {}) {
  let transporter;
  let transporterKey;

  return async function sendPasswordResetEmail({ to, token }) {
    if (typeof to !== "string" || !to || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new Error("Password recovery email is not configured.");
    }

    const config = readSmtpConfiguration(env);
    if (!env.SMTP_USER || !env.SMTP_PASSWORD) {
      throw new Error("Password recovery email is not configured.");
    }

    const key = [config.host, config.port, config.secure, env.SMTP_USER, env.SMTP_PASSWORD].join("\u0000");
    if (!transporter || key !== transporterKey) {
      transporter = createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        requireTLS: env.NODE_ENV === "production" && !config.secure,
        tls: { minVersion: "TLSv1.2" },
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
      });
      transporterKey = key;
    }

    const resetUrl = createPasswordResetUrl(config.baseUrl.toString(), token);
    await transporter.sendMail({
      from: config.from,
      to,
      subject: "Reset your FuturePath password",
      text: [
        "We received a request to reset your FuturePath password.",
        "",
        `Reset your password within 15 minutes: ${resetUrl}`,
        "",
        "If you did not request this, you can ignore this email. Your password will not change.",
      ].join("\n"),
      html: `<!doctype html><html><body style="margin:0;background:#f0f7f4;font-family:Arial,sans-serif;color:#14231d"><main style="max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #dce8e2;border-radius:16px"><h1 style="margin-top:0;color:#075c36">Reset your FuturePath password</h1><p>We received a request to reset the password for your FuturePath account.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#075c36;color:#fff;text-decoration:none;font-weight:bold">Reset password</a></p><p>This link expires in 15 minutes and can be used once.</p><p>If you did not request this, ignore this email. Your password will not change.</p></main></body></html>`,
    });
  };
}

export const sendPasswordResetEmail = createPasswordResetEmailSender();
