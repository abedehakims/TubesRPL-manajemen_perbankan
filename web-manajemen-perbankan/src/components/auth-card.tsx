"use client"

import { useState } from "react"
import Link from "next/link"

type StaffRole = "MANAGER" | "ADMIN"

type AuthUser = {
  id: string
  username: string
  email: string
  role: StaffRole
}

const ROLE_COPY: Record<StaffRole, { title: string; suffix: string; eyebrow: string }> = {
  MANAGER: {
    title: "DanaAlir Manager",
    suffix: "@manajer-danaalir",
    eyebrow: "RUANG OPERASIONAL",
  },
  ADMIN: {
    title: "Portal OJK & BI",
    suffix: "@administrator-ojkbi",
    eyebrow: "RUANG PENGAWASAN",
  },
}

export function AuthCard({
  role,
  onAuthenticated,
}: {
  role: StaffRole
  onAuthenticated: (user: AuthUser) => void
}) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [username, setUsername] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [registrationCode, setRegistrationCode] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const copy = ROLE_COPY[role]

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")
    setBusy(true)

    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          role,
          username,
          email,
          password,
          registrationCode,
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        setMessage(result.message || "Permintaan tidak dapat diproses.")
        return
      }
      onAuthenticated(result.user)
    } catch {
      setMessage("Koneksi ke server gagal. Periksa jaringan lalu coba lagi.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-intro" aria-labelledby="auth-title">
        <Link className="brand auth-brand" href="/" aria-label="DanaAlir">
          <span className="brand-mark" aria-hidden="true">
            <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
              <path d="m3 9 9-6 9 6M4 10h16M5 10v9m4-9v9m6-9v9m4-9v9M3 21h18" />
            </svg>
          </span>
          <span className="brand-copy"><strong>DanaAlir</strong><small>Banking workspace</small></span>
        </Link>
        <p className="eyebrow">{copy.eyebrow}</p>
        <h1 id="auth-title">{copy.title}</h1>
        <p>
          {role === "MANAGER"
            ? "Kelola nasabah, transaksi, tindak lanjut, dan laporan dari satu ruang kerja."
            : "Tinjau laporan dan transaksi yang dikirim ke portal pengawasan internal."}
        </p>
        {role === "ADMIN" && (
          <p className="auth-demo-note">
            Portal ini hanya untuk alur demo administrator internal.
          </p>
        )}
      </section>

      <section className="panel auth-panel" aria-labelledby="auth-form-title">
        <div className="panel-heading">
          <span className="panel-icon" aria-hidden="true">
            <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
              <rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
            </svg>
          </span>
          <div>
            <p className="eyebrow">{mode === "login" ? "AKSES AMAN" : "BUAT AKUN"}</p>
            <h2 id="auth-form-title">{mode === "login" ? "Masuk ke akun" : "Daftar akun staf"}</h2>
          </div>
        </div>
        <p className="panel-description">
          Username Anda akan disimpan dengan akhiran <strong>{copy.suffix}</strong>.
        </p>

        <form className="form-stack" onSubmit={submit}>
          <div className="form-field">
            <label htmlFor="staff-username">Username</label>
            <input
              autoCapitalize="none"
              autoComplete="username"
              id="staff-username"
              maxLength={30}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Contoh: nama.anda"
              required
              value={username}
            />
            <span className="field-hint">Gunakan huruf kecil. Login: {username.trim() || "username"}{copy.suffix}</span>
          </div>
          {mode === "register" && (
            <>
              <div className="form-field">
                <label htmlFor="staff-email">Email resmi</label>
                <input
                  autoComplete="email"
                  id="staff-email"
                  inputMode="email"
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nama@instansi.go.id"
                  required
                  type="email"
                  value={email}
                />
              </div>
              <div className="form-field">
                <label htmlFor="staff-code">Kode pendaftaran</label>
                <input
                  autoComplete="off"
                  id="staff-code"
                  onChange={(event) => setRegistrationCode(event.target.value)}
                  required
                  type="password"
                  value={registrationCode}
                />
                <span className="field-hint">Minta kode dari tim pengelola DanaAlir.</span>
                <a className="auth-request-code" href="tel:140507">
                  Minta kode lewat Call Center · 140507 <br/> (Untuk sementara pakai .env) 
                </a>
                <span className="field-hint">Panggilan membuka aplikasi telepon; kode tidak dikirim otomatis.</span>
              </div>
            </>
          )}
          <div className="form-field">
            <label htmlFor="staff-password">Kata sandi</label>
            <input
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              id="staff-password"
              minLength={10}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            {mode === "register" && <span className="field-hint">Gunakan sedikitnya 10 karakter.</span>}
          </div>
          {message && <p className="auth-message" role="alert">{message}</p>}
          <button className="primary-button" disabled={busy} type="submit">
            {busy ? "Memproses…" : mode === "login" ? "Masuk" : "Daftar dan masuk"}
          </button>
        </form>

        <div className="auth-switch">
          <span>{mode === "login" ? "Belum punya akun staf?" : "Sudah punya akun?"}</span>
          <button
            className="auth-link"
            disabled={busy}
            onClick={() => {
              setMode((current) => current === "login" ? "register" : "login")
              setMessage("")
            }}
            type="button"
          >
            {mode === "login" ? "Daftar" : "Masuk"}
          </button>
        </div>
        {role === "MANAGER" ? (
          <Link className="auth-role-link" href="/administrator">Masuk sebagai administrator OJK/BI</Link>
        ) : (
          <Link className="auth-role-link" href="/">Kembali ke portal manajer</Link>
        )}
      </section>
    </main>
  )
}
