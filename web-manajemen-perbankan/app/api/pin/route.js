import { createHash, randomInt, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"
import prisma from "../../../src/lib/prisma"
import { getSession, hashPassword, ROLES } from "../../../src/lib/auth"
import { isOutboundEmailConfigured, sendOutboundEmail } from "../../../src/lib/email"

const CODE_TTL_MS = 10 * 60 * 1000
const RESEND_DELAY_MS = 60 * 1000
const MAX_CODE_ATTEMPTS = 5

function failure(message, status = 400) {
    return NextResponse.json({ success: false, message }, { status })
}

function hashCode(code) {
    return createHash("sha256").update(code).digest("hex")
}

function codeMatches(code, storedHash) {
    const submitted = Buffer.from(hashCode(code), "hex")
    const expected = Buffer.from(storedHash, "hex")
    return submitted.length === expected.length && timingSafeEqual(submitted, expected)
}

function validPin(pin) {
    if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) return false
    if (/^(\d)\1{5}$/.test(pin)) return false
    return !["012345", "123456", "234567", "345678", "456789", "987654", "876543", "765432", "654321", "543210"].includes(pin)
}

async function sendPinCode(user) {
    const now = new Date()
    const previous = await prisma.pinChallenge.findUnique({ where: { userId: user.id } })
    if (!user.pinHash && previous?.verifiedAt && previous.expiresAt > now) {
        return NextResponse.json({
            success: true,
            verified: true,
            message: "Email rekening sudah diverifikasi. Lanjutkan membuat PIN.",
        })
    }
    if (previous && now.getTime() - previous.createdAt.getTime() < RESEND_DELAY_MS) {
        if (previous.expiresAt > now) {
            return NextResponse.json({
                success: true,
                verified: false,
                message: "Kode OTP sudah dikirim. Masukkan kode yang sama dari email.",
            })
        }
        return failure("Tunggu satu menit sebelum meminta kode baru.", 429)
    }
    if (!isOutboundEmailConfigured()) {
        return failure("Email Gmail SMTP belum dikonfigurasi di server.", 503)
    }

    const code = String(randomInt(100_000, 1_000_000))
    await prisma.pinChallenge.upsert({
        where: { userId: user.id },
        create: {
            userId: user.id,
            codeHash: hashCode(code),
            expiresAt: new Date(now.getTime() + CODE_TTL_MS),
            createdAt: now,
        },
        update: {
            codeHash: hashCode(code),
            attempts: 0,
            verifiedAt: null,
            expiresAt: new Date(now.getTime() + CODE_TTL_MS),
            createdAt: now,
        },
    })

    const delivery = await sendOutboundEmail({
        to: user.email,
        subject: "Kode verifikasi PIN DanaAlir",
        text: `Kode verifikasi PIN Anda: ${code}\n\nKode berlaku 10 menit dan maksimal 5 kali percobaan. Jangan berikan kode ini kepada siapa pun.`,
    })
    if (!delivery.sent) {
        await prisma.pinChallenge.deleteMany({ where: { userId: user.id } })
        return failure("Email OTP gagal dikirim. Periksa konfigurasi Email SMTP server.", 503)
    }

    return NextResponse.json({
        success: true,
        message: "Kode OTP dikirim ke email yang tercatat. Kode berlaku 10 menit.",
    })
}

export async function GET(request) {
    try {
        const session = await getSession(request, ROLES.CUSTOMER)
        if (!session) return failure("Silakan masuk sebagai nasabah.", 401)
        return NextResponse.json({
            success: true,
            data: {
                pinActive: Boolean(session.user.pinHash),
                pinUpdatedAt: session.user.pinUpdatedAt,
                lockedUntil: session.user.pinLockedUntil,
            },
        })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memeriksa status PIN.")
        return failure("Status PIN tidak dapat dimuat.", 500)
    }
}

