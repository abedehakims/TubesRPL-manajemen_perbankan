"use client"

import { useCallback, useEffect, useState } from "react"
import { AuthCard } from "@/src/components/auth-card"

type Role = "ADMIN"
type User = { id: string; username: string; email: string; role: Role }
type Report = {
  id: string
  target: string
  status: string
  createdAt: string
  manager: { username: string; email: string }
  _count: { items: number }
}
type ReportItem = {
  id: string
  status: string
  catatanAdmin?: string | null
  penjelasanManajer?: string | null
  transaksi: {
    id: string
    noRekening: string
    jenis: string
    nominal: number
    tujuanTransfer?: string | null
    waktu: string
    status: string
    mencurigakan: boolean
    rekening: {
      nasabah: { nama: string; email?: string | null; telepon: string }
    }
  }
}
type ReportDetail = {
  report: Report & { ringkasan: Record<string, unknown> }
  items: ReportItem[]
  counts: Record<string, number>
  total: number
  offset: number
  pageSize: number
}

function currency(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0)
}

function date(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value))
}

function statusLabel(status: string) {
  return ({
    DIAJUKAN: "Menunggu pemeriksaan",
    DALAM_PROSES: "Dalam proses",
    MENUNGGU_REVIEW: "Klarifikasi baru",
    DISETUJUI: "Selesai",
  } as Record<string, string>)[status] ?? status
}

