import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { Camera, GraduationCap, LogOut, ScanLine } from 'lucide-react'
import { logoutAdmin } from '@/app/quan-tri/actions'
import { ReviewButtons } from '@/components/admin/review-buttons'
import { getAdminSession } from '@/lib/admin-auth'
import { getDb } from '@/lib/db'
import { passengers, studentVerifications } from '@/lib/db/schema'

export const metadata: Metadata = { title: 'Quản trị – SmartBus' }

export default async function AdminPage() {
  const admin = await getAdminSession()
  if (!admin) redirect('/quan-tri/dang-nhap')

  const requests = await getDb()
    .select({
      id: studentVerifications.id,
      method: studentVerifications.method,
      school: studentVerifications.school,
      studentCode: studentVerifications.studentCode,
      photo: studentVerifications.photo,
      createdAt: studentVerifications.createdAt,
      fullName: passengers.fullName,
      phone: passengers.phone,
      cccdLinked: passengers.cccdHash,
    })
    .from(studentVerifications)
    .innerJoin(passengers, eq(passengers.id, studentVerifications.passengerId))
    .where(and(eq(studentVerifications.status, 'pending'), inArray(studentVerifications.method, ['photo', 'card_code'])))
    .orderBy(desc(studentVerifications.createdAt))

  return (
    <main className="min-h-dvh bg-muted/40">
      <header className="flex items-center justify-between border-b bg-white px-4 py-3">
        <div>
          <p className="font-extrabold">Quản trị SmartBus</p>
          <p className="text-xs text-muted-foreground">{admin.displayName}</p>
        </div>
        <form action={logoutAdmin}>
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted">
            <LogOut className="size-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </form>
      </header>

      <div className="mx-auto max-w-4xl p-4">
        <h1 className="mb-4 flex items-center gap-2 text-xl font-bold">
          <GraduationCap className="size-6" aria-hidden="true" />
          Yêu cầu xác thực sinh viên chờ duyệt ({requests.length})
        </h1>
        {requests.length === 0 && <p className="rounded-2xl border bg-white p-6 text-center text-muted-foreground">Không có yêu cầu nào.</p>}
        <ul className="grid gap-4 md:grid-cols-2">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{r.fullName}</p>
                  <p className="text-sm text-muted-foreground">
                    {r.phone} · {r.cccdLinked ? 'đã liên kết CCCD' : 'chưa liên kết CCCD'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                  {r.method === 'photo' ? <Camera className="size-3.5" aria-hidden="true" /> : <ScanLine className="size-3.5" aria-hidden="true" />}
                  {r.method === 'photo' ? 'Ảnh thẻ' : 'Mã trên thẻ'}
                </span>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Trường</dt>
                <dd className="font-semibold">{r.school}</dd>
                {r.studentCode && (
                  <>
                    <dt className="text-muted-foreground">{r.method === 'photo' ? 'MSSV' : 'Nội dung mã'}</dt>
                    <dd className="break-all font-mono">{r.studentCode}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">Gửi lúc</dt>
                <dd>{r.createdAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</dd>
              </dl>
              {r.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.photo} alt={`Ảnh thẻ sinh viên của ${r.fullName}`} className="max-h-72 rounded-xl border object-contain" />
              )}
              <ReviewButtons requestId={r.id} />
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
