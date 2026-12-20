import { createHash, randomBytes, timingSafeEqual, pbkdf2 as pbkdf2Callback } from "node:crypto"
import { promisify } from "node:util"
import { NextResponse } from "next/server"
import prisma from "@/src/lib/prisma"

const pbkdf2 = promisify(pbkdf2Callback)
const PASSWORD_ITERATIONS = 210_000
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
const SESSION_COOKIE: Record<string, string> = {
  CUSTOMER: "danaalir_customer_session",
  MANAGER: "danaalir_manager_session",
  ADMIN: "danaalir_admin_session",
}

export const ROLES = {
  CUSTOMER: "CUSTOMER",
  MANAGER: "MANAGER",
  ADMIN: "ADMIN",
} as const

const ROLE_SUFFIX: Record<string, string> = {
  [ROLES.CUSTOMER]: "mobilensbh-danaalir",
  [ROLES.MANAGER]: "manajer-danaalir",
  [ROLES.ADMIN]: "administrator-ojkbi",
}

export function normalizeUsername(value: unknown, role: string) {
  if (typeof value !== "string" || !ROLE_SUFFIX[role]) return null

  const suffix = `@${ROLE_SUFFIX[role]}`
  const localPart = value.trim().replace(new RegExp(`${suffix}$`, "i"), "")
  if (!/^[a-zA-Z0-9._-]{3,30}$/.test(localPart)) return null
  return `${localPart.toLowerCase()}${suffix}`
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const derivedKey = await pbkdf2(password, salt, PASSWORD_ITERATIONS, 32, "sha256")
  return `pbkdf2$${PASSWORD_ITERATIONS}$${salt.toString("hex")}$${derivedKey.toString("hex")}`
}

export async function verifyPassword(password: string, storedHash: string) {
  const [algorithm, iterationsValue, saltHex, keyHex] = storedHash.split("$")
  if (algorithm !== "pbkdf2" || !iterationsValue || !saltHex || !keyHex) return false

  const iterations = Number(iterationsValue)
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) return false

  const expected = Buffer.from(keyHex, "hex")
  const derived = await pbkdf2(password, Buffer.from(saltHex, "hex"), iterations, expected.length, "sha256")
  return expected.length === derived.length && timingSafeEqual(expected, derived)
}

export function isSameSecret(value: unknown, expected: string | undefined) {
  if (typeof value !== "string" || !expected) return false
  const actualBytes = Buffer.from(value)
  const expectedBytes = Buffer.from(expected)
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes)
}

function getCookieValue(cookieHeader: string, cookieName: string) {
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
  return entry ? decodeURIComponent(entry.slice(cookieName.length + 1)) : null
}

function getRequestToken(request: Request, expectedRole?: string) {
  const authorization = request.headers.get("authorization")
  if (authorization?.startsWith("Bearer ")) return authorization.slice(7).trim()

  const cookieHeader = request.headers.get("cookie") ?? ""
  if (expectedRole && SESSION_COOKIE[expectedRole]) {
    return getCookieValue(cookieHeader, SESSION_COOKIE[expectedRole])
      ?? getCookieValue(cookieHeader, "danaalir_session")
  }

  return (
    getCookieValue(cookieHeader, SESSION_COOKIE.MANAGER)
    ?? getCookieValue(cookieHeader, SESSION_COOKIE.ADMIN)
    ?? getCookieValue(cookieHeader, SESSION_COOKIE.CUSTOMER)
    ?? getCookieValue(cookieHeader, "danaalir_session")
  )
}

export async function getSession(request: Request, expectedRole?: string) {
  const token = getRequestToken(request, expectedRole)
  if (!token) return null

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: {
          nasabah: {
            include: { rekening: true },
          },
        },
      },
    },
  })

  if (!session) return null
  if (expectedRole && session.user.role !== expectedRole) return null
  if (session.expiresAt <= new Date()) {
    await prisma.session.deleteMany({ where: { id: session.id } })
    return null
  }

  return { ...session, token }
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS)

  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
    },
  })

  return { token, expiresAt }
}

export function setSessionCookie(response: NextResponse, token: string, role: string) {
  const cookieName = SESSION_COOKIE[role]
  if (!cookieName) return response
  response.cookies.set(cookieName, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: Math.floor(SESSION_LIFETIME_MS / 1000),
    secure: process.env.NODE_ENV === "production",
  })
  return response
}

export function clearSessionCookie(response: NextResponse, role?: string) {
  const cookieNames = role && SESSION_COOKIE[role]
    ? [SESSION_COOKIE[role], "danaalir_session"]
    : ["danaalir_session", ...Object.values(SESSION_COOKIE)]
  for (const cookieName of cookieNames) {
    response.cookies.set(cookieName, "", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 0,
      secure: process.env.NODE_ENV === "production",
    })
  }
  return response
}

export function getCookieToken(request: Request, expectedRole?: string) {
  return getRequestToken(request, expectedRole)
}
