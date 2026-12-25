import 'server-only'

/**
 * Email delivery is not connected to any provider yet. In development the
 * message is logged and `delivered: false` lets the caller show the code on
 * screen instead. In production this refuses until a provider is added here.
 */
export async function sendEmail(to: string, subject: string, text: string): Promise<{ delivered: boolean }> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Chưa cấu hình dịch vụ gửi email.')
  }
  console.info(`[email] to ${to}: ${subject}\n${text}`)
  return { delivered: false }
}
