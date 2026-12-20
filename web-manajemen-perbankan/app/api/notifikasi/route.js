import prisma from "../../../src/lib/prisma"
import { getSession, ROLES } from "../../../src/lib/auth"
import { NextResponse } from "next/server"
import { unstable_rethrow } from "next/navigation"

export async function GET(request) {
    try {
        const requestedRole = new URL(request.url).searchParams.get("role")?.toUpperCase()
        const expectedRole = Object.values(ROLES).includes(requestedRole) ? requestedRole : undefined
        const session = await getSession(request, expectedRole)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })

        const where = {
            rolePenerima: session.user.role,
            OR: [{ userId: null }, { userId: session.user.id }],
        }
        const [items, unreadCount] = await Promise.all([
            prisma.notifikasi.findMany({
                where,
                orderBy: { createdAt: "desc" },
                take: 30,
            }),
            prisma.notifikasi.count({ where: { ...where, dibacaAt: null } }),
        ])
        return NextResponse.json({ success: true, data: { items, unreadCount } })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal memuat notifikasi:", error)
        return NextResponse.json({ success: false, message: "Notifikasi tidak dapat dimuat." }, { status: 500 })
    }
}

export async function PATCH(request) {
    try {
        const requestedRole = new URL(request.url).searchParams.get("role")?.toUpperCase()
        const expectedRole = Object.values(ROLES).includes(requestedRole) ? requestedRole : undefined
        const session = await getSession(request, expectedRole)
        if (!session) return NextResponse.json({ success: false, message: "Silakan masuk terlebih dahulu." }, { status: 401 })
        let body
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ success: false, message: "Format permintaan tidak valid." }, { status: 400 })
        }

        const where = {
            rolePenerima: session.user.role,
            OR: [{ userId: null }, { userId: session.user.id }],
            dibacaAt: null,
            ...(typeof body?.id === "string" ? { id: body.id } : {}),
        }
        const result = await prisma.notifikasi.updateMany({
            where,
            data: { dibacaAt: new Date() },
        })
        return NextResponse.json({ success: true, data: { updated: result.count } })
    } catch (error) {
        unstable_rethrow(error)
        console.error("Gagal mengubah status notifikasi:", error)
        return NextResponse.json({ success: false, message: "Status notifikasi gagal diperbarui." }, { status: 500 })
    }
}
