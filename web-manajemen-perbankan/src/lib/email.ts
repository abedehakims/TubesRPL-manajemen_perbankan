import nodemailer from "nodemailer"

type OutboundEmail = {
  to: string
  subject: string
  text: string
}

export function isOutboundEmailConfigured() {
  return Boolean(
    process.env.EMAIL_USER?.trim() &&
    process.env.EMAIL_APP_PASSWORD?.trim() &&
    process.env.EMAIL_FROM?.trim(),
  )
}

export async function sendOutboundEmail(email: OutboundEmail) {
  const user = process.env.EMAIL_USER?.trim()
  const appPassword = process.env.EMAIL_APP_PASSWORD?.replace(/\s+/g, "")
  const from = process.env.EMAIL_FROM?.trim()
  if (!user || !appPassword || !from) return { sent: false }

  try {
    const transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user, pass: appPassword },
      connectionTimeout: 7_000,
      greetingTimeout: 7_000,
      socketTimeout: 10_000,
    })

    await transporter.sendMail({
      from,
      to: email.to,
      subject: email.subject,
      text: email.text,
    })
    return { sent: true }
  } catch (error) {
    const details = error as Error & { code?: string; responseCode?: number }
    const safeMessage = (details.message || "SMTP delivery failed.")
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
      .slice(0, 240)
    console.error(
      "Gmail SMTP delivery failed:",
      details.code || "SMTP_ERROR",
      details.responseCode || "",
      safeMessage,
    )
    return { sent: false, reason: details.code || "SMTP_ERROR" }
  }
}
