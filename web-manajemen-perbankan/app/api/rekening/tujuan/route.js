import prisma from "../../../../src/lib/prisma"
import { getSession, ROLES } from "../../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"

export async function GET(request) {
    try {
        const session = await getSession(request)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (![ROLES.CUSTOMER, ROLES.MANAGER].includes(session.user.role)) {
            return NextResponse.json({ success: false, message: "Akses ditolak." }, { status: 403 })
        }

        const rekening = await prisma.rekening.findMany({
            where: { status: "AKTIF" },
            select: {
                noRekening: true,
                nasabah: { select: { nama: true } },
            },
            orderBy: { noRekening: "asc" },
            take: 500,
        })
        return NextResponse.json({ success: true, data: rekening })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memuat rekening tujuan:", error)
        return NextResponse.json({ success: false, message: "Rekening tujuan tidak dapat dimuat." }, { status: 500 })
    }
}