export async function POST(request) {
    let body
    try {
        body = await request.json()
    } catch {
        return failure("Format permintaan tidak valid.")
    }

    try {
        const action = typeof body?.action === "string" ? body.action : ""
        const session = await getSession(request)
        if (!session) return failure("Silakan masuk terlebih dahulu.", 401)

        if (action === "request-code") {
            let targetUser = null
            if (session.user.role === ROLES.CUSTOMER) {
                targetUser = session.user
            } else if (session.user.role === ROLES.MANAGER && typeof body.nasabahId === "string") {
                targetUser = await prisma.user.findUnique({
                    where: { nasabahId: body.nasabahId },
                    select: { id: true, email: true, role: true, pinHash: true },
                })
            } else {
                return failure("Hanya nasabah atau manajer yang dapat meminta kode PIN.", 403)
            }

            if (!targetUser || targetUser.role !== ROLES.CUSTOMER) {
                return failure("Nasabah belum memiliki akun mobile yang terhubung.", 404)
            }
            if (session.user.role === ROLES.CUSTOMER && targetUser.id !== session.user.id) {
                return failure("Akun tidak cocok.", 403)
            }
            return await sendPinCode(targetUser)
        }

        if (session.user.role !== ROLES.CUSTOMER) {
            return failure("Hanya nasabah yang dapat memverifikasi atau mengubah PIN.", 403)
        }

        if (action === "verify-code") {
            const code = typeof body.code === "string" ? body.code.trim() : ""
            if (!/^\d{6}$/.test(code)) return failure("Masukkan kode OTP enam digit.")

            const challenge = await prisma.pinChallenge.findUnique({ where: { userId: session.user.id } })
            if (!challenge || challenge.expiresAt <= new Date()) {
                if (challenge) await prisma.pinChallenge.deleteMany({ where: { userId: session.user.id } })
                return failure("Kode OTP kedaluwarsa. Minta kode baru.", 400)
            }
            if (challenge.attempts >= MAX_CODE_ATTEMPTS) {
                await prisma.pinChallenge.deleteMany({ where: { userId: session.user.id } })
                return failure("Batas percobaan tercapai. Minta kode baru.", 429)
            }
            if (!codeMatches(code, challenge.codeHash)) {
                const updated = await prisma.pinChallenge.update({
                    where: { userId: session.user.id },
                    data: { attempts: { increment: 1 } },
                })
                if (updated.attempts >= MAX_CODE_ATTEMPTS) {
                    await prisma.pinChallenge.deleteMany({ where: { userId: session.user.id } })
                    return failure("Batas percobaan tercapai. Minta kode baru.", 429)
                }
                return failure("Kode OTP tidak cocok.")
            }

            await prisma.pinChallenge.update({
                where: { userId: session.user.id },
                data: { verifiedAt: new Date() },
            })
            return NextResponse.json({ success: true, message: "Email terverifikasi. Buat PIN baru." })
        }

        if (action === "set-pin") {
            const pin = typeof body.pin === "string" ? body.pin : ""
            const confirmPin = typeof body.confirmPin === "string" ? body.confirmPin : ""
            if (!validPin(pin)) {
                return failure("PIN harus 6 digit dan tidak boleh berupa angka berulang atau berurutan.")
            }
            if (pin !== confirmPin) return failure("PIN dan konfirmasi PIN tidak sama.")

            const challenge = await prisma.pinChallenge.findUnique({ where: { userId: session.user.id } })
            const verifiedRecently = challenge?.verifiedAt &&
                challenge.expiresAt > new Date() &&
                Date.now() - challenge.verifiedAt.getTime() <= CODE_TTL_MS
            if (!challenge || !verifiedRecently) {
                return failure("Verifikasi email diperlukan. Minta dan masukkan kode OTP terlebih dahulu.", 403)
            }

            const pinHash = await hashPassword(pin)
            await prisma.$transaction([
                prisma.user.update({
                    where: { id: session.user.id },
                    data: {
                        pinHash,
                        pinUpdatedAt: new Date(),
                        pinFailedAttempts: 0,
                        pinLockedUntil: null,
                    },
                }),
                prisma.pinChallenge.delete({ where: { userId: session.user.id } }),
            ])
            return NextResponse.json({ success: true, message: "PIN transaksi berhasil disimpan." })
        }

        return failure("Aksi PIN tidak dikenal.")
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memproses PIN.")
        return failure("Permintaan PIN gagal diproses.", 500)
    }
}
