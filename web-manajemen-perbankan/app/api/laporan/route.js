import prisma from "../../../src/lib/prisma"
import { getSession, ROLES } from "../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"

const AMBANG_BATAS_RISIKO = 20_000_000

function formatCurrency(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0,
    }).format(value || 0)
}

export async function GET(request) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (![ROLES.MANAGER, ROLES.ADMIN].includes(session.user.role)) {
            return NextResponse.json({ success: false, message: "Akses laporan manajemen ditolak." }, { status: 403 })
        }

        const [transaksiBerisiko, semuaRekening, totalNasabah, laporanTerakhir, reports, unreadNotifications] = await Promise.all([
            prisma.transaksi.findMany({
                where: { nominal: { gte: AMBANG_BATAS_RISIKO } },
                include: { rekening: { include: { nasabah: true } } },
                orderBy: [{ nominal: "desc" }, { waktu: "desc" }],
                take: 100,
            }),
            prisma.rekening.findMany(),
            prisma.nasabah.count(),
            prisma.laporan.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
            prisma.laporan.findMany({
                where: { dibuatOleh: session.user.id },
                include: {
                    manager: { select: { username: true } },
                    _count: { select: { items: true } },
                },
                orderBy: { createdAt: "desc" },
                take: 30,
            }),
            prisma.notifikasi.count({
                where: {
                    rolePenerima: ROLES.MANAGER,
                    dibacaAt: null,
                    OR: [{ userId: null }, { userId: session.user.id }],
                },
            }),
        ])

        const cutoff = laporanTerakhir?.createdAt
        const [
            nasabahBaru,
            registrasiBaru,
            successfulSinceReport,
            transaksiBelumDilaporkan,
            jumlahTransaksiBelumDilaporkan,
        ] = await Promise.all([
            prisma.nasabah.count({ where: cutoff ? { createdAt: { gt: cutoff } } : undefined }),
            prisma.nasabah.findMany({
                where: cutoff ? { createdAt: { gt: cutoff } } : undefined,
                select: { id: true, nama: true, email: true, createdAt: true },
                orderBy: { createdAt: "desc" },
                take: 20,
            }),
            prisma.transaksi.count({
                where: {
                    status: "SUKSES",
                    ...(cutoff ? { waktu: { gt: cutoff } } : {}),
                },
            }),
            prisma.transaksi.findMany({
                where: { laporanItems: { none: {} } },
                include: { rekening: { include: { nasabah: { select: { nama: true } } } } },
                orderBy: [{ mencurigakan: "desc" }, { waktu: "desc" }],
                take: 20,
            }),
            prisma.transaksi.count({ where: { laporanItems: { none: {} } } }),
        ])

        const totalDanaTerhimpun = semuaRekening.reduce((sum, account) => sum + account.saldo, 0)
        const totalDanaDitahan = semuaRekening.reduce((sum, account) => sum + account.saldoDitahan, 0)
        const pending = await prisma.transaksi.count({ where: { status: "PENDING_APPROVAL" } })

        return NextResponse.json({
            success: true,
            message: "Data pengawasan dan laporan berhasil ditarik dari basis data bersama.",
            data: {
                laporanKeuangan: {
                    totalNasabah,
                    totalRekeningAktif: semuaRekening.filter((account) => account.status === "AKTIF").length,
                    totalDanaTerhimpun,
                    totalJumlahTransaksi: await prisma.transaksi.count(),
                },
                laporanKepatuhan: {
                    statusRegulasi: pending ? "PERLU PEMERIKSAAN" : "SIAP DITINJAU",
                    standarPengawasan: "Ambang pemantauan internal Rp20.000.000",
                    jumlahTransaksiDiawasi: await prisma.transaksi.count({ where: { mencurigakan: true } }),
                    keterangan: `${pending} transaksi menunggu keputusan administrator. Pengiriman ini masuk ke portal internal demo, bukan kanal resmi OJK/BI.`,
                    transaksiSuksesSejakLaporan: successfulSinceReport,
                    nasabahBaruSejakLaporan: nasabahBaru,
                },
                validasiLaporan: {
                    registrasiBaru,
                    transaksiBelumDilaporkan,
                    jumlahTransaksiBelumDilaporkan,
                    totalDanaDitahan,
                },
                transaksiBerisiko,
                reports,
                unreadNotifications,
                totalDanaTerhimpunFormatted: formatCurrency(totalDanaTerhimpun),
            },
        }, { status: 200 })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memproses laporan:", error)
        return NextResponse.json({ success: false, message: "Laporan tidak dapat dimuat." }, { status: 500 })
    }
}

