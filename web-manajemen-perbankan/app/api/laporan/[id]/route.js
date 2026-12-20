import prisma from "../../../../src/lib/prisma"
import { getSession, ROLES } from "../../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"

export async function GET(request, { params }) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: "Akses ditolak." }, { status: 403 })
        }

        const { id } = await params
        const url = new URL(request.url)
        const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0)
        const report = await prisma.laporan.findFirst({
            where: { id, dibuatOleh: session.user.id },
            include: { _count: { select: { items: true } } },
        })
        if (!report) return NextResponse.json({ success: false, message: "Laporan tidak ditemukan." }, { status: 404 })

        const [items, counts] = await Promise.all([
            prisma.laporanItem.findMany({
                where: { laporanId: id },
                include: {
                    transaksi: {
                        include: {
                            rekening: {
                                include: { nasabah: { select: { id: true, nama: true, email: true, telepon: true } } },
                            },
                        },
                    },
                },
                orderBy: [
                    { transaksi: { mencurigakan: "desc" } },
                    { transaksi: { nominal: "desc" } },
                    { transaksi: { waktu: "desc" } },
                ],
                skip: offset,
                take: 50,
            }),
            prisma.laporanItem.groupBy({
                by: ["status"],
                where: { laporanId: id },
                _count: { _all: true },
            }),
        ])

        return NextResponse.json({
            success: true,
            data: {
                report: { ...report, ringkasan: JSON.parse(report.ringkasanJson) },
                items,
                counts: Object.fromEntries(counts.map((item) => [item.status, item._count._all])),
                total: report._count.items,
                offset,
                pageSize: 50,
            },
        })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memuat detail laporan:", error)
        return NextResponse.json({ success: false, message: "Detail laporan tidak dapat dimuat." }, { status: 500 })
    }
}

export async function PATCH(request, { params }) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: "Hanya manajer yang dapat memberi klarifikasi." }, { status: 403 })
        }

        const { id } = await params
        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: "Format klarifikasi tidak valid." }, { status: 400 })
        }
        if (body?.action !== "respond" || !body.explanations || typeof body.explanations !== "object") {
            return NextResponse.json({ success: false, message: "Isi alasan klarifikasi untuk transaksi yang diminta." }, { status: 400 })
        }

        const result = await prisma.$transaction(async (tx) => {
            const report = await tx.laporan.findUnique({ where: { id } })
            if (!report) return { error: "Laporan tidak ditemukan.", status: 404 }
            if (report.dibuatOleh !== session.user.id) return { error: "Laporan ini bukan milik akun Anda.", status: 403 }

            const items = await tx.laporanItem.findMany({
                where: { laporanId: id, status: "PERLU_KLARIFIKASI" },
                select: { id: true },
            })
            const explanations = body.explanations
            const updates = items.map((item) => ({
                id: item.id,
                explanation: typeof explanations[item.id] === "string" ? explanations[item.id].trim().slice(0, 2000) : "",
            }))
            if (updates.some((item) => !item.explanation)) {
                return { error: "Setiap transaksi yang dikembalikan wajib memiliki penjelasan.", status: 400 }
            }

            for (let index = 0; index < updates.length; index += 100) {
                const batch = updates.slice(index, index + 100)
                await Promise.all(batch.map((item) => tx.laporanItem.update({
                    where: { id: item.id },
                    data: { penjelasanManajer: item.explanation, status: "MENUNGGU_REVIEW" },
                })))
            }
            const updated = await tx.laporan.update({
                where: { id },
                data: { status: "MENUNGGU_REVIEW" },
            })
            await tx.notifikasi.create({
                data: {
                    rolePenerima: ROLES.ADMIN,
                    laporanId: id,
                    pesan: `Manajer mengirim klarifikasi untuk ${updates.length} transaksi pada laporan ${id}.`,
                },
            })
            return { report: updated, answered: updates.length }
        })

        if (result.error) {
            return NextResponse.json({ success: false, message: result.error }, { status: result.status })
        }
        return NextResponse.json({ success: true, message: "Klarifikasi terkirim untuk ditinjau administrator.", data: result })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal mengirim klarifikasi laporan:", error)
        return NextResponse.json({ success: false, message: "Klarifikasi gagal dikirim." }, { status: 500 })
    }
}
