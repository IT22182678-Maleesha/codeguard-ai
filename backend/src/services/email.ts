import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: false,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
    })
  : null;

async function send(to: string, subject: string, text: string, link: string): Promise<boolean> {
  if (!transport) return false;
  await transport.sendMail({
    from: env.EMAIL_FROM,
    to,
    subject,
    text: `${text}\n\n${link}\n\nIf you did not request this, you can ignore this message.`,
    html: `<p>${text}</p><p><a href="${link}">Continue to CodeGuard AI</a></p><p>If you did not request this, you can ignore this message.</p>`,
  });
  return true;
}

export const emailService = {
  sendVerification: (to: string, token: string) => {
    const link = `${env.FRONTEND_URL}/verify-email?token=${encodeURIComponent(token)}`;
    return send(to, "Verify your CodeGuard AI email", "Verify your email address to finish setting up your account.", link);
  },
  sendPasswordReset: (to: string, token: string) => {
    const link = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;
    return send(to, "Reset your CodeGuard AI password", "Use this link to choose a new password.", link);
  },
  sendWorkspaceInvitation: (to: string, inviteUrl: string) => send(to, "CodeGuard AI workspace invitation", "You were invited to join a CodeGuard AI workspace. Sign in with this email address to accept the invitation.", inviteUrl),
};
