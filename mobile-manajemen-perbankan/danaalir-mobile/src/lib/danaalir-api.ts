import { Platform } from "react-native"
import * as SecureStore from "expo-secure-store"

export type Account = {
  noRekening: string
  saldo: number
  saldoDitahan: number
  status: string
}

export type Customer = {
  id: string
  nama: string
  email: string | null
  rekening: Account[]
}

export type User = {
  id: string
  username: string
  email: string
  role: "CUSTOMER" | "MANAGER" | "ADMIN"
  pinActive: boolean
  pinUpdatedAt: string | null
  nasabah: Customer | null
}

export type Transaction = {
  id: string
  noRekening: string
  jenis: string
  nominal: number
  tujuanTransfer: string | null
  waktu: string
  status: string
  mencurigakan: boolean
}

export type DestinationAccount = {
  noRekening: string
  nasabah: { nama: string }
}

const SESSION_KEY = "danaalir.session"
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim()
const API_BASE_URL = configuredApiUrl
  ? configuredApiUrl.replace(/\/+$/, "")
  : Platform.OS === "web" ? "http://localhost:3000" : ""

export function getApiBaseUrl() {
  return API_BASE_URL
}

async function tokenStorage(action: "get" | "set" | "delete", value?: string) {
  if (Platform.OS === "web") {
    if (typeof localStorage === "undefined") return null
    if (action === "get") return localStorage.getItem(SESSION_KEY)
    if (action === "set" && value) localStorage.setItem(SESSION_KEY, value)
    if (action === "delete") localStorage.removeItem(SESSION_KEY)
    return null
  }

  if (action === "get") return SecureStore.getItemAsync(SESSION_KEY)
  if (action === "set" && value) await SecureStore.setItemAsync(SESSION_KEY, value)
  if (action === "delete") await SecureStore.deleteItemAsync(SESSION_KEY)
  return null
}

export async function getSavedToken() {
  return tokenStorage("get")
}

export async function saveToken(token: string) {
  await tokenStorage("set", token)
}

export async function removeToken() {
  await tokenStorage("delete")
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE"
    token?: string | null
    body?: unknown
    mobileClient?: boolean
  } = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error("Atur EXPO_PUBLIC_API_URL ke alamat server DanaAlir sebelum masuk.")
  }

  const headers: Record<string, string> = { Accept: "application/json" }
  if (options.body !== undefined) headers["Content-Type"] = "application/json"
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  if (options.mobileClient) headers["X-DanaAlir-Client"] = "mobile"

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const result = await response.json().catch(() => null)

  if (!response.ok || !result?.success) {
    throw new Error(result?.message || `Server DanaAlir merespons ${response.status}.`)
  }
  return result as T
}

export async function login(username: string, password: string) {
  return apiRequest<{ success: true; user: User; token: string }>("/api/auth", {
    method: "POST",
    body: { action: "login", role: "CUSTOMER", username, password },
    mobileClient: true,
  })
}

export async function requestPasswordReset(email: string) {
  return apiRequest<{ success: true; message: string }>("/api/auth", {
    method: "POST",
    body: { action: "request-password-reset", role: "CUSTOMER", email },
    mobileClient: true,
  })
}

export async function completePasswordReset(payload: {
  email: string
  code: string
  newPassword: string
}) {
  return apiRequest<{ success: true; message: string }>("/api/auth", {
    method: "POST",
    body: { action: "complete-password-reset", role: "CUSTOMER", ...payload },
    mobileClient: true,
  })
}

export async function registerCustomer(payload: {
  username: string
  password: string
  nama: string
  nik: string
  telepon: string
  email: string
  saldoAwal?: string
  existingAccount: boolean
  noRekening?: string
}) {
  return apiRequest<{ success: true; user: User; token: string }>("/api/auth", {
    method: "POST",
    body: { action: "register", role: "CUSTOMER", ...payload },
    mobileClient: true,
  })
}

export async function requestAccountClaimCode(noRekening: string) {
  return apiRequest<{ success: true; message: string }>("/api/auth", {
    method: "POST",
    body: {
      action: "begin-account-claim",
      role: "CUSTOMER",
      noRekening,
    },
    mobileClient: true,
  })
}

export async function claimExistingAccount(payload: {
  noRekening: string
  code: string
  username: string
  password: string
}) {
  return apiRequest<{ success: true; user: User; token: string }>("/api/auth", {
    method: "POST",
    body: {
      action: "claim-account",
      role: "CUSTOMER",
      ...payload,
    },
    mobileClient: true,
  })
}

export async function getCurrentUser(token: string) {
  return apiRequest<{ success: true; user: User }>("/api/auth", { token })
}

export async function getTransactions(token: string) {
  return apiRequest<{ success: true; data: Transaction[] }>("/api/transaksi", { token })
}

export async function getDestinationAccounts(token: string) {
  return apiRequest<{ success: true; data: DestinationAccount[] }>("/api/rekening/tujuan", { token })
}

export async function createTransaction(
  token: string,
  body: { noRekening: string; jenis: string; nominal: number; pin: string; tujuanTransfer?: string },
) {
  return apiRequest<{ success: true; message: string; data: Transaction }>("/api/transaksi", {
    method: "POST",
    token,
    body,
  })
}

export async function requestPinCode(token: string) {
  return apiRequest<{ success: true; message: string; verified?: boolean }>("/api/pin", {
    method: "POST",
    token,
    body: { action: "request-code" },
  })
}

export async function verifyPinCode(token: string, code: string) {
  return apiRequest<{ success: true; message: string }>("/api/pin", {
    method: "POST",
    token,
    body: { action: "verify-code", code },
  })
}

export async function saveTransactionPin(token: string, pin: string, confirmPin: string) {
  return apiRequest<{ success: true; message: string }>("/api/pin", {
    method: "POST",
    token,
    body: { action: "set-pin", pin, confirmPin },
  })
}
