import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import prisma from "../../../src/lib/prisma"
import {
    clearSessionCookie,
    createSession,
    getCookieToken,
    getSession,
    hashPassword,
    hashToken,
    isSameSecret,
    normalizeUsername,
    ROLES,
    setSessionCookie,
    verifyPassword,
} from "../../../src/lib/auth"
import {
    isValidEmail,
    isValidIdrAmount,
    isValidIndonesianPhone,
    isValidNik,
} from "../../../src/lib/customer-validation"
import { isOutboundEmailConfigured, sendOutboundEmail } from "../../../src/lib/email"

const ROLE_NAMES = new Set(Object.values(ROLES))
const ACCOUNT_CLAIM_TTL_MS = 10 * 60 * 1000
const ACCOUNT_CLAIM_EMAIL_DELAY_MS = 60 * 1000
const ACCOUNT_CLAIM_MAX_ATTEMPTS = 5
const PASSWORD_RESET_TTL_MS = 10 * 60 * 1000
const PASSWORD_RESET_EMAIL_DELAY_MS = 60 * 1000
const PASSWORD_RESET_MAX_ATTEMPTS = 5

function clean(value) {
    return typeof value === "string" ? value.trim() : ""
}

function responseError(message, status = 400) {
    return NextResponse.json({ success: false, message }, { status })
}

function publicUser(user) {
    return {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        pinActive: Boolean(user.pinHash),
        pinUpdatedAt: user.pinUpdatedAt,
        nasabah: user.nasabah
            ? {
                id: user.nasabah.id,
                nama: user.nasabah.nama,
                email: user.nasabah.email,
                rekening: user.nasabah.rekening,
            }
            : null,
    }
}

async function createLoginResponse(user, request) {
    const { token, expiresAt } = await createSession(user.id)
    const response = NextResponse.json({
        success: true,
        user: publicUser(user),
        ...(request.headers.get("x-danaalir-client") === "mobile" ? { token } : {}),
        expiresAt,
    })
    return setSessionCookie(response, token, user.role)
}

function hashClaimCode(code) {
    return createHash("sha256").update(code).digest("hex")
}

async function requestAccountClaimCode(body) {
    const noRekening = clean(body?.noRekening)
    if (!noRekening) return responseError("Masukkan nomor rekening.")
    if (!isOutboundEmailConfigured()) {
        return responseError("Verifikasi email belum dikonfigurasi. Hubungi pengelola DanaAlir.", 503)
    }

    try {
        const account = await prisma.rekening.findUnique({
            where: { noRekening },
            include: { nasabah: { include: { user: true } } },
        })
        if (
            !account ||
            account.status !== "AKTIF" ||
            !isValidEmail(account.nasabah.email ?? "") ||
            account.nasabah.user
        ) {
            return NextResponse.json({
                success: true,
                message: "Jika rekening memenuhi syarat, kode verifikasi dikirim ke email yang tercatat.",
            })
        }

        const now = new Date()
        const previousClaim = await prisma.accountClaim.findUnique({ where: { noRekening } })
        if (previousClaim && now.getTime() - previousClaim.createdAt.getTime() < ACCOUNT_CLAIM_EMAIL_DELAY_MS) {
            return NextResponse.json({
                success: true,
                message: "Jika rekening memenuhi syarat, kode verifikasi dikirim ke email yang tercatat.",
            })
        }

        const code = String(randomInt(100_000, 1_000_000))
        await prisma.accountClaim.upsert({
            where: { noRekening },
            create: {
                noRekening,
                codeHash: hashClaimCode(code),
                expiresAt: new Date(now.getTime() + ACCOUNT_CLAIM_TTL_MS),
                createdAt: now,
            },
            update: {
                codeHash: hashClaimCode(code),
                attempts: 0,
                expiresAt: new Date(now.getTime() + ACCOUNT_CLAIM_TTL_MS),
                createdAt: now,
            },
        })

        const delivery = await sendOutboundEmail({
            to: account.nasabah.email,
            subject: "Kode verifikasi akun DanaAlir",
            text: `Kode verifikasi Anda: ${code}\n\nKode berlaku 10 menit dan maksimal 5 kali percobaan. Jangan berikan kode ini kepada siapa pun.`,
        })
        if (!delivery.sent) {
            await prisma.accountClaim.deleteMany({ where: { noRekening } })
            return responseError("Email verifikasi gagal dikirim. Coba lagi atau hubungi pengelola DanaAlir.", 503)
        }

        return NextResponse.json({
            success: true,
            message: "Jika rekening memenuhi syarat, kode verifikasi dikirim ke email yang tercatat.",
        })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal meminta kode aktivasi rekening.")
        return responseError("Kode verifikasi gagal dikirim.", 500)
    }
}

