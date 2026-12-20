// PEMBUATAN FRONT-END 1 : Menghubungkan 3 endpoint (nasabah, transaksi, laporan)
// Supaya dapat mendaftarkan nasabah, melakukan transaksi dan melihat laporan

'use client'

// Limitasi setelah update besar :
// Laporan masuk ke antrean demo internal, bukan ke sistem resmi OJK/BI. 
// Transfer dibatasi hanya untuk sesama akun DanaAlir; mekanisme transfer antarbank yang sesungguhnya belum dikonfigurasi. 
// Pengiriman surel memerlukan konfigurasi Gmail SMTP; jika tidak, situs menawarkan aplikasi surel milik nasabah.
// Tidak ada nomor pusat layanan (call center) alternatif yang diberikan, sehingga saya tidak mencantumkan nomor apa pun.

import { useCallback, useEffect, useRef, useState } from "react"
import type { FormEvent, ReactNode } from "react"
import {
  isValidEmail,
  isValidIdrAmount,
  isValidIndonesianPhone,
  isValidNik,
  EMAIL_PATTERN_SOURCE,
  NIK_PATTERN_SOURCE,
  PHONE_PATTERN_SOURCE,
} from "@/src/lib/customer-validation"
import { AuthCard } from "@/src/components/auth-card"

// Define Interface untuk struktur data dari DATABASE / API
interface Rekening {
  noRekening: string
  nasabahId: string
  saldo: number
  saldoDitahan: number
  status: string
}

interface Nasabah {
  id: string
  nama: string
  nik: string
  telepon: string
  email: string | null
  mobileLinked: boolean
  pinActive: boolean
  rekening: Rekening[]
  createdAt: string
}

interface Transaksi {
  id: string
  noRekening: string
  jenis: string
  nominal: number
  tujuanTransfer?: string | null
  waktu: string
  status: string
  rekening?: {
    nasabah?: {
      nama: string
    }
  }
}

interface LaporanData {
  laporanKeuangan: {
    totalNasabah: number
    totalRekeningAktif: number
    totalDanaTerhimpun: number
    totalJumlahTransaksi: number
  }
  laporanKepatuhan: {
    statusRegulasi: string
    standarPengawasan: string
    jumlahTransaksiDiawasi: number
    keterangan: string
    transaksiSuksesSejakLaporan: number
    nasabahBaruSejakLaporan: number
  }
  transaksiBerisiko: Transaksi[]
  reports?: {
    id: string
    target: string
    status: string
    createdAt: string
    manager: { username: string }
    _count: { items: number }
  }[]
  unreadNotifications?: number
  validasiLaporan?: {
    registrasiBaru: { id: string; nama: string; email: string | null; createdAt: string }[]
    transaksiBelumDilaporkan: (Transaksi & {
      mencurigakan: boolean
      rekening: { nasabah?: { nama: string } }
    })[]
    jumlahTransaksiBelumDilaporkan: number
    totalDanaDitahan: number
  }
}

type DashboardTab = "pendaftaran" | "transaksi" | "laporan"
type IconName = "bank" | "users" | "transfer" | "chart" | "wallet" | "arrowUp" | "arrowDown" | "shield" | "clock" | "refresh" | "plus" | "check" | "alert" | "chevron" | "trash"
type Notice = { tone: "success" | "error"; text: string }
type CustomerForm = { nama: string; nik: string; telepon: string; email: string; saldoAwal: string }
type CustomerField = keyof CustomerForm
type CustomerFieldErrors = Partial<Record<CustomerField, string>>
type AuthUser = { id: string; username: string; email: string; role: "MANAGER" | "ADMIN" }
type ReportItem = {
  id: string
  status: string
  catatanAdmin?: string | null
  penjelasanManajer?: string | null
  transaksi: Transaksi & {
    mencurigakan: boolean
    rekening: { nasabah: { id: string; nama: string; email: string | null; telepon: string } }
  }
}
type ReportDetail = {
  report: { id: string; target: string; status: string; createdAt: string; ringkasan: Record<string, unknown> }
  items: ReportItem[]
  counts: Record<string, number>
  total: number
  offset: number
  pageSize: number
}

const INITIAL_CUSTOMER_FORM: CustomerForm = {
  nama: "",
  nik: "",
  telepon: "",
  email: "",
  saldoAwal: "",
}

const NAV_ITEMS: { id: DashboardTab; label: string; description: string; icon: IconName }[] = [
  { id: "pendaftaran", label: "Nasabah", description: "Data nasabah & rekening", icon: "users" },
  { id: "transaksi", label: "Transaksi", description: "Mutasi dan transfer", icon: "transfer" },
  { id: "laporan", label: "Laporan", description: "Ringkasan dan kepatuhan", icon: "chart" },
]

const ICONS: Record<IconName, ReactNode> = {
  bank: <><path d="m3 9 9-6 9 6" /><path d="M4 10h16M5 10v9m4-9v9m6-9v9m4-9v9M3 21h18" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  transfer: <><path d="M7 7h14l-4-4M17 17H3l4 4" /><path d="M21 7 17 3M3 17l4 4" /></>,
  chart: <><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-5 5" /><path d="M15 9h4v4" /></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 15h.01" /><path d="M6 5V3h12v2" /></>,
  arrowUp: <><path d="M7 17 17 7M7 7h10v10" /></>,
  arrowDown: <><path d="m7 7 10 10M17 7v10H7" /></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  check: <><path d="m5 12 4 4L19 6" /></>,
  alert: <><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4m0 4h.01" /></>,
  chevron: <><path d="m9 18 6-6-6-6" /></>,
  trash: <><path d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14" /><path d="M10 11v5m4-5v5" /></>,
}

function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {ICONS[name]}
    </svg>
  )
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value))
}

function validateCustomer(form: CustomerForm): CustomerFieldErrors {
  const errors: CustomerFieldErrors = {}
  const saldoAwal = Number(form.saldoAwal)

  if (!form.nama.trim()) errors.nama = "Nama lengkap wajib diisi."
  if (!isValidNik(form.nik.trim())) {
    errors.nik = "NIK harus 16 digit dengan tanggal yang valid"
  }
  if (!isValidIndonesianPhone(form.telepon.trim())) {
    errors.telepon = "Gunakan format 08xx atau +628xx tanpa spasi, dengan panjang nomor Indonesia yang valid."
  }
  if (!isValidEmail(form.email.trim())) {
    errors.email = "Masukkan alamat email yang valid."
  }
  if (form.saldoAwal.trim() === "" || !isValidIdrAmount(saldoAwal)) {
    errors.saldoAwal = "Setoran awal harus berupa angka nol atau lebih."
  }

  return errors
}

