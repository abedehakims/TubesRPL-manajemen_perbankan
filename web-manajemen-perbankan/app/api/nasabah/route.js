// Pembuatan backend 2 : API Endpoint untuk proses 1.0
// Modul ini bertugas menerima data nasabah, validate, simpan
// ke D1 (Data Nasabah), pembuat rekening otomatis yang masuk ke D2 (Data rekening)

import prisma from "../../../src/lib/prisma"
import { NextResponse } from 'next/server'
import { unstable_rethrow } from "next/navigation"
import { getSession, ROLES } from "../../../src/lib/auth"
import { isValidEmail, isValidIdrAmount, isValidIndonesianPhone, isValidNik } from "../../../src/lib/customer-validation"
import { sendOutboundEmail } from "../../../src/lib/email"

// GET : Ambil data nasabah dan rekeningnya (D1 & D2)
export async function GET(request) {
    try {
        const session = await getSession(request)
        if (!session) return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
        if (session.user.role === ROLES.CUSTOMER) {
            if (!session.user.nasabah) {
                return NextResponse.json({ success: false, message: 'Akun belum terhubung ke rekening.' }, { status: 403 })
            }
            return NextResponse.json({
                success: true,
                data: [{
                    ...session.user.nasabah,
                    mobileLinked: true,
                    pinActive: Boolean(session.user.pinHash),
                }],
            }, { status: 200 })
        }
        if (![ROLES.MANAGER, ROLES.ADMIN].includes(session.user.role)) {
            return NextResponse.json({ success: false, message: 'Akses ditolak.' }, { status: 403 })
        }
        const dataNasabah = await prisma.nasabah.findMany({
            include: {
                rekening: true,
                user: { select: { pinHash: true } },
            },
            orderBy: { createdAt: 'desc' },
        })
        return NextResponse.json({
            success: true,
            data: dataNasabah.map(({ user, ...nasabah }) => ({
                ...nasabah,
                mobileLinked: Boolean(user),
                pinActive: Boolean(user?.pinHash),
            })),
        }, { status: 200 })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal mengambil data nasabah:", error)
        return NextResponse.json({ success: false, message: 'Gagal mengambil data nasabah.' }, { status: 500 })
    }
}

// POST : Pendaftaran Nasabah baru & Pembuatan rekening otomatis (proses 1.0)
export async function POST(request) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: 'Hanya manajer yang dapat mendaftarkan nasabah melalui panel web.' }, { status: 403 })
        }
        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: 'Format data tidak valid.' }, { status: 400 })
        }
        const { nama, nik, telepon, email, saldoAwal } = body ?? {}
        const namaBersih = typeof nama === 'string' ? nama.trim() : ''
        const nikBersih = typeof nik === 'string' ? nik.trim() : ''
        const teleponBersih = typeof telepon === 'string' ? telepon.trim() : ''
        const emailBersih = typeof email === 'string' ? email.trim().toLowerCase() : ''
        const saldoAwalAngka = Number(saldoAwal)
        
        const fieldErrors = {}
        if (!namaBersih) fieldErrors.nama = 'Nama lengkap wajib diisi.'
        if (!isValidNik(nikBersih)) {
            fieldErrors.nik = 'NIK harus 16 digit dengan tanggal DDMMYY yang valid.'
        }
        if (!isValidIndonesianPhone(teleponBersih)) {
            fieldErrors.telepon = 'Gunakan nomor Indonesia seperti 081234567890 atau +6281234567890.'
        }
        if (!isValidEmail(emailBersih)) {
            fieldErrors.email = 'Masukkan alamat email yang valid.'
        }
        if (
            (typeof saldoAwal !== 'string' && typeof saldoAwal !== 'number') ||
            saldoAwal === '' ||
            !isValidIdrAmount(saldoAwalAngka)
        ) {
            fieldErrors.saldoAwal = 'Setoran awal harus berupa angka nol atau lebih.'
        }

        if (Object.keys(fieldErrors).length > 0) {
            return NextResponse.json({
                success: false,
                message: 'Periksa kembali data nasabah.',
                fieldErrors,
            }, { status: 400 })
        }

        // Generate nomor rekening unik secara otomatis (contoh: 8 koordinat waktu + angka acak)
        const noRekening = 'ACC' + Math.floor(100000 + Math.random() * 900000)
        const setoranAwalMencurigakan = saldoAwalAngka >= 20_000_000

        // Simpan ke database (D1 Nasabah & D2 Rekening)
        const nasabahBaru = await prisma.nasabah.create({
            data: {
                nama: namaBersih,
                nik: nikBersih,
                telepon: teleponBersih,
                email: emailBersih,
                rekening: {
                    create: {
                        noRekening: noRekening,
                        saldo: setoranAwalMencurigakan ? 0 : saldoAwalAngka,
                        status: 'AKTIF',
                        ...(saldoAwalAngka > 0 ? {
                            transaksi: {
                                create: {
                                    jenis: 'SETOR',
                                    nominal: saldoAwalAngka,
                                    status: setoranAwalMencurigakan ? 'PENDING_APPROVAL' : 'SUKSES',
                                    mencurigakan: setoranAwalMencurigakan,
                                    alasanMencurigakan: setoranAwalMencurigakan
                                        ? 'Setoran awal mencapai ambang pemeriksaan Rp20.000.000.'
                                        : null,
                                },
                            },
                        } : {}),
                    }
                }
            },
            include: { rekening: true }
        })

        await sendOutboundEmail({
            to: emailBersih,
            subject: 'Selamat datang di DanaAlir',
            text: `Halo ${namaBersih}, data nasabah Anda berhasil didaftarkan.${setoranAwalMencurigakan ? ' Setoran awal Anda mencapai ambang pemeriksaan Rp20.000.000 dan belum masuk ke saldo tersedia.' : ''} Jika Anda tidak melakukan pendaftaran ini, hubungi Call Center DanaAlir di 140507.`,
        }).catch(() => ({ sent: false }))

        return NextResponse.json({
            success: true,
            message: 'Nasabah dan rekening berhasil didaftarkan!',
            data: nasabahBaru
        }, { status: 201 })
    } catch (error) {
        unstable_rethrow(error)
        if (error?.code === 'P2002') {
            const target = Array.isArray(error.meta?.target) ? error.meta.target.join(' ') : ''
            if (target.includes('email')) {
                return NextResponse.json({
                    success: false,
                    message: 'Email sudah terdaftar.',
                    fieldErrors: { email: 'Email ini sudah digunakan.' },
                }, { status: 409 })
            }
            return NextResponse.json({
                success: false,
                message: 'NIK sudah terdaftar.',
                fieldErrors: { nik: 'NIK ini sudah terdaftar.' },
            }, { status: 409 })
        }

        return NextResponse.json({ success: false, message: 'Terjadi kesalahan saat mendaftarkan nasabah.' }, { status: 500 })
    }
}