async function requestPasswordReset(body) {
    const email = clean(body?.email).toLowerCase()
    if (!isValidEmail(email)) return responseError("Masukkan email yang valid.")
    if (!isOutboundEmailConfigured()) {
        return responseError("Email Gmail SMTP belum dikonfigurasi di server.", 503)
    }

    try {
        const user = await prisma.user.findFirst({
            where: { email, role: ROLES.CUSTOMER },
            select: { id: true, email: true },
        })
        if (!user) {
            return NextResponse.json({
                success: true,
                message: "Jika email terdaftar, kode reset dikirim ke alamat tersebut.",
            })
        }

        const now = new Date()
        const previous = await prisma.passwordResetChallenge.findUnique({ where: { userId: user.id } })
        if (previous && now.getTime() - previous.createdAt.getTime() < PASSWORD_RESET_EMAIL_DELAY_MS) {
            return NextResponse.json({
                success: true,
                message: "Jika email terdaftar, kode reset dikirim ke alamat tersebut.",
            })
        }

        const code = String(randomInt(100_000, 1_000_000))
        await prisma.passwordResetChallenge.upsert({
            where: { userId: user.id },
            create: {
                userId: user.id,
                codeHash: hashClaimCode(code),
                expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
                createdAt: now,
            },
            update: {
                codeHash: hashClaimCode(code),
                attempts: 0,
                expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
                createdAt: now,
            },
        })

        const delivery = await sendOutboundEmail({
            to: user.email,
            subject: "Kode reset kata sandi DanaAlir",
            text: `Kode reset kata sandi Anda: ${code}\n\nKode berlaku 10 menit dan maksimal 5 kali percobaan. Jangan berikan kode ini kepada siapa pun.`,
        })
        if (!delivery.sent) {
            await prisma.passwordResetChallenge.deleteMany({ where: { userId: user.id } })
            return responseError("Email reset gagal dikirim. Periksa Gmail SMTP server.", 503)
        }

        return NextResponse.json({
            success: true,
            message: "Jika email terdaftar, kode reset dikirim ke alamat tersebut.",
        })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal meminta kode reset kata sandi.")
        return responseError("Permintaan reset kata sandi gagal.", 500)
    }
}

async function completePasswordReset(body) {
    const email = clean(body?.email).toLowerCase()
    const code = clean(body?.code)
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : ""
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
        return responseError("Email atau kode OTP tidak valid.")
    }
    if (newPassword.length < 10 || newPassword.length > 200) {
        return responseError("Kata sandi baru harus berisi 10–200 karakter.")
    }

    try {
        const user = await prisma.user.findFirst({
            where: { email, role: ROLES.CUSTOMER },
            select: { id: true },
        })
        if (!user) return responseError("Kode OTP tidak valid atau kedaluwarsa.", 400)

        const challenge = await prisma.passwordResetChallenge.findUnique({ where: { userId: user.id } })
        if (!challenge || challenge.expiresAt <= new Date()) {
            if (challenge) await prisma.passwordResetChallenge.deleteMany({ where: { userId: user.id } })
            return responseError("Kode OTP tidak valid atau kedaluwarsa.", 400)
        }
        if (challenge.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
            await prisma.passwordResetChallenge.deleteMany({ where: { userId: user.id } })
            return responseError("Batas percobaan tercapai. Minta kode baru.", 429)
        }

        const expected = Buffer.from(challenge.codeHash, "hex")
        const provided = Buffer.from(hashClaimCode(code), "hex")
        const codeMatches = expected.length === provided.length && timingSafeEqual(expected, provided)
        if (!codeMatches) {
            const updated = await prisma.passwordResetChallenge.update({
                where: { userId: user.id },
                data: { attempts: { increment: 1 } },
            })
            if (updated.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
                await prisma.passwordResetChallenge.deleteMany({ where: { userId: user.id } })
                return responseError("Batas percobaan tercapai. Minta kode baru.", 429)
            }
            return responseError("Kode OTP tidak cocok.")
        }

        const passwordHash = await hashPassword(newPassword)
        await prisma.$transaction([
            prisma.user.update({
                where: { id: user.id },
                data: { passwordHash },
            }),
            prisma.session.deleteMany({ where: { userId: user.id } }),
            prisma.passwordResetChallenge.delete({ where: { userId: user.id } }),
        ])
        return NextResponse.json({
            success: true,
            message: "Kata sandi berhasil direset. Masuk dengan kata sandi baru.",
        })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal menyelesaikan reset kata sandi.")
        return responseError("Reset kata sandi gagal diproses.", 500)
    }
}

