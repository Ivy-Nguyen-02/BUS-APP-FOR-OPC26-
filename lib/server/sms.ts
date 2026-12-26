import 'server-only'

/** False where no message can be sent, so that nobody waits for one. */
export const canSendSms = process.env.NODE_ENV !== 'production'

/**
 * SMS delivery is not connected to any provider yet. In development the message
 * is logged and `delivered: false` lets the caller show the code on screen.
 * In production this refuses until a provider (e.g. an SMS brandname service) is added here.
 */
export async function sendSms(phone: string, text: string): Promise<{ delivered: boolean }> {
  if (!canSendSms) throw new Error('Chưa cấu hình dịch vụ gửi SMS.')
  console.info(`[sms] to ${phone}: ${text}`)
  return { delivered: false }
}