export async function DELETE(request) {
    try {
        const session = await getSession(request, ROLES.MANAGER)
        if (!session) return NextResponse.json({ success: false, message: 'Silakan masuk terlebih dahulu.' }, { status: 401 })
        if (session.user.role !== ROLES.MANAGER) {
            return NextResponse.json({ success: false, message: 'Hanya manajer yang dapat menghapus data nasabah.' }, { status: 403 })
        }
        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: 'Format konfirmasi penghapusan tidak valid.' }, { status: 400 })
        }

        const { id, konfirmasiNama, konfirmasiHapus } = body ?? {}
        const nasabahId = typeof id === 'string' ? id.trim() : ''
        const namaKonfirmasi = typeof konfirmasiNama === 'string' ? konfirmasiNama.trim() : ''

        if (!nasabahId || !namaKonfirmasi || konfirmasiHapus !== 'DELETE') {
            return NextResponse.json({
                success: false,
                message: 'Isi nama pemilik rekening dan ketik DELETE dengan huruf kapital.',
            }, { status: 400 })
        }

        const nasabah = await prisma.nasabah.findUnique({
            where: { id: nasabahId },
            select: { id: true, nama: true },
        })

        if (!nasabah) {
            return NextResponse.json({ success: false, message: 'Nasabah tidak ditemukan.' }, { status: 404 })
        }

        if (namaKonfirmasi !== nasabah.nama.trim()) {
            return NextResponse.json({ success: false, message: 'Nama yang diketik tidak sesuai dengan pemilik rekening.' }, { status: 400 })
        }

        await prisma.$transaction(async (tx) => {
            const rekening = await tx.rekening.findMany({
                where: { nasabahId },
                select: { noRekening: true },
            })
            const nomorRekening = rekening.map((item) => item.noRekening)

            if (nomorRekening.length > 0) {
                await tx.transaksi.deleteMany({
                    where: {
                        OR: [
                            { noRekening: { in: nomorRekening } },
                            { tujuanTransfer: { in: nomorRekening } },
                        ],
                    },
                })
            }

            await tx.rekening.deleteMany({ where: { nasabahId } })
            await tx.nasabah.delete({ where: { id: nasabahId } })
        })

        return NextResponse.json({
            success: true,
            message: `Data nasabah ${nasabah.nama} beserta rekening dan riwayat transaksinya berhasil dihapus.`,
        }, { status: 200 })
    } catch (error) {
        unstable_rethrow(error)
        console.error('Gagal menghapus data nasabah:', error)
        return NextResponse.json({ success: false, message: 'Terjadi kesalahan saat menghapus data nasabah.' }, { status: 500 })
    }
}
