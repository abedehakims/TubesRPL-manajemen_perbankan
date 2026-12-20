import prisma from "../../../src/lib/prisma"
import { getSession, ROLES } from "../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"
import { sendOutboundEmail } from "../../../src/lib/email"

export async function GET(request) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: "Akses kontak ditolak." }, { status: 403 })
        }

        const items = await prisma.kontakLog.findMany({
            where: { managerId: session.user.id },
            include: {
                nasabah: { select: { nama: true, email: true, telepon: true } },
                transaksi: { select: { id: true, nominal: true, jenis: true, status: true } },
            },
            orderBy: [{ calledAt: "asc" }, { callDueAt: "asc" }],
            take: 100,
        })
        return NextResponse.json({ success: true, data: items })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memuat jadwal tindak lanjut:", error)
        return NextResponse.json({ success: false, message: "Jadwal tindak lanjut tidak dapat dimuat." }, { status: 500 })
    }
}

export async function POST(request) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: "Akses kontak ditolak." }, { status: 403 })
        }

        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: "Format kontak tidak valid." }, { status: 400 })
        }

        if (body?.action === "send_warning") {
            const transactionId = typeof body.transaksiId === "string" ? body.transaksiId : ""
            const reportItem = await prisma.laporanItem.findFirst({
                where: {
                    transaksiId: transactionId,
                    status: { in: ["PERLU_KLARIFIKASI", "DITOLAK"] },
                    laporan: { is: { dibuatOleh: session.user.id } },
                },
                include: {
                    transaksi: {
                        include: { rekening: { include: { nasabah: true } } },
                    },
                },
            })
            if (!reportItem || reportItem.transaksi.rekening.nasabahId !== body.nasabahId) {
                return NextResponse.json({ success: false, message: "Transaksi yang perlu ditindaklanjuti tidak ditemukan." }, { status: 404 })
            }
            const customer = reportItem.transaksi.rekening.nasabah
            if (!customer.email) {
                return NextResponse.json({ success: false, message: "Email nasabah belum tercatat." }, { status: 422 })
            }
            const reason = typeof body.reason === "string"
                ? body.reason.trim().slice(0, 1000)
                : reportItem.catatanAdmin?.trim().slice(0, 1000) || ""
            if (!reason) {
                return NextResponse.json({ success: false, message: "Alasan penolakan dari administrator belum tersedia." }, { status: 422 })
            }

            const delivery = await sendOutboundEmail({
                to: customer.email,
                subject: "Peringatan transaksi DanaAlir memerlukan tindak lanjut",
                text: `Yth. ${customer.nama},\n\nTransaksi ${reportItem.transaksi.jenis} sebesar Rp${reportItem.transaksi.nominal.toLocaleString("id-ID")} memerlukan klarifikasi.\n\nAlasan dari administrator: ${reason}\n\nJika Anda tidak dapat dihubungi atau tidak merespons email ini, manajer DanaAlir akan menelepon Anda dalam 3 jam setelah email dikirim.\n\nDana yang ditahan tetap menunggu keputusan administrator.`,
            })
            if (!delivery.sent) {
                return NextResponse.json({
                    success: false,
                    message: "Email gagal dikirim. Periksa konfigurasi Email SMTP di server.",
                }, { status: 503 })
            }

            const sentAt = new Date()
            const log = await prisma.kontakLog.create({
                data: {
                    nasabahId: customer.id,
                    managerId: session.user.id,
                    transaksiId: transactionId,
                    emailSentAt: sentAt,
                    callDueAt: new Date(sentAt.getTime() + 3 * 60 * 60 * 1000),
                },
            })
            return NextResponse.json({ success: true, message: "Email peringatan terkirim. Jadwal telepon dalam tiga jam sudah dicatat.", data: log }, { status: 201 })
        }

        if (body?.action === "call_completed" && typeof body.id === "string") {
            const result = await prisma.kontakLog.updateMany({
                where: { id: body.id, managerId: session.user.id, calledAt: null },
                data: { calledAt: new Date() },
            })
            if (!result.count) return NextResponse.json({ success: false, message: "Jadwal telepon tidak ditemukan atau sudah ditutup." }, { status: 404 })
            return NextResponse.json({ success: true, message: "Tindak lanjut telepon dicatat." })
        }

        return NextResponse.json({ success: false, message: "Aksi kontak tidak dikenal." }, { status: 400 })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal mencatat kontak nasabah:", error)
        return NextResponse.json({ success: false, message: "Kontak nasabah gagal dicatat." }, { status: 500 })
    }
}
