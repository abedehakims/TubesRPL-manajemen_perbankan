// Pembuatan backend 3 : Membuat API Endpoint untuk proses 2.0 (Transaksi)
// Fungsi function ini menangani 3 jenis transaksi utama : Setor, tarik
// dan transfer. Data ini akan memperbarui D2 dan mencatat ke D3

import prisma from "../../../src/lib/prisma"
import { NextResponse } from 'next/server'
import { getSession, ROLES, verifyPassword } from "../../../src/lib/auth"
import { sendOutboundEmail } from "../../../src/lib/email"
import { unstable_rethrow } from "next/navigation"

const AMBANG_BATAS_MENCURIGAKAN = 20_000_000

function createRequestError(message, status) {
    const error = new Error(message)
    error.status = status
    return error
}

// GET : Mengambil riwayat data transaksi (D3)
export async function GET(request) {
    try {
        const session = await getSession(request)
        if (!session) return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
        if (![ROLES.CUSTOMER, ROLES.MANAGER, ROLES.ADMIN].includes(session.user.role)) {
            return NextResponse.json({ success: false, message: 'Akses ditolak.' }, { status: 403 })
        }
        const where = session.user.role === ROLES.CUSTOMER && session.user.nasabahId
            ? {
                OR: [
                    { rekening: { nasabahId: session.user.nasabahId } },
                    { tujuanTransfer: { in: (session.user.nasabah?.rekening ?? []).map((item) => item.noRekening) } },
                ],
            }
            : undefined
        const riwayatTransaksi = await prisma.transaksi.findMany({
            include: { rekening: { include: { nasabah: true } } },
            where,
            orderBy: { waktu: 'desc' }
        })
        return NextResponse.json({ success: true, data: riwayatTransaksi }, { status: 200 })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal mengambil riwayat transaksi:", error)
        return NextResponse.json({ success: false, message: 'Gagal mengambil riwayat transaksi.' }, { status: 500 })
    }
}