export default function AdministratorPage() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [reports, setReports] = useState<Report[]>([])
  const [unread, setUnread] = useState(0)
  const [detail, setDetail] = useState<ReportDetail | null>(null)
  const [offset, setOffset] = useState(0)
  const [selectAll, setSelectAll] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [excludedIds, setExcludedIds] = useState<string[]>([])
  const [reviewNote, setReviewNote] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)

  const loadReports = useCallback(async () => {
    const response = await fetch("/api/ojk/laporan", { cache: "no-store" })
    const result = await response.json()
    if (!response.ok || !result.success) throw new Error(result.message || "Laporan gagal dimuat.")
    setReports(result.data.reports)
    setUnread(result.data.unreadNotifications)
  }, [])

  const loadDetail = useCallback(async (id: string, nextOffset = 0) => {
    setNotice("")
    const response = await fetch(`/api/ojk/laporan/${id}?offset=${nextOffset}`, { cache: "no-store" })
    const result = await response.json()
    if (!response.ok || !result.success) throw new Error(result.message || "Detail laporan gagal dimuat.")
    setDetail(result.data)
    setOffset(nextOffset)
  }, [])

  useEffect(() => {
    let active = true
    void fetch("/api/auth?role=ADMIN", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json()
        if (active && response.ok && result.user?.role === "ADMIN") setUser(result.user)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!user) return
    const initialTimer = window.setTimeout(() => {
      void loadReports().catch((error) => setNotice(error.message))
    }, 0)
    const timer = window.setInterval(() => {
      void loadReports().catch(() => undefined)
    }, 30_000)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(timer)
    }
  }, [loadReports, user])

  async function markNotificationsRead() {
    await fetch("/api/notifikasi?role=ADMIN", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    })
    setUnread(0)
  }

  function toggleItem(item: ReportItem, checked: boolean) {
    if (selectAll) {
      if (item.transaksi.mencurigakan) {
        setSelectedIds((current) => checked
          ? [...new Set([...current, item.id])]
          : current.filter((id) => id !== item.id))
      } else {
        setExcludedIds((current) => checked
          ? current.filter((id) => id !== item.id)
          : [...new Set([...current, item.id])])
      }
      return
    }
    setSelectedIds((current) => checked
      ? [...new Set([...current, item.id])]
      : current.filter((id) => id !== item.id))
  }

  function isSelected(item: ReportItem) {
    if (item.status === "DISETUJUI") return true
    if (!selectAll) return selectedIds.includes(item.id)
    if (item.transaksi.mencurigakan) return selectedIds.includes(item.id)
    return !excludedIds.includes(item.id)
  }

  async function submitReview() {
    if (!detail) return
    setBusy(true)
    setNotice("")
    try {
      const response = await fetch(`/api/ojk/laporan/${detail.report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review",
          selectAll,
          selectedIds,
          excludedIds,
          note: reviewNote,
        }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw new Error(result.message || "Pemeriksaan gagal disimpan.")
      setNotice(result.message)
      setSelectAll(false)
      setSelectedIds([])
      setExcludedIds([])
      setReviewNote("")
      await Promise.all([loadReports(), loadDetail(detail.report.id, offset)])
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Pemeriksaan gagal disimpan.")
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    await fetch("/api/auth?role=ADMIN", { method: "DELETE" })
    setUser(null)
    setDetail(null)
  }

  if (loading) return <main className="auth-page"><p role="status">Memeriksa sesi…</p></main>
  if (!user) return <AuthCard role="ADMIN" onAuthenticated={(authenticated) => {
    if (authenticated.role === "ADMIN") setUser({ ...authenticated, role: "ADMIN" })
  }} />

  return (
    <div className="regulator-shell">
      <header className="regulator-topbar">
        <a className="brand" href="/administrator" aria-label="Portal OJK dan BI">
          <span className="brand-mark" aria-hidden="true">
            <svg fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
              <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" />
            </svg>
          </span>
          <span className="brand-copy"><strong>Pengawasan DanaAlir</strong><small>Portal internal OJK & BI</small></span>
        </a>
        <div className="regulator-actions">
          <button className="secondary-button notification-button" onClick={() => void markNotificationsRead()} type="button">
            Notifikasi
            {unread > 0 && <span className="notification-dot" aria-label={`${unread} notifikasi baru`} />}
          </button>
          <span className="regulator-user">{user.username}</span>
          <button className="secondary-button" onClick={() => void signOut()} type="button">Keluar</button>
        </div>
      </header>

      <main className="regulator-content">
        <section className="page-intro">
          <div>
            <p className="eyebrow">RUANG PENGAWASAN</p>
            <h1>Laporan masuk</h1>
            <p className="page-description">Periksa aktivitas, prioritaskan transaksi mencurigakan, lalu kirim keputusan kepada manajer.</p>
          </div>
          <span className="risk-threshold">Ambang pemeriksaan Rp20 juta</span>
        </section>

        {notice && <p className="notice notice-info" role="status">{notice}</p>}

        {!detail ? (
          <section className="panel table-panel regulator-report-list" aria-labelledby="incoming-reports-title">
            <div className="panel-heading panel-heading-spread">
              <div>
                <p className="eyebrow">ANTREAN TINJAUAN</p>
                <h2 id="incoming-reports-title">Laporan dari manajer</h2>
              </div>
              <span className="table-count">{reports.length} laporan</span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <caption className="sr-only">Laporan yang dikirim manajer</caption>
                <thead><tr><th scope="col">Dikirim</th><th scope="col">Manajer</th><th scope="col">Tujuan</th><th scope="col">Transaksi</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead>
                <tbody>
                  {reports.length === 0
                    ? <tr><td className="empty-cell" colSpan={6}>Belum ada laporan masuk.</td></tr>
                    : reports.map((report) => (
                      <tr key={report.id}>
                        <td className="date-cell">{date(report.createdAt)}</td>
                        <td><span className="table-primary">{report.manager.username}</span><small className="table-secondary">{report.manager.email}</small></td>
                        <td>{report.target.replace("_", " & ")}</td>
                        <td>{report._count.items.toLocaleString("id-ID")}</td>
                        <td><span className={`status-pill status-${report.status.toLowerCase()}`}>{statusLabel(report.status)}</span></td>
                        <td><button className="secondary-button" onClick={() => {
                          setSelectAll(false)
                          setSelectedIds([])
                          setExcludedIds([])
                          setReviewNote("")
                          void loadDetail(report.id).catch((error) => setNotice(error.message))
                        }} type="button">Buka laporan</button></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <p className="portal-disclaimer">Demo internal: status ini tidak dikirim ke sistem resmi OJK atau BI.</p>
          </section>
        ) : (
          <section className="report-layout">
            <div className="panel">
              <div className="panel-heading panel-heading-spread">
                <div>
                  <p className="eyebrow">RINGKASAN LAPORAN</p>
                  <h2>{detail.report.target.replace("_", " & ")} · {date(detail.report.createdAt)}</h2>
                </div>
                <button className="secondary-button" onClick={() => setDetail(null)} type="button">Kembali</button>
              </div>
              <div className="regulator-summary-grid">
                <div><span>Nasabah baru</span><strong>{String(detail.report.ringkasan.nasabahBaru ?? 0)}</strong></div>
                <div><span>Transaksi belum dilaporkan</span><strong>{String(detail.report.ringkasan.transaksiBelumDilaporkan ?? 0)}</strong></div>
                <div><span>Transaksi berisiko</span><strong>{String(detail.report.ringkasan.transaksiMencurigakan ?? 0)}</strong></div>
                <div><span>Total dana</span><strong>{currency(Number(detail.report.ringkasan.totalDanaTerhimpun ?? 0))}</strong></div>
              </div>
              <div className="regulator-review-toolbar">
                <p className="field-hint">
                  Transaksi mencurigakan muncul lebih dulu dan tetap tidak dipilih otomatis.
                  Dana berstatus tertahan sampai administrator menyetujui transaksi.
                </p>
                <button
                  className="secondary-button"
                  onClick={() => {
                    setSelectAll((current) => !current)
                    setSelectedIds([])
                    setExcludedIds([])
                  }}
                  type="button"
                >
                  {selectAll ? "Batalkan pilih semua" : "Pilih semua"}
                </button>
              </div>
              <div className="table-scroll">
                <table className="data-table regulator-items-table">
                  <caption className="sr-only">Transaksi dalam laporan, transaksi berisiko ditampilkan lebih dahulu</caption>
                  <thead><tr><th scope="col">Persetujuan</th><th scope="col">Transaksi</th><th scope="col">Nasabah</th><th scope="col">Nominal</th><th scope="col">Status</th><th scope="col">Klarifikasi manajer</th></tr></thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr className={item.transaksi.mencurigakan ? "suspicious-row" : ""} key={item.id}>
                        <td>
                          <input
                            aria-label={`Setujui transaksi ${item.transaksi.id}`}
                            checked={isSelected(item)}
                            disabled={item.status === "DISETUJUI"}
                            onChange={(event) => toggleItem(item, event.target.checked)}
                            type="checkbox"
                          />
                        </td>
                        <td><span className="table-primary">{item.transaksi.jenis}</span><small className="table-secondary">{item.transaksi.noRekening} · {date(item.transaksi.waktu)}</small>{item.transaksi.mencurigakan && <span className="risk-inline">Perlu pemeriksaan</span>}</td>
                        <td><span className="table-primary">{item.transaksi.rekening.nasabah.nama}</span><small className="table-secondary">{item.transaksi.rekening.nasabah.email}</small></td>
                        <td className="amount-cell">{currency(item.transaksi.nominal)}</td>
                        <td><span className={`status-pill status-${item.status.toLowerCase()}`}>{statusLabel(item.status)}</span></td>
                        <td>{item.penjelasanManajer || item.catatanAdmin || "—"}</td>
                      </tr>
                    ))}
                    {detail.items.length === 0 && <tr><td className="empty-cell" colSpan={6}>Laporan tidak memuat transaksi.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="pagination-row">
                <span>Menampilkan {detail.total === 0 ? 0 : offset + 1}–{Math.min(offset + detail.pageSize, detail.total)} dari {detail.total.toLocaleString("id-ID")}</span>
                <div>
                  <button className="secondary-button" disabled={offset === 0} onClick={() => void loadDetail(detail.report.id, Math.max(0, offset - detail.pageSize)).catch((error) => setNotice(error.message))} type="button">Sebelumnya</button>
                  <button className="secondary-button" disabled={offset + detail.pageSize >= detail.total} onClick={() => void loadDetail(detail.report.id, offset + detail.pageSize).catch((error) => setNotice(error.message))} type="button">Berikutnya</button>
                </div>
              </div>
              {detail.report.status !== "DISETUJUI" && (
                <div className="regulator-decision">
                  <label className="form-field">
                    <span>Catatan untuk transaksi yang belum disetujui</span>
                    <textarea
                      onChange={(event) => setReviewNote(event.target.value)}
                      placeholder="Tuliskan alasan atau informasi yang perlu dilengkapi manajer."
                      rows={3}
                      value={reviewNote}
                    />
                  </label>
                  <button className="primary-button" disabled={busy} onClick={() => void submitReview()} type="button">
                    {busy ? "Menyimpan keputusan…" : "Kirim keputusan pemeriksaan"}
                  </button>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