export async function POST(request) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: "Hanya manajer yang dapat mengirim laporan." }, { status: 403 })
        }

        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: "Format laporan tidak valid." }, { status: 400 })
        }
        const target = ["OJK", "BI", "OJK_BI"].includes(body?.target) ? body.target : "OJK_BI"

        const latestReport = await prisma.laporan.findFirst({
            orderBy: { createdAt: "desc" },
            select: { createdAt: true },
        })
        const since = latestReport?.createdAt
        const [rekening, totalNasabah, registrations, transactions, totalTransactions, pendingCount] = await Promise.all([
            prisma.rekening.findMany({ select: { saldo: true, saldoDitahan: true, status: true } }),
            prisma.nasabah.count(),
            prisma.nasabah.findMany({
                where: since ? { createdAt: { gt: since } } : undefined,
                select: { id: true, nama: true, email: true, createdAt: true },
                orderBy: { createdAt: "desc" },
            }),
            prisma.transaksi.findMany({
                where: { laporanItems: { none: {} } },
                select: { id: true, status: true, mencurigakan: true },
            }),
            prisma.transaksi.count({ where: since ? { waktu: { gt: since } } : undefined }),
            prisma.transaksi.count({ where: { status: "PENDING_APPROVAL" } }),
        ])

        const totalDanaTerhimpun = rekening.reduce((sum, account) => sum + account.saldo, 0)
        const ringkasan = {
            dibuatPada: new Date().toISOString(),
            nasabahBaru: registrations.length,
            dataNasabahBaru: registrations,
            transaksiBelumDilaporkan: transactions.length,
            transaksiSukses: transactions.filter((item) => item.status === "SUKSES").length,
            transaksiMencurigakan: transactions.filter((item) => item.mencurigakan).length,
            transaksiMenungguPersetujuan: pendingCount,
            totalNasabah,
            rekeningAktif: rekening.filter((account) => account.status === "AKTIF").length,
            totalDanaTerhimpun,
            totalSaldoDitahan: rekening.reduce((sum, account) => sum + account.saldoDitahan, 0),
            totalTransaksiSejakLaporan: totalTransactions,
        }

        const report = await prisma.$transaction(async (tx) => {
            const created = await tx.laporan.create({
                data: {
                    target,
                    dibuatOleh: session.user.id,
                    status: "DIAJUKAN",
                    ringkasanJson: JSON.stringify(ringkasan),
                },
            })
            if (transactions.length) {
                for (let index = 0; index < transactions.length; index += 500) {
                    await tx.laporanItem.createMany({
                        data: transactions.slice(index, index + 500).map((item) => ({
                            laporanId: created.id,
                            transaksiId: item.id,
                        })),
                    })
                }
            }
            await tx.notifikasi.create({
                data: {
                    rolePenerima: ROLES.ADMIN,
                    laporanId: created.id,
                    pesan: `Laporan ${target} baru menunggu pemeriksaan administrator.`,
                },
            })
            return created
        })

        return NextResponse.json({
            success: true,
            message: "Laporan masuk ke portal pengawasan internal untuk ditinjau.",
            data: report,
        }, { status: 201 })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal membuat laporan:", error)
        return NextResponse.json({ success: false, message: "Laporan gagal disimpan." }, { status: 500 })
    }
}