// POST : Pemrosesann Transaksi (Setor, Tarik, Transfer) - Proses 2.0
export async function POST(request) {
    try {
        const session = await getSession(request)
        if (!session) return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
        if (![ROLES.CUSTOMER, ROLES.MANAGER].includes(session.user.role)) {
            return NextResponse.json({ success: false, message: 'Akun ini tidak dapat membuat transaksi.' }, { status: 403 })
        }
        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: 'Format data transaksi tidak valid.' }, { status: 400 })
        }
        const { noRekening, jenis, nominal, tujuanTransfer, pin } = body ?? {}
        const rekeningAsalId = typeof noRekening === 'string' ? noRekening.trim() : ''
        const jenisTransaksi = typeof jenis === 'string' ? jenis : ''
        const rekeningTujuanId = typeof tujuanTransfer === 'string' ? tujuanTransfer.trim() : ''
        const nominalAngka = Number(nominal)
        const mencurigakan = Number.isSafeInteger(nominalAngka) && nominalAngka >= AMBANG_BATAS_MENCURIGAKAN

        // 1. Validasi Input dasar
        if (
            !rekeningAsalId ||
            !['SETOR', 'TARIK', 'TRANSFER'].includes(jenisTransaksi) ||
            !Number.isSafeInteger(nominalAngka) ||
            nominalAngka < 10000
        ) {
            return NextResponse.json({ success: false, message: 'Data transaksi tidak valid. Nominal minimal Rp 10.000.' }, { status: 400 })
        }

        if (jenisTransaksi === 'TRANSFER' && !rekeningTujuanId) {
            return NextResponse.json({ success: false, message: 'Nomor rekening tujuan wajib diisi.' }, { status: 400 })
        }

        if (jenisTransaksi === 'TRANSFER' && rekeningAsalId === rekeningTujuanId) {
            return NextResponse.json({ success: false, message: 'Rekening tujuan harus berbeda dari rekening asal.' }, { status: 400 })
        }

        const sourceAccount = await prisma.rekening.findUnique({
            where: { noRekening: rekeningAsalId },
            select: {
                status: true,
                nasabahId: true,
                nasabah: {
                    select: {
                        user: {
                            select: {
                                id: true,
                                role: true,
                                pinHash: true,
                                pinFailedAttempts: true,
                                pinLockedUntil: true,
                            },
                        },
                    },
                },
            },
        })
        if (!sourceAccount || sourceAccount.status !== 'AKTIF') {
            return NextResponse.json({ success: false, message: 'Rekening asal tidak ditemukan atau diblokir.' }, { status: 404 })
        }
        if (session.user.role === ROLES.CUSTOMER && sourceAccount.nasabahId !== session.user.nasabahId) {
            return NextResponse.json({ success: false, message: 'Anda hanya dapat bertransaksi dari rekening milik sendiri.' }, { status: 403 })
        }

        const pinOwner = session.user.role === ROLES.CUSTOMER
            ? session.user
            : sourceAccount.nasabah.user
        if (!pinOwner || pinOwner.role !== ROLES.CUSTOMER || !pinOwner.pinHash) {
            return NextResponse.json({ success: false, message: 'Nasabah harus mengaktifkan akun mobile dan PIN sebelum transaksi.' }, { status: 403 })
        }
        if (pinOwner.pinLockedUntil && pinOwner.pinLockedUntil > new Date()) {
            return NextResponse.json({ success: false, message: 'PIN terkunci sementara. Coba lagi setelah 15 menit.' }, { status: 429 })
        }
        if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
            return NextResponse.json({ success: false, message: 'Masukkan PIN nasabah enam digit.' }, { status: 400 })
        }
        if (!(await verifyPassword(pin, pinOwner.pinHash))) {
            const failed = await prisma.user.update({
                where: { id: pinOwner.id },
                data: { pinFailedAttempts: { increment: 1 } },
                select: { pinFailedAttempts: true },
            })
            if (failed.pinFailedAttempts >= 5) {
                await prisma.user.update({
                    where: { id: pinOwner.id },
                    data: { pinLockedUntil: new Date(Date.now() + 15 * 60 * 1000) },
                })
                return NextResponse.json({ success: false, message: 'PIN salah lima kali. PIN terkunci 15 menit.' }, { status: 429 })
            }
            return NextResponse.json({ success: false, message: 'PIN transaksi tidak cocok.' }, { status: 401 })
        }
        await prisma.user.update({
            where: { id: pinOwner.id },
            data: { pinFailedAttempts: 0, pinLockedUntil: null },
        })

        // 2. Cek apakah rekening pengirim terdaftar di server (D2 Data Rekening)
        // 2. Cek rekening dan proses mutasi secara atomik agar saldo dan audit trail selalu sinkron.
        const transaksiBaru = await prisma.$transaction(async (tx) => {
            const rekeningAsal = await tx.rekening.findUnique({
                where: { noRekening: rekeningAsalId }
            })

            if (!rekeningAsal || rekeningAsal.status !== 'AKTIF') {
                throw createRequestError('Rekening asal tidak ditemukan atau diblokir.', 404)
            }
            if (
                session.user.role === ROLES.CUSTOMER &&
                rekeningAsal.nasabahId !== session.user.nasabahId
            ) {
                throw createRequestError('Anda hanya dapat bertransaksi dari rekening milik sendiri.', 403)
            }

            let rekeningTujuan = null
            if (jenisTransaksi === 'TRANSFER') {
                rekeningTujuan = await tx.rekening.findUnique({
                    where: { noRekening: rekeningTujuanId }
                })

                if (!rekeningTujuan || rekeningTujuan.status !== 'AKTIF') {
                    throw createRequestError('Rekening tujuan tidak ditemukan atau diblokir.', 400)
                }
            }

            const saldoTersedia = rekeningAsal.saldo - rekeningAsal.saldoDitahan
            if (jenisTransaksi !== 'SETOR' && saldoTersedia < nominalAngka) {
                throw createRequestError('Saldo tersedia tidak mencukupi untuk transaksi ini.', 400)
            }

            const menungguPersetujuan = mencurigakan
            if (menungguPersetujuan) {
                if (jenisTransaksi !== 'SETOR') {
                    await tx.rekening.update({
                        where: { noRekening: rekeningAsalId },
                        data: { saldoDitahan: { increment: nominalAngka } }
                    })
                }
            } else if (jenisTransaksi !== 'SETOR') {
                const saldoPengirim = await tx.rekening.updateMany({
                    where: {
                        noRekening: rekeningAsalId,
                        status: 'AKTIF',
                        saldo: { gte: nominalAngka + rekeningAsal.saldoDitahan }
                    },
                    data: { saldo: { decrement: nominalAngka } }
                })

                if (saldoPengirim.count !== 1) {
                    throw createRequestError('Saldo tidak mencukupi untuk transaksi ini.', 400)
                }
            } else {
                const saldoPenyetor = await tx.rekening.updateMany({
                    where: { noRekening: rekeningAsalId, status: 'AKTIF' },
                    data: { saldo: { increment: nominalAngka } }
                })

                if (saldoPenyetor.count !== 1) {
                    throw createRequestError('Rekening asal tidak ditemukan atau diblokir.', 404)
                }
            }

            if (rekeningTujuan && !menungguPersetujuan) {
                const saldoPenerima = await tx.rekening.updateMany({
                    where: { noRekening: rekeningTujuanId, status: 'AKTIF' },
                    data: { saldo: { increment: nominalAngka } }
                })

                if (saldoPenerima.count !== 1) {
                    throw createRequestError('Rekening tujuan tidak ditemukan atau diblokir.', 400)
                }
            }

            return tx.transaksi.create({
                data: {
                    noRekening: rekeningAsalId,
                    jenis: jenisTransaksi,
                    nominal: nominalAngka,
                    tujuanTransfer: jenisTransaksi === 'TRANSFER' ? rekeningTujuanId : null,
                    status: menungguPersetujuan ? 'PENDING_APPROVAL' : 'SUKSES',
                    mencurigakan,
                    alasanMencurigakan: mencurigakan ? 'Nominal mencapai ambang pemeriksaan Rp20.000.000.' : null,
                }
            })
        })

        const owner = await prisma.rekening.findUnique({
            where: { noRekening: rekeningAsalId },
            include: { nasabah: { include: { user: true } } },
        })
        const customerUserId = owner?.nasabah.user?.id ?? (
            session.user.role === ROLES.CUSTOMER ? session.user.id : null
        )
        const customerMessage = mencurigakan
            ? `Transaksi ${jenisTransaksi} sebesar Rp${nominalAngka.toLocaleString('id-ID')} menunggu pemeriksaan. Dana tetap ditahan sampai keputusan administrator.`
            : `Transaksi ${jenisTransaksi} sebesar Rp${nominalAngka.toLocaleString('id-ID')} berhasil dicatat.`
        const notificationRows = [
            ...(customerUserId ? [{
                userId: customerUserId,
                rolePenerima: ROLES.CUSTOMER,
                pesan: customerMessage,
            }] : []),
            ...(mencurigakan ? [{
                rolePenerima: ROLES.MANAGER,
                pesan: `Transaksi ${transaksiBaru.id} menunggu pemeriksaan; dana ditahan.`,
            }] : []),
        ]
        if (notificationRows.length) await prisma.notifikasi.createMany({ data: notificationRows })

        if (owner?.nasabah.email) {
            await sendOutboundEmail({
                to: owner.nasabah.email,
                subject: mencurigakan ? "DanaAlir: transaksi menunggu pemeriksaan" : "DanaAlir: transaksi berhasil",
                text: `${customerMessage}\nNomor referensi: ${transaksiBaru.id}\nWaktu: ${new Date(transaksiBaru.waktu).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`,
            }).catch(() => ({ sent: false }))
        }

        return NextResponse.json({
            success: true,
            message: mencurigakan
                ? 'Transaksi ditahan untuk pemeriksaan administrator. Saldo tersedia belum berubah.'
                : `Transaksi ${jenisTransaksi} berhasil diproses dan dicatat ke audit trail.`,
            data: transaksiBaru
        }, { status: mencurigakan ? 202 : 201 })
    } catch (error) {
        unstable_rethrow(error)
        if (error?.status) {
            return NextResponse.json({ success: false, message: error.message }, { status: error.status })
        }

        console.error("Error saat memproses transaksi!: ", error)
        return NextResponse.json({ success: false, message: 'Terjadi kesalahan pada server.' }, { status: 500 })
    }
}
