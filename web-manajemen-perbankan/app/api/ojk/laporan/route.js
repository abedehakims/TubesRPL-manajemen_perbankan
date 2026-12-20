import prisma from "../../../../src/lib/prisma"
import { getSession, ROLES } from "../../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"

export async function GET(request) {
    try {
        const session = await getSession(request, ROLES.ADMIN)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.ADMIN) {
            return NextResponse.json({ success: false, message: "Portal ini khusus administrator pengawasan." }, { status: 403 })
        }

        const [reports, unreadNotifications] = await Promise.all([
            prisma.laporan.findMany({
                include: {
                    manager: { select: { username: true, email: true } },
                    _count: { select: { items: true } },
                },
                orderBy: { createdAt: "desc" },
                take: 100,
            }),
            prisma.notifikasi.count({
                where: {
                    rolePenerima: ROLES.ADMIN,
                    dibacaAt: null,
                    OR: [{ userId: null }, { userId: session.user.id }],
                },
            }),
        ])

        return NextResponse.json({ success: true, data: { reports, unreadNotifications } })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memuat portal pengawasan:", error)
        return NextResponse.json({ success: false, message: "Portal pengawasan tidak dapat dimuat." }, { status: 500 })
    }
}
