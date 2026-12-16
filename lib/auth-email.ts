import "server-only";
import type { AuthSettings } from "./auth-config";

export interface AuthEmailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Delivers an auth email through Resend in production. Outside production the
 * message (including its one-time link) is written to the server log so local
 * verification and password-reset flows work without an email provider or
 * account. Never log auth links in production.
 */
export async function sendAuthEmail(
  settings: AuthSettings,
  message: AuthEmailMessage
): Promise<void> {
  if (settings.resendApiKey) {
    if (!settings.emailFrom) {
      throw new Error("AUTH_EMAIL_FROM is required when RESEND_API_KEY is set.");
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: settings.emailFrom,
        to: message.to,
        subject: message.subject,
        text: message.text,
      }),
    });

    if (!response.ok) {
      throw new Error(`Auth email provider returned ${response.status}.`);
    }
    return;
  }

  if (!settings.logAuthEmails) {
    throw new Error(
      "AUTH_EMAIL_FROM and RESEND_API_KEY are required to send auth email."
    );
  }

  console.info(
    `[auth email:dev] to=${message.to} subject=${message.subject}\n${message.text}`
  );
}