async function claimExistingAccount(request, body, username, password) {
    const noRekening = clean(body?.noRekening)
    const code = clean(body?.code)
    if (!noRekening || !/^\d{6}$/.test(code)) {
        return responseError("Masukkan nomor rekening dan kode enam digit.")
    }

    try {
        const claim = await prisma.accountClaim.findUnique({ where: { noRekening } })
        if (!claim || claim.expiresAt <= new Date()) {
            if (claim) await prisma.accountClaim.deleteMany({ where: { noRekening } })
            return responseError("Kode tidak berlaku. Minta kode baru melalui email.", 400)
        }
        if (claim.attempts >= ACCOUNT_CLAIM_MAX_ATTEMPTS) {
            await prisma.accountClaim.deleteMany({ where: { noRekening } })
            return responseError("Batas percobaan tercapai. Minta kode baru.", 429)
        }

        const expected = Buffer.from(claim.codeHash, "hex")
        const provided = Buffer.from(hashClaimCode(code), "hex")
        const codeMatches = expected.length === provided.length && timingSafeEqual(expected, provided)
        if (!codeMatches) {
            const updated = await prisma.accountClaim.update({
                where: { noRekening },
                data: { attempts: { increment: 1 } },
            })
            if (updated.attempts >= ACCOUNT_CLAIM_MAX_ATTEMPTS) {
                await prisma.accountClaim.deleteMany({ where: { noRekening } })
                return responseError("Batas percobaan tercapai. Minta kode baru.", 429)
            }
            return responseError("Kode verifikasi tidak cocok.")
        }

        const passwordHash = await hashPassword(password)
        const user = await prisma.$transaction(async (tx) => {
            const account = await tx.rekening.findUnique({
                where: { noRekening },
                include: { nasabah: true },
            })
            if (!account || account.status !== "AKTIF" || !isValidEmail(account.nasabah.email ?? "")) {
                throw new Error("ACCOUNT_CLAIM_UNAVAILABLE")
            }
            if (await tx.user.findUnique({ where: { nasabahId: account.nasabahId } })) {
                throw new Error("ACCOUNT_ALREADY_LINKED")
            }

            const createdUser = await tx.user.create({
                data: {
                    username,
                    email: account.nasabah.email.toLowerCase(),
                    passwordHash,
                    role: ROLES.CUSTOMER,
                    nasabahId: account.nasabahId,
                },
                include: { nasabah: { include: { rekening: true } } },
            })
            const verifiedAt = new Date()
            await tx.pinChallenge.create({
                data: {
                    userId: createdUser.id,
                    codeHash: hashClaimCode(randomBytes(32).toString("hex")),
                    verifiedAt,
                    expiresAt: new Date(verifiedAt.getTime() + ACCOUNT_CLAIM_TTL_MS),
                    createdAt: verifiedAt,
                },
            })
            await tx.accountClaim.delete({ where: { noRekening } })
            return createdUser
        })

        return createLoginResponse(user, request)
    } catch (error) {
        unstable_rethrow(error)
        if (error?.code === "P2002") return responseError("Username atau rekening sudah terhubung ke akun lain.", 409)
        if (error.message === "ACCOUNT_ALREADY_LINKED") return responseError("Rekening ini sudah terhubung ke akun mobile.", 409)
        if (error.message === "ACCOUNT_CLAIM_UNAVAILABLE") return responseError("Rekening tidak dapat dihubungkan. Hubungi pengelola DanaAlir.", 403)
        const errorCode = typeof error?.code === "string" ? error.code : error?.name || "UNKNOWN"
        const safeMessage = typeof error?.message === "string"
            ? error.message.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]").slice(0, 240)
            : "No error details."
        console.error("Gagal mengaktifkan akun rekening:", errorCode, safeMessage)
        if (["P2021", "P2022"].includes(error?.code)) {
            return responseError("Skema database belum lengkap. Jalankan migrasi terbaru dengan `npm exec prisma -- migrate deploy`.", 500)
        }
        return responseError("Aktivasi akun gagal diproses.", 500)
    }
}

