import type { Env } from "./types";

export interface InviteEmailInput {
  to: string;
  fullName: string;
  institutionName: string;
  inviteCode: string;
  role: "learner" | "tutor";
}

export interface InviteEmailResult {
  sent: boolean;
  skipped?: boolean;
  error?: string;
}

function siteUrl(env: Env): string {
  return (env.SITE_URL || "https://ielts.e-teach.uk").replace(/\/+$/, "");
}

export function inviteLink(env: Env, email: string, inviteCode: string): string {
  const params = new URLSearchParams({
    invite: "1",
    email,
    code: inviteCode,
  });
  return `${siteUrl(env)}/?${params.toString()}`;
}

export async function sendInviteEmail(env: Env, input: InviteEmailInput): Promise<InviteEmailResult> {
  if (!env.RESEND_API_KEY) {
    return {
      sent: false,
      skipped: true,
      error: "Email is not configured. Copy the invite code and send it to the person yourself.",
    };
  }

  const link = inviteLink(env, input.to, input.inviteCode);
  const roleLabel = input.role === "tutor" ? "tutor" : "learner";
  const subject = `Your IELTS With Us ${roleLabel} invitation`;
  const text = [
    `Hello ${input.fullName},`,
    "",
    `${input.institutionName} has invited you to IELTS With Us as a ${roleLabel}.`,
    "",
    "Open this link to choose your IELTS With Us password:",
    link,
    "",
    `If the link does not work, go to ${siteUrl(env)} and use this invite code with your email address:`,
    input.inviteCode,
    "",
    "You will also receive a separate email from TeachMeNow so you can choose a password for the lessons site.",
    "The two sites use separate passwords.",
  ].join("\n");

  const html = `
    <p>Hello ${escapeHtml(input.fullName)},</p>
    <p>${escapeHtml(input.institutionName)} has invited you to IELTS With Us as a ${roleLabel}.</p>
    <p><a href="${escapeHtml(link)}">Choose your IELTS With Us password</a></p>
    <p>If the link does not work, open ${escapeHtml(siteUrl(env))} and use this invite code with your email address:</p>
    <p><strong>${escapeHtml(input.inviteCode)}</strong></p>
    <p>You will also receive a separate email from TeachMeNow so you can choose a password for the lessons site. The two sites use separate passwords.</p>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.RESEND_FROM || "IELTS With Us <noreply@e-teach.uk>",
        to: [input.to],
        subject,
        text,
        html,
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      return { sent: false, error: `Invite email failed (${response.status}). ${detail}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Invite email failed." };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