function ManagerDashboard({
  user,
  onSignOut,
}: {
  user: AuthUser
  onSignOut: () => void
}) {
  const [tab, setTab] = useState<DashboardTab>("pendaftaran") // 'pendaftaran | 'transaksi' | 'laporan'

  // State data untuk mengingat semua activity di frontend
  const [nasabahList, setNasabahList] = useState<Nasabah[]>([])
  const [transaksiList, setTransaksiList] = useState<Transaksi[]>([])
  const [laporan, setLaporan] = useState<LaporanData | null>(null)
  const [reportDetail, setReportDetail] = useState<ReportDetail | null>(null)
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false)
  const [reportOffset, setReportOffset] = useState(0)
  const [reportExplanations, setReportExplanations] = useState<Record<string, string>>({})
  const [followUps, setFollowUps] = useState<{
    id: string
    emailSentAt: string | null
    callDueAt: string | null
    calledAt: string | null
    nasabah: { nama: string; email: string | null; telepon: string }
  }[]>([])
  const [reportBusy, setReportBusy] = useState(false)
  const [pinRequestingId, setPinRequestingId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<"customer" | "transaction" | "delete" | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [customerErrors, setCustomerErrors] = useState<CustomerFieldErrors>({})
  const [customerToDelete, setCustomerToDelete] = useState<Nasabah | null>(null)
  const [deleteOwnerName, setDeleteOwnerName] = useState("")
  const [deleteConfirmation, setDeleteConfirmation] = useState("")
  const [deleteError, setDeleteError] = useState("")

  // Form state Proses 1.0 (Pendaftaran)
  const [formNasabah, setFormNasabah] = useState<CustomerForm>(INITIAL_CUSTOMER_FORM)

  // Form state Proses 2.0 (Transaksi)
  const [formTransaksi, setFormTransaksi] = useState({
    noRekening: "",
    jenis: "SETOR",
    nominal: "",
    tujuanTransfer: "",
    pin: "",
  })
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const deleteDialogRef = useRef<HTMLDialogElement>(null)

  const fetchNasabah = useCallback(async () => {
    try {
      const res = await fetch("/api/nasabah", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.message || "Gagal mengambil data nasabah.")
      setNasabahList(data.data)
      return true
    } catch (error) {
      console.error("Gagal fetch nasabah: ", error)
      return false
    }
  }, [])

  const fetchTransaksi = useCallback(async () => {
    try {
      const res = await fetch("/api/transaksi", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.message || "Gagal mengambil data transaksi.")
      setTransaksiList(data.data)
      return true
    } catch (error) {
      console.error("Gagal fetch Transaksi: ", error)
      return false
    }
  }, [])

  const fetchLaporan = useCallback(async () => {
    try {
      const res = await fetch("/api/laporan", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.message || "Gagal mengambil data laporan.")
      setLaporan(data.data)
      return true
    } catch (error) {
      console.error("Gagal fetch Laporan: ", error)
      return false
    }
  }, [])

  const fetchFollowUps = useCallback(async () => {
    try {
      const res = await fetch("/api/kontak", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.message || "Gagal mengambil jadwal tindak lanjut.")
      setFollowUps(data.data)
      return true
    } catch (error) {
      console.error("Gagal mengambil tindak lanjut:", error)
      return false
    }
  }, [])

  const refreshData = useCallback(async () => {
    setRefreshing(true)
    const results = await Promise.all([fetchNasabah(), fetchTransaksi(), fetchLaporan(), fetchFollowUps()])
    if (results.every(Boolean)) {
      setNotice(null)
    } else {
      setNotice({
        tone: "error",
        text: "Data tidak dapat dimuat. Periksa koneksi database, lalu coba perbarui kembali.",
      })
    }
    setRefreshing(false)
  }, [fetchNasabah, fetchTransaksi, fetchLaporan, fetchFollowUps])

  // Load Data awal
  useEffect(() => {
    const timer = window.setTimeout(() => void refreshData(), 0)
    return () => window.clearTimeout(timer)
  }, [refreshData])

  useEffect(() => {
    const dialog = deleteDialogRef.current
    if (customerToDelete && dialog && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open) dialog.close()
    }
  }, [customerToDelete])

  function updateCustomerField(field: CustomerField, value: string) {
    setFormNasabah((current) => ({ ...current, [field]: value }))
    setCustomerErrors((current) => {
      if (!current[field]) return current
      const next = { ...current }
      delete next[field]
      return next
    })
    setNotice(null)
  }

  function validateCustomerField(field: CustomerField) {
    const errors = validateCustomer(formNasabah)
    setCustomerErrors((current) => {
      const next = { ...current }
      if (errors[field]) next[field] = errors[field]
      else delete next[field]
      return next
    })
  }

  // Handle submit Pendaftaran (Proses 1.0)
  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setNotice(null)
    const errors = validateCustomer(formNasabah)
    setCustomerErrors(errors)

    if (Object.keys(errors).length > 0) {
      requestAnimationFrame(() => errorSummaryRef.current?.focus())
      return
    }

    setSubmitting("customer")
    try {
      const res = await fetch("/api/nasabah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formNasabah),
      })
      const data = await res.json()

      if (!res.ok || !data.success) {
        const serverErrors = data.fieldErrors as CustomerFieldErrors | undefined
        if (serverErrors && Object.keys(serverErrors).length > 0) {
          setCustomerErrors(serverErrors)
          requestAnimationFrame(() => errorSummaryRef.current?.focus())
        }
        setNotice({ tone: "error", text: data.message || "Pendaftaran nasabah gagal." })
        return
      }

      setNotice({ tone: "success", text: data.message || "Nasabah berhasil didaftarkan." })
      setFormNasabah(INITIAL_CUSTOMER_FORM)
      setCustomerErrors({})
      // Tarik data terbaru secara paralel agar UI langsung ter-update tanpa refresh
      await Promise.all([fetchNasabah(), fetchTransaksi(), fetchLaporan()])
    } catch {
      setNotice({ tone: "error", text: "Terjadi kesalahan jaringan. Data belum tersimpan." })
    } finally {
      setSubmitting(null)
    }
  }

  function openDeleteDialog(nasabahId: string) {
    const nasabah = nasabahList.find((item) => item.id === nasabahId)
    if (!nasabah) {
      setNotice({ tone: "error", text: "Data nasabah tidak ditemukan. Perbarui data lalu coba lagi." })
      return
    }

    setCustomerToDelete(nasabah)
    setDeleteOwnerName("")
    setDeleteConfirmation("")
    setDeleteError("")
    setNotice(null)
  }

  function closeDeleteDialog() {
    if (submitting === "delete") return
    setCustomerToDelete(null)
    setDeleteOwnerName("")
    setDeleteConfirmation("")
    setDeleteError("")
  }

  const handleDeleteCustomer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!customerToDelete) return

    if (
      deleteOwnerName.trim() !== customerToDelete.nama.trim() ||
      deleteConfirmation !== "DELETE"
    ) {
      setDeleteError("Ketik nama pemilik rekening dan DELETE dengan huruf kapital secara tepat.")
      return
    }

    setSubmitting("delete")
    setDeleteError("")
    try {
      const response = await fetch("/api/nasabah", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: customerToDelete.id,
          konfirmasiNama: deleteOwnerName,
          konfirmasiHapus: deleteConfirmation,
        }),
      })
      const data = await response.json()

      if (!response.ok || !data.success) {
        setDeleteError(data.message || "Data nasabah gagal dihapus.")
        return
      }

      setCustomerToDelete(null)
      setDeleteOwnerName("")
      setDeleteConfirmation("")
      setNotice({ tone: "success", text: data.message || "Data nasabah berhasil dihapus." })
      await Promise.all([fetchNasabah(), fetchTransaksi(), fetchLaporan()])
    } catch {
      setDeleteError("Terjadi kesalahan jaringan. Data nasabah belum dihapus.")
    } finally {
      setSubmitting(null)
    }
  }

  function updateTransactionField(field: keyof typeof formTransaksi, value: string) {
    setFormTransaksi((current) => {
      const next = { ...current, [field]: value }
      if (field === "noRekening" && next.noRekening === next.tujuanTransfer) {
        next.tujuanTransfer = ""
      }
      if (field !== "pin") next.pin = ""
      return next
    })
    setNotice(null)
  }

  // Handle Submit Transaksi (Proses 2.0)
  const handleTransaction = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setNotice(null)
    const nominal = Number(formTransaksi.nominal)

    if (!formTransaksi.noRekening || !Number.isFinite(nominal) || nominal < 10000) {
      setNotice({ tone: "error", text: "Pilih rekening dan masukkan nominal minimal Rp 10.000." })
      return
    }
    if (formTransaksi.jenis === "TRANSFER" && !formTransaksi.tujuanTransfer) {
      setNotice({ tone: "error", text: "Pilih rekening tujuan transfer." })
      return
    }
    if (!/^\d{6}$/.test(formTransaksi.pin)) {
      setNotice({ tone: "error", text: "Masukkan PIN nasabah enam digit." })
      return
    }

    setSubmitting("transaction")
    try {
      const res = await fetch("/api/transaksi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formTransaksi),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setNotice({ tone: "error", text: data.message || "Transaksi gagal diproses." })
        return
      }

      setNotice({ tone: "success", text: data.message || "Transaksi berhasil diproses." })
      setFormTransaksi({ noRekening: "", jenis: "SETOR", nominal: "", tujuanTransfer: "", pin: "" })
      // REAKTIF: Tarik data terbaru secara paralel agar UI langsung ter-update tanpa refresh
      await Promise.all([fetchNasabah(), fetchTransaksi(), fetchLaporan()])
    } catch {
      setNotice({ tone: "error", text: "Terjadi kesalahan jaringan. Transaksi belum tersimpan." })
    } finally {
      setSubmitting(null)
    }
  }

  async function submitReport() {
    setReportBusy(true)
    setNotice(null)
    try {
      const response = await fetch("/api/laporan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "OJK_BI" }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || "Laporan gagal dikirim.")
      setNotice({ tone: "success", text: data.message })
      setReportPreviewOpen(false)
      await Promise.all([fetchLaporan(), fetchFollowUps()])
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Laporan gagal dikirim.",
      })
    } finally {
      setReportBusy(false)
    }
  }

  async function openReportDetails(id: string, offset = 0) {
    try {
      const response = await fetch(`/api/laporan/${id}?offset=${offset}`, { cache: "no-store" })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || "Detail laporan gagal dimuat.")
      if (reportDetail?.report.id !== id) setReportExplanations({})
      setReportDetail(data.data)
      setReportOffset(offset)
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Detail laporan gagal dimuat.",
      })
    }
  }

  async function submitReportResponse() {
    if (!reportDetail) return
    setReportBusy(true)
    setNotice(null)
    try {
      const response = await fetch(`/api/laporan/${reportDetail.report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "respond", explanations: reportExplanations }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || "Klarifikasi gagal dikirim.")
      setNotice({ tone: "success", text: data.message })
      await Promise.all([
        fetchLaporan(),
        openReportDetails(reportDetail.report.id, reportOffset),
      ])
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Klarifikasi gagal dikirim.",
      })
    } finally {
      setReportBusy(false)
    }
  }

  async function sendCustomerWarning(nasabahId: string, transaksiId: string, reason: string) {
    setReportBusy(true)
    setNotice(null)
    try {
      const response = await fetch("/api/kontak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_warning", nasabahId, transaksiId, reason }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || "Email peringatan gagal dikirim.")
      setNotice({ tone: "success", text: data.message })
      await fetchFollowUps()
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Email peringatan gagal dikirim.",
      })
    } finally {
      setReportBusy(false)
    }
  }

  async function markCallCompleted(id: string) {
    try {
      const response = await fetch("/api/kontak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "call_completed", id }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || "Tindak lanjut telepon gagal dicatat.")
      await fetchFollowUps()
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Tindak lanjut telepon gagal dicatat.",
      })
    }
  }

  async function requestPinOtp(nasabahId: string) {
    setPinRequestingId(nasabahId)
    setNotice(null)
    try {
      const response = await fetch("/api/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-code", nasabahId }),
      })
      const data = await response.json()
      if (!response.ok || !data.success) throw new Error(data.message || "Kode OTP PIN gagal dikirim.")
      setNotice({ tone: "success", text: data.message })
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "Kode OTP PIN gagal dikirim.",
      })
    } finally {
      setPinRequestingId(null)
    }
  }

  const accountRows = nasabahList.flatMap((nasabah) =>
    nasabah.rekening.map((rekening) => ({
      ...rekening,
      nasabahId: nasabah.id,
      nama: nasabah.nama,
      nik: nasabah.nik,
      email: nasabah.email,
      telepon: nasabah.telepon,
      mobileLinked: nasabah.mobileLinked,
      pinActive: nasabah.pinActive,
    })),
  )
  const activeAccountCount = accountRows.filter((rekening) => rekening.status === "AKTIF").length
  const totalFunds = laporan?.laporanKeuangan.totalDanaTerhimpun
    ?? accountRows.reduce((total, rekening) => total + rekening.saldo, 0)
  const currentPage = NAV_ITEMS.find((item) => item.id === tab)
  const deletedCustomerAccountNumbers = new Set(customerToDelete?.rekening.map((rekening) => rekening.noRekening) ?? [])
  const deletedCustomerTransactionCount = transaksiList.filter((transaksi) =>
    deletedCustomerAccountNumbers.has(transaksi.noRekening) ||
    (transaksi.tujuanTransfer ? deletedCustomerAccountNumbers.has(transaksi.tujuanTransfer) : false),
  ).length

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#dashboard" aria-label="DanaAlir, ke halaman utama">
          <span className="brand-mark"><Icon name="bank" /></span>
          <span className="brand-copy">
            <strong>DanaAlir</strong>
            <small>Banking workspace <br/> By kelompok 7</small>
          </span>
        </a>

        <div className="sidebar-section-label">MENU UTAMA</div>
        <nav className="sidebar-nav" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => (
            <button
              aria-current={tab === item.id ? "page" : undefined}
              className={`nav-item ${tab === item.id ? "is-active" : ""}`}
              key={item.id}
              onClick={() => {
                setTab(item.id)
                setNotice(null)
              }}
              type="button"
            >
              <span className="nav-icon"><Icon name={item.icon} /></span>
              <span className="nav-copy">
                <strong>{item.label}</strong>
                <small>{item.description}</small>
              </span>
              {item.id === "laporan" && (laporan?.unreadNotifications ?? 0) > 0 && (
                <span className="nav-notification-dot" aria-label="Ada notifikasi laporan baru" />
              )}
              {tab === item.id && <span className="nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />
        <div className="sidebar-status">
          <span className="status-indicator" />
          <div>
            <strong>Sistem beroperasi</strong>
            <span className="secure-label"><Icon name="shield" /> Data terlindungi dan sinkron</span>
          </div>
        </div>
        <div className="sidebar-footer">
          <span className="avatar avatar-small">MNGR</span>
          <span><strong>{user.username}</strong><small>Manajer DanaAlir</small></span>
          <Icon name="chevron" className="sidebar-chevron" />
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <Icon name="chevron" />
            <strong>{currentPage?.label}</strong>
          </div>
          <div className="topbar-actions">
            <button
              aria-label={refreshing ? "Memperbarui data" : "Perbarui data"}
              className="icon-button"
              disabled={refreshing}
              onClick={() => void refreshData()}
              type="button"
            >
              <Icon name="refresh" className={refreshing ? "is-spinning" : ""} />
            </button>
            <button className="secondary-button manager-signout" onClick={onSignOut} type="button">Keluar</button>
          </div>
        </header>

        <section className="page-intro" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">MANAJEMEN PERBANKAN</p>
            <h1 id="page-title">{tab === "pendaftaran" ? "Ruang nasabah" : currentPage?.label}</h1>
            <p className="page-description">
              {tab === "pendaftaran" && "Kelola data nasabah dan rekening dalam satu tempat."}
              {tab === "transaksi" && "Pantau dan proses mutasi rekening dengan aman."}
              {tab === "laporan" && "Pantau kesehatan operasional dan aktivitas berisiko."}
            </p>
          </div>
        </section>

        {tab === "laporan" && (
        <section className="metrics-grid" aria-label="Ringkasan keuangan">
          <article className="metric-card">
            <div className="metric-topline"><span>Total nasabah</span><span className="metric-icon blue"><Icon name="users" /></span></div>
            <strong className="metric-value">{nasabahList.length.toLocaleString("id-ID")}</strong>
            <span className="metric-footnote">Nasabah terdaftar</span>
          </article>
          <article className="metric-card">
            <div className="metric-topline"><span>Rekening aktif</span><span className="metric-icon green"><Icon name="wallet" /></span></div>
            <strong className="metric-value">{activeAccountCount.toLocaleString("id-ID")}</strong>
            <span className="metric-footnote">Siap digunakan</span>
          </article>
          <article className="metric-card metric-card-funds">
            <div className="metric-topline"><span>Total dana</span><span className="metric-icon gold"><Icon name="chart" /></span></div>
            <strong className="metric-value">{formatCurrency(totalFunds)}</strong>
            <span className="metric-footnote">Dana terhimpun</span>
          </article>
          <article className="metric-card">
            <div className="metric-topline"><span>Total transaksi</span><span className="metric-icon violet"><Icon name="transfer" /></span></div>
            <strong className="metric-value">{transaksiList.length.toLocaleString("id-ID")}</strong>
            <span className="metric-footnote">Mutasi tercatat</span>
          </article>
        </section>
        )}

        {/* Notifikasi Pesan */}
        {notice && (
          <div className={`notice notice-${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
            <Icon name={notice.tone === "success" ? "check" : "alert"} />
            <span>{notice.text}</span>
            <button aria-label="Tutup notifikasi" className="notice-dismiss" onClick={() => setNotice(null)} type="button">×</button>
          </div>
        )}

        {/* Tab Navigasi */}
        <div className="content-heading">
          <div>
            <p className="eyebrow">OPERASIONAL</p>
            <h2>{tab === "pendaftaran" ? "Data nasabah" : currentPage?.label}</h2>
          </div>
          {tab === "pendaftaran" && (
            <span className="record-count">{nasabahList.length.toLocaleString("id-ID")} nasabah</span>
          )}
          {tab === "transaksi" && (
            <span className="record-count">{transaksiList.length.toLocaleString("id-ID")} transaksi</span>
          )}
        </div>

        {/* TAB 1: PROSES 1.0 (PENDAFTARAN) */}
        {tab === "pendaftaran" && (
          <div className="workspace-grid">
            <section className="panel registration-panel" aria-labelledby="registration-title">
              <div className="panel-heading">
                <span className="panel-icon"><Icon name="users" /></span>
                <div>
                  <p className="eyebrow">PENDAFTARAN BARU</p>
                  <h3 id="registration-title">Tambah nasabah</h3>
                </div>
              </div>
              <p className="panel-description">Lengkapi data sesuai dokumen identitas resmi.</p>

              <form className="form-stack" noValidate onSubmit={handleRegister}>
                {Object.keys(customerErrors).length > 0 && (
                  <div
                    aria-labelledby="customer-error-title"
                    className="error-summary"
                    ref={errorSummaryRef}
                    role="alert"
                    tabIndex={-1}
                  >
                    <strong id="customer-error-title">Periksa kembali data berikut:</strong>
                    <ul>
                      {Object.entries(customerErrors).map(([field, error]) => (
                        <li key={field}><a href={`#nasabah-${field}`}>{error}</a></li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="form-field">
                  <label htmlFor="nasabah-nama">Nama lengkap</label>
                  <input
                    autoComplete="name"
                    id="nasabah-nama"
                    onBlur={() => validateCustomerField("nama")}
                    onChange={(event) => updateCustomerField("nama", event.target.value)}
                    placeholder="Contoh: Bang Mawan :)"
                    required
                    value={formNasabah.nama}
                    aria-invalid={Boolean(customerErrors.nama)}
                    aria-describedby={customerErrors.nama ? "nasabah-nama-error" : undefined}
                  />
                  {customerErrors.nama && <span className="field-error" id="nasabah-nama-error">{customerErrors.nama}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="nasabah-nik">NIK (KTP)</label>
                  <input
                    autoComplete="off"
                    id="nasabah-nik"
                    inputMode="numeric"
                    maxLength={16}
                    onBlur={() => validateCustomerField("nik")}
                    onChange={(event) => updateCustomerField("nik", event.target.value)}
                    pattern={NIK_PATTERN_SOURCE}
                    placeholder="16 digit NIK"
                    required
                    value={formNasabah.nik}
                    aria-invalid={Boolean(customerErrors.nik)}
                    aria-describedby={customerErrors.nik ? "nasabah-nik-error" : "nasabah-nik-hint"}
                  />
                  {customerErrors.nik
                    ? <span className="field-error" id="nasabah-nik-error">{customerErrors.nik}</span>
                    : <span className="field-hint" id="nasabah-nik-hint">Wajib angka 16 digit.</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="nasabah-telepon">Nomor telepon</label>
                  <input
                    autoComplete="tel"
                    id="nasabah-telepon"
                    inputMode="tel"
                    maxLength={15}
                    onBlur={() => validateCustomerField("telepon")}
                    onChange={(event) => updateCustomerField("telepon", event.target.value)}
                    pattern={PHONE_PATTERN_SOURCE}
                    placeholder="081234567890 atau +6281234567890"
                    required
                    value={formNasabah.telepon}
                    aria-invalid={Boolean(customerErrors.telepon)}
                    aria-describedby={customerErrors.telepon ? "nasabah-telepon-error" : "nasabah-telepon-hint"}
                  />
                  {customerErrors.telepon
                    ? <span className="field-error" id="nasabah-telepon-error">{customerErrors.telepon}</span>
                    : <span className="field-hint" id="nasabah-telepon-hint">Ketik tanpa spasi atau tanda hubung.</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="nasabah-email">Email aktif nasabah</label>
                  <input
                    autoComplete="email"
                    id="nasabah-email"
                    inputMode="email"
                    onBlur={() => validateCustomerField("email")}
                    onChange={(event) => updateCustomerField("email", event.target.value)}
                    pattern={EMAIL_PATTERN_SOURCE}
                    placeholder="nama@email.com"
                    required
                    type="email"
                    value={formNasabah.email}
                    aria-invalid={Boolean(customerErrors.email)}
                    aria-describedby={customerErrors.email ? "nasabah-email-error" : "nasabah-email-hint"}
                  />
                  {customerErrors.email
                    ? <span className="field-error" id="nasabah-email-error">{customerErrors.email}</span>
                    : <span className="field-hint" id="nasabah-email-hint">Email digunakan untuk notifikasi transaksi.</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="nasabah-saldoAwal">Setoran awal</label>
                  <div className="input-prefix">
                    <span>Rp</span>
                    <input
                      id="nasabah-saldoAwal"
                      inputMode="numeric"
                      min="0"
                      onBlur={() => validateCustomerField("saldoAwal")}
                      onChange={(event) => updateCustomerField("saldoAwal", event.target.value)}
                      placeholder="500000"
                      required
                      type="number"
                      value={formNasabah.saldoAwal}
                      aria-invalid={Boolean(customerErrors.saldoAwal)}
                      aria-describedby={customerErrors.saldoAwal ? "nasabah-saldoAwal-error" : undefined}
                    />
                  </div>
                  {customerErrors.saldoAwal && <span className="field-error" id="nasabah-saldoAwal-error">{customerErrors.saldoAwal}</span>}
                </div>

                <button className="primary-button" disabled={submitting === "customer"} type="submit">
                  {submitting === "customer" ? "Menyimpan data…" : "Daftarkan nasabah"}
                  {submitting !== "customer" && <Icon name="chevron" />}
                </button>
                <p className="form-security"><Icon name="shield" /> Data identitas diproses secara aman.</p>
              </form>
            </section>

            <section className="panel table-panel" aria-labelledby="customer-table-title">
              <div className="panel-heading panel-heading-spread">
                <div>
                  <p className="eyebrow">DATASTORE D1 & D2</p>
                  <h3 id="customer-table-title">Nasabah & rekening</h3>
                </div>
                <span className="table-count">{accountRows.length} rekening</span>
              </div>
              <div className="table-scroll">
                <table className="data-table customer-data-table">
                  <caption className="sr-only">Daftar nasabah, nomor rekening, saldo, dan status rekening</caption>
                  <thead>
                    <tr>
                      <th scope="col">Nasabah</th>
                      <th scope="col">NIK</th>
                      <th scope="col">No. rekening</th>
                      <th scope="col">Saldo</th>
                      <th scope="col">Status</th>
                      <th scope="col">PIN</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountRows.length === 0 ? (
                      <tr><td className="empty-cell" colSpan={7}>Belum ada nasabah terdaftar.</td></tr>
                    ) : accountRows.map((rekening) => (
                      <tr key={rekening.noRekening}>
                        <td>
                          <span className="table-primary">{rekening.nama}</span>
                          <small className="table-secondary">{rekening.email || "Email belum tersedia"}</small>
                          <div className="contact-actions">
                            {rekening.email && <a href={`mailto:${encodeURIComponent(rekening.email)}`}>Email</a>}
                            <a href={`tel:${rekening.telepon.replace(/[^\d+]/g, "")}`}>Telepon</a>
                          </div>
                        </td>
                        <td className="mono-cell">{rekening.nik}</td>
                        <td className="mono-cell account-cell">{rekening.noRekening}</td>
                        <td>
                          <span className="amount-cell">{formatCurrency(rekening.saldo - rekening.saldoDitahan)}</span>
                          {rekening.saldoDitahan > 0 && <small className="table-secondary">Ditahan: {formatCurrency(rekening.saldoDitahan)}</small>}
                        </td>
                        <td><span className={`status-pill ${rekening.status === "AKTIF" ? "status-active" : "status-inactive"}`}>{rekening.status}</span></td>
                        <td>
                          <span className={`status-pill ${rekening.pinActive ? "status-pin-active" : "status-pin-inactive"}`}>
                            {rekening.pinActive ? "PIN aktif" : "PIN belum aktif"}
                          </span>
                          {rekening.mobileLinked ? (
                            <button
                              className="pin-reset-button secondary-button"
                              disabled={pinRequestingId === rekening.nasabahId}
                              onClick={() => void requestPinOtp(rekening.nasabahId)}
                              type="button"
                            >
                              {pinRequestingId === rekening.nasabahId
                                ? "Mengirim OTP…"
                                : rekening.pinActive ? "Kirim OTP reset" : "Kirim OTP aktivasi"}
                            </button>
                          ) : (
                            <small className="table-secondary">Akun mobile belum dibuat</small>
                          )}
                        </td>
                        <td>
                          <button
                            aria-label={`Hapus nasabah ${rekening.nama}`}
                            className="delete-row-button"
                            disabled={submitting === "delete"}
                            onClick={() => openDeleteDialog(rekening.nasabahId)}
                            type="button"
                          >
                            <Icon name="trash" />
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: PROSES 2.0 (TRANSAKSI) */}
        {tab === "transaksi" && (
          <div className="workspace-grid">
            <section className="panel registration-panel" aria-labelledby="transaction-form-title">
              <div className="panel-heading">
                <span className="panel-icon"><Icon name="transfer" /></span>
                <div>
                  <p className="eyebrow">MUTASI REKENING</p>
                  <h3 id="transaction-form-title">Transaksi baru</h3>
                </div>
              </div>
              <p className="panel-description">Pilih rekening dan masukkan detail transaksi.</p>

              <form className="form-stack" noValidate onSubmit={handleTransaction}>
                <div className="form-field">
                  <label htmlFor="transaksi-rekening">Rekening asal</label>
                  <select
                    id="transaksi-rekening"
                    onChange={(event) => updateTransactionField("noRekening", event.target.value)}
                    required
                    value={formTransaksi.noRekening}
                  >
                    <option value="">Pilih rekening</option>
                    {accountRows.filter((rekening) => rekening.status === "AKTIF").map((rekening) => (
                      <option key={rekening.noRekening} value={rekening.noRekening}>
                        {rekening.noRekening} — {rekening.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="transaksi-jenis">Jenis transaksi</label>
                  <select
                    id="transaksi-jenis"
                    onChange={(event) => updateTransactionField("jenis", event.target.value)}
                    value={formTransaksi.jenis}
                  >
                    <option value="SETOR">Setor tunai</option>
                    <option value="TARIK">Tarik tunai</option>
                    <option value="TRANSFER">Transfer antar rekening</option>
                  </select>
                </div>
                {formTransaksi.jenis === "TRANSFER" && (
                  <div className="form-field">
                    <label htmlFor="transaksi-tujuan">Rekening tujuan</label>
                    <select
                      id="transaksi-tujuan"
                      onChange={(event) => updateTransactionField("tujuanTransfer", event.target.value)}
                      required
                      value={formTransaksi.tujuanTransfer}
                    >
                      <option value="">Pilih rekening penerima</option>
                      {accountRows
                        .filter((rekening) => rekening.status === "AKTIF" && rekening.noRekening !== formTransaksi.noRekening)
                        .map((rekening) => (
                          <option key={rekening.noRekening} value={rekening.noRekening}>
                            {rekening.noRekening} — {rekening.nama}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                <div className="form-field">
                  <label htmlFor="transaksi-nominal">Nominal transaksi</label>
                  <div className="input-prefix">
                    <span>Rp</span>
                    <input
                      id="transaksi-nominal"
                      inputMode="numeric"
                      min="10000"
                      onChange={(event) => updateTransactionField("nominal", event.target.value)}
                      placeholder="10000"
                      required
                      type="number"
                      value={formTransaksi.nominal}
                    />
                  </div>
                  <span className="field-hint">Nominal minimum Rp 10.000.</span>
                </div>
                <div className="form-field">
                  <label htmlFor="transaksi-pin">PIN transaksi nasabah</label>
                  <input
                    autoComplete="off"
                    id="transaksi-pin"
                    inputMode="numeric"
                    maxLength={6}
                    onChange={(event) => updateTransactionField("pin", event.target.value.replace(/[^\d]/g, ""))}
                    placeholder="Masukkan 6 digit PIN"
                    required
                    type="password"
                    value={formTransaksi.pin}
                  />
                  <span className="field-hint">PIN diverifikasi server dan tidak disimpan. Nasabah harus memasukkan PIN sendiri.</span>
                </div>
                <button
                  className="primary-button"
                  disabled={submitting === "transaction" || activeAccountCount === 0}
                  type="submit"
                >
                  {submitting === "transaction" ? "Memproses transaksi…" : "Proses transaksi"}
                  {submitting !== "transaction" && <Icon name="chevron" />}
                </button>
                {activeAccountCount === 0 && <p className="field-hint">Daftarkan nasabah terlebih dahulu untuk memulai transaksi.</p>}
              </form>
            </section>

            <section className="panel table-panel" aria-labelledby="transactions-table-title">
              <div className="panel-heading panel-heading-spread">
                <div>
                  <p className="eyebrow">DATASTORE D3</p>
                  <h3 id="transactions-table-title">Riwayat transaksi</h3>
                </div>
                <span className="table-count">{transaksiList.length} mutasi</span>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <caption className="sr-only">Riwayat transaksi rekening</caption>
                  <thead>
                    <tr>
                      <th scope="col">Waktu</th>
                      <th scope="col">Rekening</th>
                      <th scope="col">Jenis</th>
                      <th scope="col">Nominal</th>
                      <th scope="col">Tujuan</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transaksiList.length === 0 ? (
                      <tr><td className="empty-cell" colSpan={6}>Belum ada riwayat transaksi.</td></tr>
                    ) : transaksiList.map((transaksi) => (
                      <tr key={transaksi.id}>
                        <td className="date-cell">{formatDate(transaksi.waktu)}</td>
                        <td className="mono-cell">{transaksi.noRekening}</td>
                        <td>
                          <span className={`type-pill type-${transaksi.jenis.toLowerCase()}`}>
                            {transaksi.jenis}
                          </span>
                        </td>
                        <td className="amount-cell">{formatCurrency(transaksi.nominal)}</td>
                        <td className="mono-cell">{transaksi.tujuanTransfer || "—"}</td>
                        <td><span className={`status-pill status-${transaksi.status.toLowerCase()}`}>{transaksi.status === "PENDING_APPROVAL" ? "Ditahan" : transaksi.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: PROSES 3.0 (LAPORAN & RISIKO) */}
        {tab === "laporan" && (
          <div className="report-layout">
            {!laporan ? (
              <div className="panel empty-report">
                <span className="panel-icon"><Icon name="chart" /></span>
                <h3>Laporan belum tersedia</h3>
                <p>Data laporan akan muncul setelah koneksi data berhasil diperbarui.</p>
                <button className="secondary-button" onClick={() => void refreshData()} type="button">
                  <Icon name="refresh" /> Coba lagi
                </button>
              </div>
            ) : (
              <>
                <section className="panel report-submit-panel" aria-labelledby="report-submit-title">
                  <div className="panel-heading panel-heading-spread">
                    <div>
                      <p className="eyebrow">PELAPORAN REGULATOR</p>
                      <h3 id="report-submit-title">Kirim laporan aktivitas</h3>
                    </div>
                    <span className="report-actions">
                      {(laporan.unreadNotifications ?? 0) > 0 && (
                        <button
                          className="notification-button secondary-button"
                          onClick={async () => {
                            await fetch("/api/notifikasi?role=MANAGER", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({}),
                            })
                            await fetchLaporan()
                          }}
                          type="button"
                        >
                          Notifikasi
                          <span className="notification-dot" aria-label="Ada notifikasi baru" />
                        </button>
                      )}
                      <button className="primary-button report-submit-button" disabled={reportBusy} onClick={() => setReportPreviewOpen(true)} type="button">
                        REPORT
                      </button>
                    </span>
                  </div>
                  <p className="panel-description">
                    Laporan mencakup pendaftaran nasabah terbaru, transaksi, transaksi mencurigakan, mutasi, dan total dana.
                    Tinjau ringkasan sebelum mengirim ke portal internal demo.
                  </p>
                </section>

                {reportPreviewOpen && (
                  <section className="panel report-validation-panel" aria-labelledby="report-validation-title">
                    <div className="panel-heading panel-heading-spread">
                      <div>
                        <p className="eyebrow">VALIDASI SEBELUM KIRIM</p>
                        <h3 id="report-validation-title">Periksa catatan aktivitas</h3>
                      </div>
                      <button className="secondary-button" onClick={() => setReportPreviewOpen(false)} type="button">Batal</button>
                    </div>
                    <div className="report-validation-metrics">
                      <div><span>Nasabah baru</span><strong>{laporan.laporanKepatuhan.nasabahBaruSejakLaporan}</strong></div>
                      <div><span>Transaksi berhasil</span><strong>{laporan.laporanKepatuhan.transaksiSuksesSejakLaporan}</strong></div>
                      <div><span>Transaksi mencurigakan</span><strong>{laporan.laporanKepatuhan.jumlahTransaksiDiawasi}</strong></div>
                      <div><span>Mutasi belum dilaporkan</span><strong>{laporan.validasiLaporan?.jumlahTransaksiBelumDilaporkan ?? 0}</strong></div>
                      <div><span>Total dana terkumpul</span><strong>{formatCurrency(laporan.laporanKeuangan.totalDanaTerhimpun)}</strong></div>
                      <div><span>Saldo tertahan</span><strong>{formatCurrency(laporan.validasiLaporan?.totalDanaDitahan ?? 0)}</strong></div>
                    </div>
                    <div className="report-validation-columns">
                      <div>
                        <h4>Registrasi terbaru</h4>
                        {(laporan.validasiLaporan?.registrasiBaru ?? []).length === 0
                          ? <p className="field-hint">Tidak ada registrasi baru sejak laporan terakhir.</p>
                          : <ul className="validation-list">
                              {laporan.validasiLaporan?.registrasiBaru.map((nasabah) => (
                                <li key={nasabah.id}>
                                  <strong>{nasabah.nama}</strong>
                                  <span>{nasabah.email || "Email belum tersedia"} · {formatDate(nasabah.createdAt)}</span>
                                </li>
                               ))}
                            </ul>}
                        {laporan.laporanKepatuhan.nasabahBaruSejakLaporan > 20 && (
                          <p className="field-hint">Menampilkan 20 pendaftaran terbaru; semua pendaftaran baru masuk ke ringkasan laporan.</p>
                        )}
                      </div>
                      <div>
                        <h4>Mutasi rekening</h4>
                        {(laporan.validasiLaporan?.transaksiBelumDilaporkan ?? []).length === 0
                          ? <p className="field-hint">Tidak ada mutasi baru yang menunggu pelaporan.</p>
                          : <ul className="validation-list">
                              {laporan.validasiLaporan?.transaksiBelumDilaporkan.map((transaksi) => (
                                <li key={transaksi.id}>
                                  <strong>{transaksi.jenis} · {formatCurrency(transaksi.nominal)}</strong>
                                  <span>
                                    {transaksi.rekening?.nasabah?.nama || "Nasabah"} · {formatDate(transaksi.waktu)}
                                    {transaksi.mencurigakan ? " · Perlu pemeriksaan" : ""}
                                  </span>
                                </li>
                              ))}
                            </ul>}
                        {(laporan.validasiLaporan?.jumlahTransaksiBelumDilaporkan ?? 0) > 20 && (
                          <p className="field-hint">
                            Menampilkan 20 mutasi terbaru dari {(laporan.validasiLaporan?.jumlahTransaksiBelumDilaporkan ?? 0).toLocaleString("id-ID")} total.
                            Semua mutasi akan masuk ke laporan.
                          </p>
                        )}
                      </div>
                    </div>
                    <p className="portal-disclaimer">Laporan ini masuk ke portal demo internal. Sistem belum terhubung ke kanal resmi OJK atau BI.</p>
                    <button className="primary-button validation-confirm-button" disabled={reportBusy} onClick={() => void submitReport()} type="button">
                      {reportBusy ? "Mengirim laporan…" : "Konfirmasi dan kirim laporan"}
                    </button>
                  </section>
                )}

                {(laporan.reports?.length ?? 0) > 0 && (
                  <section className="panel table-panel" aria-labelledby="report-history-title">
                    <div className="panel-heading panel-heading-spread">
                      <div>
                        <p className="eyebrow">ARSIP PENGIRIMAN</p>
                        <h3 id="report-history-title">Status laporan sebelumnya</h3>
                      </div>
                      <span className="table-count">{laporan.reports?.length} laporan</span>
                    </div>
                    <div className="table-scroll">
                      <table className="data-table">
                        <caption className="sr-only">Status laporan yang pernah dikirim</caption>
                        <thead><tr><th scope="col">Tanggal</th><th scope="col">Tujuan</th><th scope="col">Transaksi</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead>
                        <tbody>
                          {laporan.reports?.map((report) => (
                            <tr key={report.id}>
                              <td className="date-cell">{formatDate(report.createdAt)}</td>
                              <td>{report.target.replace("_", " & ")}</td>
                              <td>{report._count.items.toLocaleString("id-ID")}</td>
                              <td><span className={`status-pill status-${report.status.toLowerCase()}`}>{report.status.replaceAll("_", " ")}</span></td>
                              <td><button className="secondary-button" onClick={() => void openReportDetails(report.id)} type="button">Lihat status</button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {reportDetail && (
                  <section className="panel manager-report-detail" aria-labelledby="manager-report-title">
                    <div className="panel-heading panel-heading-spread">
                      <div>
                        <p className="eyebrow">TINDAK LANJUT LAPORAN</p>
                        <h3 id="manager-report-title">{reportDetail.report.target.replace("_", " & ")} · {reportDetail.report.status.replaceAll("_", " ")}</h3>
                      </div>
                      <button className="secondary-button" onClick={() => setReportDetail(null)} type="button">Tutup</button>
                    </div>
                    <p className="panel-description">
                      {reportDetail.counts.PERLU_KLARIFIKASI ?? 0} transaksi meminta penjelasan.
                      Jelaskan setiap transaksi yang dikembalikan sebelum mengirim tanggapan.
                    </p>
                    <div className="table-scroll">
                      <table className="data-table report-response-table">
                        <caption className="sr-only">Transaksi yang memerlukan tindak lanjut manajer</caption>
                        <thead><tr><th scope="col">Transaksi</th><th scope="col">Nasabah</th><th scope="col">Nominal</th><th scope="col">Status</th><th scope="col">Tindakan</th></tr></thead>
                        <tbody>
                          {reportDetail.items.map((item) => {
                            const customer = item.transaksi.rekening.nasabah
                            return (
                              <tr key={item.id}>
                                <td><span className="table-primary">{item.transaksi.jenis}</span><small className="table-secondary">{item.transaksi.noRekening} · {formatDate(item.transaksi.waktu)}</small></td>
                                <td><span className="table-primary">{customer.nama}</span><small className="table-secondary">{customer.email || "Email belum tersedia"}</small></td>
                                <td className="amount-cell">{formatCurrency(item.transaksi.nominal)}</td>
                                <td><span className={`status-pill status-${item.status.toLowerCase()}`}>{item.status.replaceAll("_", " ")}</span></td>
                                <td>
                                  {item.status === "PERLU_KLARIFIKASI" ? (
                                    <div className="report-followup-actions">
                                      <textarea
                                        aria-label={`Penjelasan transaksi ${item.transaksi.id}`}
                                        onChange={(event) => setReportExplanations((current) => ({ ...current, [item.id]: event.target.value }))}
                                        placeholder={item.catatanAdmin || "Jelaskan alasan transaksi."}
                                        rows={2}
                                        value={reportExplanations[item.id] ?? item.penjelasanManajer ?? ""}
                                      />
                                      {customer.email && (
                                        <button
                                          className="secondary-button"
                                          disabled={reportBusy}
                                          onClick={() => void sendCustomerWarning(
                                            customer.id,
                                            item.transaksi.id,
                                            item.catatanAdmin || "Administrator meminta klarifikasi tambahan.",
                                          )}
                                          type="button"
                                        >
                                          {reportBusy ? "Mengirim…" : "Kirim email peringatan"}
                                        </button>
                                      )}
                                      {!customer.email && <span className="field-hint">Email nasabah belum tercatat.</span>}
                                      <a className="secondary-button" href={`tel:${customer.telepon.replace(/[^\d+]/g, "")}`}>Telepon nasabah</a>
                                    </div>
                                  ) : item.penjelasanManajer || item.catatanAdmin || "—"}
                                </td>
                              </tr>
                            )
                          })}
                          {reportDetail.items.length === 0 && <tr><td className="empty-cell" colSpan={5}>Laporan ini tidak memiliki transaksi.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                    <div className="pagination-row">
                      <span>Menampilkan {reportDetail.total === 0 ? 0 : reportOffset + 1}–{Math.min(reportOffset + reportDetail.pageSize, reportDetail.total)} dari {reportDetail.total.toLocaleString("id-ID")}</span>
                      <div>
                        <button className="secondary-button" disabled={reportOffset === 0} onClick={() => void openReportDetails(reportDetail.report.id, Math.max(0, reportOffset - reportDetail.pageSize))} type="button">Sebelumnya</button>
                        <button className="secondary-button" disabled={reportOffset + reportDetail.pageSize >= reportDetail.total} onClick={() => void openReportDetails(reportDetail.report.id, reportOffset + reportDetail.pageSize)} type="button">Berikutnya</button>
                      </div>
                    </div>
                    {(reportDetail.counts.PERLU_KLARIFIKASI ?? 0) > 0 && (
                      <button className="primary-button manager-response-button" disabled={reportBusy} onClick={() => void submitReportResponse()} type="button">
                        {reportBusy ? "Mengirim klarifikasi…" : "Kirim klarifikasi ke administrator"}
                      </button>
                    )}
                  </section>
                )}

                {/* Kartu Ringkasan */}
                <div className="report-summary">
                  <article className="panel report-summary-card">
                    <span className="metric-icon green"><Icon name="shield" /></span>
                    <p className="eyebrow">STATUS KEPATUHAN</p>
                    <strong className="report-status">{laporan.laporanKepatuhan.statusRegulasi}</strong>
                    <span className="metric-footnote">{laporan.laporanKepatuhan.standarPengawasan}</span>
                  </article>
                  <article className="panel report-summary-card">
                    <span className="metric-icon gold"><Icon name="alert" /></span>
                    <p className="eyebrow">TRANSAKSI DIAWASI</p>
                    <strong className="metric-value">{laporan.laporanKepatuhan.jumlahTransaksiDiawasi.toLocaleString("id-ID")}</strong>
                    <span className="metric-footnote">Nominal sama dengan atau lebih dari Rp20 juta</span>
                  </article>
                  <article className="panel report-summary-card">
                    <span className="metric-icon blue"><Icon name="wallet" /></span>
                    <p className="eyebrow">REKENING AKTIF</p>
                    <strong className="metric-value">{laporan.laporanKeuangan.totalRekeningAktif.toLocaleString("id-ID")}</strong>
                    <span className="metric-footnote">Rekening berstatus aktif</span>
                  </article>
                </div>

                {/* Panel Manajemen Risiko & Regulator */}
                <section className="panel compliance-panel" aria-labelledby="compliance-title">
                  <div className="panel-heading">
                    <span className="panel-icon"><Icon name="shield" /></span>
                    <div>
                      <p className="eyebrow">KEPATUHAN & PENGAWASAN</p>
                      <h3 id="compliance-title">Pemantauan operasional</h3>
                    </div>
                  </div>
                  <p className="panel-description">{laporan.laporanKepatuhan.keterangan}</p>
                </section>

                {/* Tabel transaksi yang melewati ambang pemeriksaan */}
                <section className="panel table-panel" aria-labelledby="risk-table-title">
                  <div className="panel-heading panel-heading-spread">
                    <div>
                      <p className="eyebrow">PEMANTAUAN APU-PPT</p>
                      <h3 id="risk-table-title">Transaksi bernilai tinggi</h3>
                    </div>
                    <span className="risk-threshold">Ambang batas Rp20 juta</span>
                  </div>
                  <p className="panel-description">Daftar transaksi yang memerlukan pemeriksaan lebih lanjut.</p>
                  <div className="table-scroll">
                    <table className="data-table">
                      <caption className="sr-only">Daftar transaksi berisiko tinggi</caption>
                      <thead>
                        <tr>
                          <th scope="col">Waktu</th>
                          <th scope="col">Nasabah / rekening</th>
                          <th scope="col">Jenis</th>
                          <th scope="col">Nominal transaksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {laporan.transaksiBerisiko.length === 0 ? (
                          <tr><td className="empty-cell" colSpan={4}>Tidak ada transaksi yang melewati ambang batas.</td></tr>
                        ) : laporan.transaksiBerisiko.map((transaksi) => (
                          <tr key={transaksi.id}>
                            <td className="date-cell">{formatDate(transaksi.waktu)}</td>
                            <td>
                              <span className="table-primary">{transaksi.rekening?.nasabah?.nama || "Nasabah"}</span>
                              <small className="table-secondary mono-cell">{transaksi.noRekening}</small>
                            </td>
                            <td><span className={`type-pill type-${transaksi.jenis.toLowerCase()}`}>{transaksi.jenis}</span></td>
                            <td className="amount-cell">{formatCurrency(transaksi.nominal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {followUps.length > 0 && (
                  <section className="panel table-panel" aria-labelledby="followups-title">
                    <div className="panel-heading panel-heading-spread">
                      <div>
                        <p className="eyebrow">JADWAL TINDAK LANJUT</p>
                        <h3 id="followups-title">Telepon nasabah setelah email</h3>
                      </div>
                      <span className="table-count">{followUps.filter((item) => !item.calledAt).length} terbuka</span>
                    </div>
                    <div className="table-scroll">
                      <table className="data-table">
                        <caption className="sr-only">Jadwal telepon nasabah yang dihubungi melalui email</caption>
                        <thead><tr><th scope="col">Nasabah</th><th scope="col">Email dikirim</th><th scope="col">Batas telepon</th><th scope="col">Kontak</th><th scope="col">Status</th></tr></thead>
                        <tbody>
                          {followUps.map((followUp) => (
                            <tr key={followUp.id}>
                              <td className="table-primary">{followUp.nasabah.nama}</td>
                              <td className="date-cell">{followUp.emailSentAt ? formatDate(followUp.emailSentAt) : "—"}</td>
                              <td className="date-cell">{followUp.callDueAt ? formatDate(followUp.callDueAt) : "—"}</td>
                              <td><a className="secondary-button" href={`tel:${followUp.nasabah.telepon.replace(/[^\d+]/g, "")}`}>Telepon</a></td>
                              <td>
                                {followUp.calledAt
                                  ? <span className="status-pill status-disetujui">Selesai</span>
                                  : <button className="secondary-button" onClick={() => void markCallCompleted(followUp.id)} type="button">Tandai selesai</button>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}

        {customerToDelete && (
          <dialog
            aria-describedby="delete-customer-description"
            aria-labelledby="delete-customer-title"
            aria-modal="true"
            className="delete-dialog"
            onCancel={(event) => {
              event.preventDefault()
              closeDeleteDialog()
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget) closeDeleteDialog()
            }}
            ref={deleteDialogRef}
          >
            <div className="delete-dialog-heading">
              <span className="delete-dialog-icon"><Icon name="trash" /></span>
              <div>
                <p className="eyebrow">KONFIRMASI PENGHAPUSAN</p>
                <h2 id="delete-customer-title">Hapus data nasabah?</h2>
              </div>
            </div>
            <p className="delete-warning" id="delete-customer-description">
              Tindakan ini menghapus nasabah, semua rekening, dan riwayat transaksinya secara permanen.
              Penghapusan tidak dapat dibatalkan.
            </p>
            <div className="delete-customer-summary">
              <strong>{customerToDelete.nama}</strong>
              <span>
                {customerToDelete.rekening.length} rekening · {deletedCustomerTransactionCount} transaksi
              </span>
            </div>

            <form className="form-stack delete-form" noValidate onSubmit={handleDeleteCustomer}>
              <div className="form-field">
                <label htmlFor="delete-owner-name">Ketik ulang nama pemilik rekening</label>
                <input
                  autoComplete="off"
                  autoFocus
                  id="delete-owner-name"
                  onChange={(event) => setDeleteOwnerName(event.target.value)}
                  placeholder={customerToDelete.nama}
                  required
                  value={deleteOwnerName}
                />
                {deleteOwnerName.trim() !== customerToDelete.nama.trim()
                  ? <span className="field-hint">Nama harus sama persis dengan nama pemilik rekening.</span>
                  : <span className="field-hint">Nama cocok.</span>}
              </div>
              <div className="form-field">
                <label htmlFor="delete-confirmation">Ketik DELETE dengan huruf kapital</label>
                <input
                  autoComplete="off"
                  autoCapitalize="characters"
                  id="delete-confirmation"
                  maxLength={6}
                  onChange={(event) => setDeleteConfirmation(event.target.value)}
                  placeholder="DELETE"
                  required
                  value={deleteConfirmation}
                  aria-invalid={deleteConfirmation.length > 0 && deleteConfirmation !== "DELETE"}
                  aria-describedby="delete-confirmation-hint"
                />
                <span className={deleteConfirmation.length > 0 && deleteConfirmation !== "DELETE" ? "field-error" : "field-hint"} id="delete-confirmation-hint">
                  Masukkan tepat DELETE, tanpa spasi.
                </span>
              </div>
              {deleteError && <p className="field-error delete-error" role="alert">{deleteError}</p>}
              <div className="delete-dialog-actions">
                <button className="secondary-button" disabled={submitting === "delete"} onClick={closeDeleteDialog} type="button">
                  Batal
                </button>
                <button
                  className="danger-button"
                  disabled={
                    submitting === "delete" ||
                    deleteOwnerName.trim() !== customerToDelete.nama.trim() ||
                    deleteConfirmation !== "DELETE"
                  }
                  type="submit"
                >
                  <Icon name="trash" />
                  {submitting === "delete" ? "Menghapus…" : "Hapus permanen"}
                </button>
              </div>
            </form>
          </dialog>
        )}

        <footer className="app-footer">
          <span></span>
          <span>DanaAlir · Sistem Manajemen Perbankan</span>
        </footer>
      </main>
    </div>
  )
}

export default function Home() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    let active = true
    void fetch("/api/auth?role=MANAGER", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json()
        if (active && response.ok && result.user) setUser(result.user)
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setCheckingSession(false)
      })
    return () => { active = false }
  }, [])

  async function signOut() {
    await fetch("/api/auth?role=MANAGER", { method: "DELETE" })
    setUser(null)
  }

  if (checkingSession) {
    return <main className="auth-page"><p role="status">Memeriksa sesi manajer…</p></main>
  }
  if (user?.role === "MANAGER") {
    return <ManagerDashboard user={user} onSignOut={() => void signOut()} />
  }
  if (user?.role === "ADMIN") {
    return (
      <main className="auth-page">
        <section className="panel auth-panel">
          <h1>Akun administrator aktif</h1>
          <p className="panel-description">Akun ini tidak memiliki akses ke panel manajer.</p>
          <a className="primary-button" href="/administrator">Buka portal OJK & BI</a>
          <button className="secondary-button" onClick={() => void signOut()} type="button">Keluar</button>
        </section>
      </main>
    )
  }
  return <AuthCard role="MANAGER" onAuthenticated={setUser} />
}