export async function GET(request) {
    try {
        const requestedRole = new URL(request.url).searchParams.get("role")?.toUpperCase()
        const expectedRole = ROLE_NAMES.has(requestedRole) ? requestedRole : undefined
        const session = await getSession(request, expectedRole)
        if (!session) return responseError("Sesi tidak valid atau sudah berakhir.", 401)
        return NextResponse.json({ success: true, user: publicUser(session.user) })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memeriksa sesi:", error)
        return responseError("Sesi tidak dapat diperiksa.", 500)
    }
}

export async function POST(request) {
    let body
    try {
        body = await request.json()
    } catch {
        return responseError("Format data tidak valid.")
    }

    const action = clean(body?.action)
    const role = clean(body?.role).toUpperCase()
    if (!ROLE_NAMES.has(role)) return responseError("Periksa pilihan akun.")
    if (action === "request-password-reset") {
        if (role !== ROLES.CUSTOMER) return responseError("Reset mandiri hanya tersedia untuk nasabah.", 403)
        return requestPasswordReset(body)
    }
    if (action === "complete-password-reset") {
        if (role !== ROLES.CUSTOMER) return responseError("Reset mandiri hanya tersedia untuk nasabah.", 403)
        return completePasswordReset(body)
    }
    if (action === "begin-account-claim") {
        if (role !== ROLES.CUSTOMER) return responseError("Aksi ini hanya untuk nasabah.", 403)
        return requestAccountClaimCode(body)
    }

    const usernameInput = typeof body?.username === "string" ? body.username.trim() : ""
    if (action === "login" && usernameInput !== usernameInput.toLowerCase()) {
        return responseError("Username harus menggunakan huruf kecil.")
    }
    const username = normalizeUsername(usernameInput, role)
    const password = typeof body?.password === "string" ? body.password : ""

    if (!username) {
        return responseError("Periksa pilihan akun dan format username.")
    }
    if (password.length < 10 || password.length > 200) {
        return responseError("Kata sandi harus berisi 10–200 karakter.")
    }

    if (action === "login") {
        try {
            const user = await prisma.user.findUnique({
                where: { username },
                include: {
                    nasabah: { include: { rekening: true } },
                },
            })

            if (!user || user.role !== role || !(await verifyPassword(password, user.passwordHash))) {
                return responseError("Username atau kata sandi tidak cocok.", 401)
            }
            return createLoginResponse(user, request)
        } catch (error) {
            unstable_rethrow(error)
            console.error("Gagal masuk:", error)
            return responseError("Login belum dapat diproses.", 500)
        }
    }

    if (action === "claim-account") {
        if (role !== ROLES.CUSTOMER) return responseError("Aksi ini hanya untuk nasabah.", 403)
        return claimExistingAccount(request, body, username, password)
    }

    if (action !== "register") return responseError("Aksi autentikasi tidak dikenal.")
    if (role === ROLES.CUSTOMER && Boolean(body?.existingAccount)) {
        return responseError("Untuk rekening lama, gunakan verifikasi kode email.", 400)
    }

    const email = clean(body?.email).toLowerCase()
    if (!isValidEmail(email)) return responseError("Masukkan alamat email yang valid.")

    if (role === ROLES.MANAGER && !isSameSecret(body?.registrationCode, process.env.MANAGER_REGISTRATION_CODE)) {
        return responseError("Kode pendaftaran manajer tidak tersedia atau tidak cocok.", 403)
    }
    if (role === ROLES.ADMIN && !isSameSecret(body?.registrationCode, process.env.OJKBI_ADMIN_REGISTRATION_CODE)) {
        return responseError("Kode pendaftaran administrator tidak tersedia atau tidak cocok.", 403)
    }

    if (role === ROLES.CUSTOMER) {
        const nama = clean(body?.nama)
        const nik = clean(body?.nik)
        const telepon = clean(body?.telepon)
        const saldoAwal = Number(body?.saldoAwal)
        const noRekening = clean(body?.noRekening)
        const existingAccount = Boolean(body?.existingAccount)

        if (!nama || !isValidNik(nik) || !isValidIndonesianPhone(telepon)) {
            return responseError("Nama, NIK, dan nomor telepon harus valid.")
        }
        if (!existingAccount && !isValidIdrAmount(saldoAwal)) {
            return responseError("Setoran awal harus berupa angka nol atau lebih.")
        }
        if (existingAccount && !noRekening) {
            return responseError("Nomor rekening wajib diisi untuk menghubungkan rekening.")
        }

        try {
            const passwordHash = await hashPassword(password)
            const user = await prisma.$transaction(async (tx) => {
                let nasabah

                if (existingAccount) {
                    const rekening = await tx.rekening.findUnique({
                        where: { noRekening },
                        include: { nasabah: true },
                    })
                    if (
                        !rekening ||
                        rekening.status !== "AKTIF" ||
                        rekening.nasabah.nik !== nik ||
                        rekening.nasabah.telepon !== telepon
                    ) {
                        throw new Error("ACCOUNT_LINK_MISMATCH")
                    }
                    if (await tx.user.findUnique({ where: { nasabahId: rekening.nasabahId } })) {
                        throw new Error("ACCOUNT_ALREADY_LINKED")
                    }
                    if (rekening.nasabah.email && rekening.nasabah.email.toLowerCase() !== email) {
                        throw new Error("ACCOUNT_EMAIL_MISMATCH")
                    }
                    nasabah = await tx.nasabah.update({
                        where: { id: rekening.nasabahId },
                        data: { email },
                    })
                } else {
                    const initialDepositPending = saldoAwal >= 20_000_000
                    nasabah = await tx.nasabah.create({
                        data: {
                            nama,
                            nik,
                            telepon,
                            email,
                            rekening: {
                                create: {
                                    noRekening: `ACC${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`,
                                    saldo: initialDepositPending ? 0 : saldoAwal,
                                    status: "AKTIF",
                                    ...(saldoAwal > 0 ? {
                                        transaksi: {
                                            create: {
                                                jenis: "SETOR",
                                                nominal: saldoAwal,
                                                status: initialDepositPending ? "PENDING_APPROVAL" : "SUKSES",
                                                mencurigakan: initialDepositPending,
                                                alasanMencurigakan: initialDepositPending
                                                    ? "Setoran awal mencapai ambang pemeriksaan Rp20.000.000."
                                                    : null,
                                            },
                                        },
                                    } : {}),
                                },
                            },
                        },
                    })
                }

                return tx.user.create({
                    data: {
                        username,
                        email,
                        passwordHash,
                        role,
                        nasabahId: nasabah.id,
                    },
                    include: { nasabah: { include: { rekening: true } } },
                })
            })

            await sendOutboundEmail({
                to: email,
                subject: "Selamat datang di DanaAlir",
                text: `Halo ${nama}, akun mobile DanaAlir Anda berhasil dibuat.${saldoAwal >= 20_000_000 ? " Setoran awal Anda mencapai ambang pemeriksaan Rp20.000.000 dan belum masuk ke saldo tersedia." : ""} Jika Anda tidak melakukan pendaftaran ini, hubungi Call Center DanaAlir di 140507.`,
            }).catch(() => ({ sent: false }))
            return createLoginResponse(user, request)
        } catch (error) {
            unstable_rethrow(error)
            if (error?.code === "P2002") return responseError("Username, email, NIK, atau rekening sudah terdaftar.", 409)
            if (error.message === "ACCOUNT_LINK_MISMATCH") return responseError("Data rekening tidak cocok dengan identitas yang dimasukkan.", 403)
            if (error.message === "ACCOUNT_ALREADY_LINKED") return responseError("Rekening ini sudah terhubung ke akun mobile.", 409)
            if (error.message === "ACCOUNT_EMAIL_MISMATCH") return responseError("Email tidak cocok dengan data rekening. Hubungi manajer untuk verifikasi.", 403)
            console.error("Gagal mendaftarkan nasabah:", error)
            return responseError("Pendaftaran nasabah gagal diproses.", 500)
        }
    }

    try {
        const user = await prisma.user.create({
            data: {
                username,
                email,
                passwordHash: await hashPassword(password),
                role,
            },
        })
        return createLoginResponse(user, request)
    } catch (error) {
        unstable_rethrow(error)
        if (error?.code === "P2002") return responseError("Username atau email sudah terdaftar.", 409)
        console.error("Gagal membuat akun staf:", error)
        return responseError("Pendaftaran akun gagal diproses.", 500)
    }
}

export async function DELETE(request) {
    try {
        const requestedRole = new URL(request.url).searchParams.get("role")?.toUpperCase()
        const expectedRole = ROLE_NAMES.has(requestedRole) ? requestedRole : undefined
        const session = await getSession(request, expectedRole)
        const token = session?.token ?? getCookieToken(request, expectedRole)
        if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } })
        return clearSessionCookie(NextResponse.json({ success: true }), expectedRole ?? session?.user.role)
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal keluar:", error)
        return responseError("Logout gagal diproses.", 500)
    }
}
