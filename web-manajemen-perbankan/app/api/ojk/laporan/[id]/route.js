import prisma from "../../../../../src/lib/prisma"
import { getSession, ROLES } from "../../../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"

const PAGE_SIZE = 50

function requestError(message, status = 400) {
    const error = new Error(message)
    error.status = status
    return error
}

async function applyApproval(tx, transaction) {
    if (transaction.status !== "PENDING_APPROVAL") return

    const amount = transaction.nominal
    if (transaction.jenis === "SETOR") {
        await tx.rekening.update({
            where: { noRekening: transaction.noRekening },
            data: { saldo: { increment: amount } },
        })
    } else {
        const debit = await tx.rekening.updateMany({
            where: {
                noRekening: transaction.noRekening,
                saldo: { gte: amount },
                saldoDitahan: { gte: amount },
            },
            data: {
                saldo: { decrement: amount },
                saldoDitahan: { decrement: amount },
            },
        })
        if (debit.count !== 1) throw requestError("Saldo tertahan transaksi tidak dapat diselesaikan.", 409)

        if (transaction.jenis === "TRANSFER" && transaction.tujuanTransfer) {
            const credit = await tx.rekening.updateMany({
                where: { noRekening: transaction.tujuanTransfer, status: "AKTIF" },
                data: { saldo: { increment: amount } },
            })
            if (credit.count !== 1) throw requestError("Rekening tujuan tidak dapat menerima dana.", 409)
        }
    }

    await tx.transaksi.update({
        where: { id: transaction.id },
        data: { status: "SUKSES" },
    })
}

export async function GET(request, { params }) {
    try {
        const session = await getSession(request, ROLES.ADMIN)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.ADMIN) {
            return NextResponse.json({ success: false, message: "Akses ditolak." }, { status: 403 })
        }

        const { id } = await params
        const url = new URL(request.url)
        const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0)
        const report = await prisma.laporan.findUnique({
            where: { id },
            include: {
                manager: { select: { username: true, email: true } },
                _count: { select: { items: true } },
            },
        })
        if (!report) return NextResponse.json({ success: false, message: "Laporan tidak ditemukan." }, { status: 404 })

        const [items, counts] = await Promise.all([
            prisma.laporanItem.findMany({
                where: { laporanId: id },
                include: {
                    transaksi: {
                        include: {
                            rekening: {
                                include: { nasabah: { select: { nama: true, email: true, telepon: true } } },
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
                take: PAGE_SIZE,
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
                pageSize: PAGE_SIZE,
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
        const session = await getSession(request, ROLES.ADMIN)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.ADMIN) {
            return NextResponse.json({ success: false, message: "Hanya administrator yang dapat memverifikasi laporan." }, { status: 403 })
        }

        const { id } = await params
        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: "Format keputusan tidak valid." }, { status: 400 })
        }
        if (body?.action !== "review") {
            return NextResponse.json({ success: false, message: "Aksi pemeriksaan tidak dikenal." }, { status: 400 })
        }
        const selectedIds = Array.isArray(body.selectedIds) ? body.selectedIds.filter((value) => typeof value === "string") : []
        const excludedIds = Array.isArray(body.excludedIds) ? body.excludedIds.filter((value) => typeof value === "string") : []
        const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : ""

        const result = await prisma.$transaction(async (tx) => {
            const report = await tx.laporan.findUnique({ where: { id } })
            if (!report) throw requestError("Laporan tidak ditemukan.", 404)

            const items = await tx.laporanItem.findMany({
                where: { laporanId: id },
                include: { transaksi: true },
            })
            const excluded = new Set(body.selectAll === true ? excludedIds : [])
            const selected = new Set(body.selectAll === true ? [] : selectedIds)
            const explicitlySelected = new Set(selectedIds)
            const approvedItems = []
            const clarificationItems = []

            for (const item of items) {
                if (item.status === "DISETUJUI") continue
                const approved = body.selectAll === true
                    ? item.transaksi.mencurigakan
                        ? explicitlySelected.has(item.id)
                        : !excluded.has(item.id)
                    : selected.has(item.id)

                if (approved) {
                    approvedItems.push(item)
                } else {
                    clarificationItems.push(item)
                }
            }

            for (const item of approvedItems) {
                if (item.transaksi.status === "PENDING_APPROVAL") {
                    await applyApproval(tx, item.transaksi)
                }
            }
            for (let index = 0; index < approvedItems.length; index += 500) {
                await tx.laporanItem.updateMany({
                    where: { id: { in: approvedItems.slice(index, index + 500).map((item) => item.id) } },
                    data: { status: "DISETUJUI", catatanAdmin: note || null },
                })
            }
            for (let index = 0; index < clarificationItems.length; index += 500) {
                await tx.laporanItem.updateMany({
                    where: { id: { in: clarificationItems.slice(index, index + 500).map((item) => item.id) } },
                    data: {
                        status: "PERLU_KLARIFIKASI",
                        catatanAdmin: note || "Mohon lampirkan penjelasan transaksi ini.",
                    },
                })
            }

            const remaining = await tx.laporanItem.count({
                where: { laporanId: id, status: { not: "DISETUJUI" } },
            })
            const status = remaining ? "DALAM_PROSES" : "DISETUJUI"
            const updated = await tx.laporan.update({
                where: { id },
                data: { status },
            })
            await tx.notifikasi.create({
                data: {
                    userId: report.dibuatOleh,
                    rolePenerima: ROLES.MANAGER,
                    laporanId: id,
                    pesan: remaining
                        ? `Laporan ${id} dikembalikan untuk klarifikasi ${remaining} transaksi.`
                        : `Laporan ${id} disetujui administrator.`,
                },
            })
            return { report: updated, remaining }
        })

        return NextResponse.json({
            success: true,
            message: result.remaining
                ? `Laporan dikembalikan. ${result.remaining} transaksi memerlukan klarifikasi.`
                : "Laporan disetujui dan seluruh transaksi terpilih telah difinalisasi.",
            data: result,
        })
    } catch (error) {
        unstable_rethrow(error)
        if (error?.status) return NextResponse.json({ success: false, message: error.message }, { status: error.status })
        console.error("Gagal menyimpan pemeriksaan laporan:", error)
        return NextResponse.json({ success: false, message: "Keputusan administrator gagal disimpan." }, { status: 500 })
    }
}
