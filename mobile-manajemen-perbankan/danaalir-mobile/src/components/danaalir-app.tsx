import { useCallback, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import type { TextInputProps, ViewStyle } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  apiRequest,
  claimExistingAccount,
  completePasswordReset,
  createTransaction,
  getApiBaseUrl,
  getCurrentUser,
  getDestinationAccounts,
  getSavedToken,
  getTransactions,
  login,
  requestPasswordReset,
  requestAccountClaimCode,
  requestPinCode,
  registerCustomer,
  removeToken,
  saveTransactionPin,
  saveToken,
  verifyPinCode,
} from "@/lib/danaalir-api"
import type { DestinationAccount, Transaction, User } from "@/lib/danaalir-api"

type AuthView = "login" | "register" | "forgot"
type RegistrationKind = "new" | "existing"
type Tab = "home" | "history"
type TransactionKind = "SETOR" | "TARIK" | "TRANSFER"
type Notice = { tone: "success" | "error" | "info"; text: string }

const COLORS = {
  background: "#eef2f8",
  surface: "#f8faff",
  white: "#ffffff",
  navy: "#0f2f5a",
  blue: "#1e3a8a",
  text: "#15243a",
  muted: "#526177",
  line: "#d7e0ec",
  green: "#216744",
  greenSoft: "#e1f0e7",
  gold: "#745115",
  goldSoft: "#f5ecd9",
  red: "#8a3036",
  redSoft: "#f7e9e9",
}

const USER_SUFFIX = "@mobilensbh-danaalir"
const CENTER_NUMBER = "140507"
const EMPTY_ACCOUNTS: NonNullable<User["nasabah"]>["rekening"] = []

function currency(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value || 0)
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value))
}

function statusLabel(status: string) {
  if (status === "PENDING_APPROVAL") return "Menunggu pemeriksaan"
  if (status === "SUKSES") return "Berhasil"
  if (status === "DITOLAK") return "Ditolak"
  return status.replaceAll("_", " ")
}

function statusColor(status: string) {
  if (status === "SUKSES") return { backgroundColor: COLORS.greenSoft, color: COLORS.green }
  if (status === "DITOLAK") return { backgroundColor: COLORS.redSoft, color: COLORS.red }
  return { backgroundColor: COLORS.goldSoft, color: COLORS.gold }
}

function Field({
  label,
  hint,
  error,
  containerStyle,
  ...inputProps
}: TextInputProps & {
  label: string
  hint?: string
  error?: string
  containerStyle?: ViewStyle
}) {
  return (
    <View style={[styles.field, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#68778c"
        selectionColor={COLORS.blue}
        style={[styles.input, error ? styles.inputError : null, inputProps.multiline ? styles.multilineInput : null]}
        underlineColorAndroid="transparent"
        {...inputProps}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : hint ? <Text style={styles.hintText}>{hint}</Text> : null}
    </View>
  )
}

function RaisedButton({
  children,
  onPress,
  disabled,
  secondary,
  accessibilityLabel,
  style,
}: {
  children: ReactNode
  onPress: () => void
  disabled?: boolean
  secondary?: boolean
  accessibilityLabel?: string
  style?: ViewStyle
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.secondaryButton : styles.primaryButton,
        pressed && !disabled ? styles.buttonPressed : null,
        disabled ? styles.buttonDisabled : null,
        style,
      ]}
    >
      {children}
    </Pressable>
  )
}

function BrandMark() {
  return (
    <View style={styles.brandRow}>
      <View style={styles.brandMark}><Text style={styles.brandInitial}>D</Text></View>
      <View>
        <Text style={styles.brandName}>DanaAlir</Text>
        <Text style={styles.brandCaption}>BANKING · MOBILE</Text>
      </View>
    </View>
  )
}

function NoticeBanner({ notice }: { notice: Notice | null }) {
  if (!notice) return null
  const tone = notice.tone === "success"
    ? { backgroundColor: COLORS.greenSoft, borderColor: "#b7d9c7", color: COLORS.green }
    : notice.tone === "error"
      ? { backgroundColor: COLORS.redSoft, borderColor: "#e5c4c6", color: COLORS.red }
      : { backgroundColor: "#e8eff8", borderColor: "#c6d5e8", color: COLORS.blue }
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor }]}>
      <Text style={[styles.noticeText, { color: tone.color }]}>{notice.text}</Text>
    </View>
  )
}

export default function DanaAlirApp() {
  const [authView, setAuthView] = useState<AuthView>("login")
  const [resetStep, setResetStep] = useState<"request" | "complete">("request")
  const [registrationKind, setRegistrationKind] = useState<RegistrationKind>("new")
  const [claimStep, setClaimStep] = useState<"request" | "verify">("request")
  const [activeTab, setActiveTab] = useState<Tab>("home")
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [destinations, setDestinations] = useState<DestinationAccount[]>([])
  const [checkingSession, setCheckingSession] = useState(true)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [resetEmail, setResetEmail] = useState("")
  const [resetCode, setResetCode] = useState("")
  const [resetPassword, setResetPassword] = useState("")
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("")
  const [nama, setNama] = useState("")
  const [nik, setNik] = useState("")
  const [telepon, setTelepon] = useState("")
  const [email, setEmail] = useState("")
  const [saldoAwal, setSaldoAwal] = useState("")
  const [noRekening, setNoRekening] = useState("")
  const [claimCode, setClaimCode] = useState("")
  const [showBalance, setShowBalance] = useState(true)
  const [transactionKind, setTransactionKind] = useState<TransactionKind | null>(null)
  const [transactionAmount, setTransactionAmount] = useState("")
  const [transactionPin, setTransactionPin] = useState("")
  const [selectedSource, setSelectedSource] = useState("")
  const [selectedDestination, setSelectedDestination] = useState("")
  const [accountPicker, setAccountPicker] = useState<"source" | "destination" | null>(null)
  const [pinSheetVisible, setPinSheetVisible] = useState(false)
  const [pinSetupOpen, setPinSetupOpen] = useState(false)
  const [pinSetupStep, setPinSetupStep] = useState<"request" | "verify" | "set">("request")
  const [pinOtp, setPinOtp] = useState("")
  const [newPin, setNewPin] = useState("")
  const [confirmPin, setConfirmPin] = useState("")
  const [pinBusy, setPinBusy] = useState(false)

  const accounts = user?.nasabah?.rekening ?? EMPTY_ACCOUNTS
  const activeAccounts = useMemo(
    () => accounts.filter((account) => account.status === "AKTIF"),
    [accounts],
  )
  const sourceAccount = activeAccounts.find((account) => account.noRekening === selectedSource) ?? activeAccounts[0]
  const filteredDestinations = destinations.filter(
    (account) => account.noRekening !== sourceAccount?.noRekening,
  )

  const refreshDashboard = useCallback(async (activeToken: string) => {
    const [profile, activity, targetAccounts] = await Promise.all([
      getCurrentUser(activeToken),
      getTransactions(activeToken),
      getDestinationAccounts(activeToken),
    ])
    if (profile.user.role !== "CUSTOMER") {
      throw new Error("Akun ini bukan akun nasabah. Gunakan portal web yang sesuai.")
    }
    setUser(profile.user)
    setPinSheetVisible(!profile.user.pinActive)
    setTransactions(activity.data)
    setDestinations(targetAccounts.data)
    setSelectedSource((current) =>
      profile.user.nasabah?.rekening.some((account) => account.noRekening === current)
        ? current
        : profile.user.nasabah?.rekening.find((account) => account.status === "AKTIF")?.noRekening ?? "",
    )
  }, [])

  useEffect(() => {
    let active = true
    void getSavedToken()
      .then(async (savedToken) => {
        if (!savedToken) return
        try {
          await refreshDashboard(savedToken)
          if (active) setToken(savedToken)
        } catch {
          await removeToken()
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setCheckingSession(false)
      })
    return () => { active = false }
  }, [refreshDashboard])

  async function establishSession(sessionToken: string) {
    await saveToken(sessionToken)
    setToken(sessionToken)
    await refreshDashboard(sessionToken)
    setAuthView("login")
    setActiveTab("home")
    setNotice({ tone: "success", text: "Berhasil masuk. Data rekening tersinkron dengan server DanaAlir." })
  }

  async function handleLogin() {
    if (!username.trim() || !password) {
      setNotice({ tone: "error", text: "Masukkan username dan kata sandi." })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const result = await login(username.trim(), password)
      await establishSession(result.token)
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Login gagal." })
    } finally {
      setBusy(false)
    }
  }

  async function handleRegister() {
    if (registrationKind === "existing") {
      if (!noRekening.trim()) {
        setNotice({ tone: "error", text: "Masukkan nomor rekening." })
        return
      }

      if (claimStep === "request") {
        setBusy(true)
        setNotice(null)
        try {
          const result = await requestAccountClaimCode(noRekening.trim())
          setClaimStep("verify")
          setNotice({ tone: "info", text: result.message })
        } catch (error) {
          setNotice({ tone: "error", text: error instanceof Error ? error.message : "Kode verifikasi gagal diminta." })
        } finally {
          setBusy(false)
        }
        return
      }

      if (!/^\d{6}$/.test(claimCode) || !username.trim() || password.length < 10) {
        setNotice({ tone: "error", text: "Masukkan kode enam digit, username, dan kata sandi minimal 10 karakter." })
        return
      }

      setBusy(true)
      setNotice(null)
      try {
        const result = await claimExistingAccount({
          noRekening: noRekening.trim(),
          code: claimCode,
          username: username.trim(),
          password,
        })
        await establishSession(result.token)
        setPassword("")
        setClaimCode("")
      } catch (error) {
        setNotice({ tone: "error", text: error instanceof Error ? error.message : "Aktivasi akun gagal." })
      } finally {
        setBusy(false)
      }
      return
    }

    const cleanEmail = email.trim().toLowerCase()
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)
    if (!username.trim() || password.length < 10 || !nama.trim() || !/^\d{16}$/.test(nik.trim()) ||
      !/^(?:0|\+?62)8[1-9]\d{7,10}$/.test(telepon.trim()) || !emailValid) {
      setNotice({ tone: "error", text: "Lengkapi data. NIK 16 digit, nomor Indonesia, email valid, dan kata sandi minimal 10 karakter." })
      return
    }
    if (!saldoAwal.trim() || !Number.isSafeInteger(Number(saldoAwal)) || Number(saldoAwal) < 0) {
      setNotice({ tone: "error", text: "Setoran awal harus berupa angka nol atau lebih." })
      return
    }

    setBusy(true)
    setNotice(null)
    try {
      const result = await registerCustomer({
        username: username.trim(),
        password,
        nama: nama.trim(),
        nik: nik.trim(),
        telepon: telepon.trim(),
        email: cleanEmail,
        existingAccount: false,
        saldoAwal: saldoAwal.trim(),
      })
      await establishSession(result.token)
      setPassword("")
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Pendaftaran gagal." })
    } finally {
      setBusy(false)
    }
  }

  async function refresh() {
    if (!token) return
    setRefreshing(true)
    try {
      await refreshDashboard(token)
      setNotice({ tone: "success", text: "Saldo dan aktivitas terbaru sudah dimuat." })
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Data gagal diperbarui." })
    } finally {
      setRefreshing(false)
    }
  }

  function startPinSetup() {
    setPinSheetVisible(false)
    setPinSetupOpen(true)
    setPinSetupStep("request")
    setPinOtp("")
    setNewPin("")
    setConfirmPin("")
    setNotice(null)
  }

  function cancelPinSetup() {
    setPinSetupOpen(false)
    if (!user?.pinActive) setPinSheetVisible(true)
  }

  async function sendPinOtp() {
    if (!token) return
    setPinBusy(true)
    setNotice(null)
    try {
      const result = await requestPinCode(token)
      setPinSetupStep(result.verified ? "set" : "verify")
      setNotice({ tone: result.verified ? "success" : "info", text: result.message })
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "OTP PIN gagal dikirim." })
    } finally {
      setPinBusy(false)
    }
  }

  async function verifyPinOtp() {
    if (!token || !/^\d{6}$/.test(pinOtp)) {
      setNotice({ tone: "error", text: "Masukkan kode OTP enam digit dari email." })
      return
    }
    setPinBusy(true)
    setNotice(null)
    try {
      const result = await verifyPinCode(token, pinOtp)
      setPinSetupStep("set")
      setNotice({ tone: "success", text: result.message })
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Verifikasi OTP gagal." })
    } finally {
      setPinBusy(false)
    }
  }

  async function submitNewPin() {
    if (!token || !/^\d{6}$/.test(newPin) || newPin !== confirmPin) {
      setNotice({ tone: "error", text: "Masukkan PIN enam digit yang sama pada kedua kolom." })
      return
    }
    setPinBusy(true)
    setNotice(null)
    try {
      const result = await saveTransactionPin(token, newPin, confirmPin)
      await refreshDashboard(token)
      setPinSetupOpen(false)
      setPinOtp("")
      setNewPin("")
      setConfirmPin("")
      setNotice({ tone: "success", text: result.message })
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "PIN gagal disimpan." })
    } finally {
      setPinBusy(false)
    }
  }

  async function signOut() {
    if (token) {
      await apiRequest("/api/auth", { method: "DELETE", token }).catch(() => undefined)
    }
    await removeToken().catch(() => undefined)
    setToken(null)
    setUser(null)
    setTransactions([])
    setNotice(null)
    setPassword("")
    setPinSheetVisible(false)
    setPinSetupOpen(false)
  }

  async function sendPasswordResetCode() {
    const cleanEmail = resetEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setNotice({ tone: "error", text: "Masukkan email terdaftar yang valid." })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const result = await requestPasswordReset(cleanEmail)
      setResetStep("complete")
      setNotice({ tone: "info", text: result.message })
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Kode reset gagal diminta." })
    } finally {
      setBusy(false)
    }
  }

  async function submitPasswordReset() {
    const cleanEmail = resetEmail.trim().toLowerCase()
    if (!/^\d{6}$/.test(resetCode)) {
      setNotice({ tone: "error", text: "Masukkan kode OTP enam digit dari email." })
      return
    }
    if (resetPassword.length < 10 || resetPassword !== resetPasswordConfirm) {
      setNotice({ tone: "error", text: "Kata sandi harus 10–200 karakter dan kedua kolom harus sama." })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const result = await completePasswordReset({
        email: cleanEmail,
        code: resetCode,
        newPassword: resetPassword,
      })
      setNotice({ tone: "success", text: result.message })
      setAuthView("login")
      setPassword("")
      setResetStep("request")
      setResetCode("")
      setResetPassword("")
      setResetPasswordConfirm("")
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Reset kata sandi gagal." })
    } finally {
      setBusy(false)
    }
  }

  async function callCenter() {
    try {
      await Linking.openURL(`tel:${CENTER_NUMBER}`)
    } catch {
      Alert.alert(
        "Panggilan tidak tersedia",
        "Nomor alternatif belum diberikan. Gunakan kanal resmi DanaAlir yang tersedia.",
      )
    }
  }

  async function submitTransaction() {
    const amount = Number(transactionAmount)
    if (!token || !sourceAccount || !Number.isSafeInteger(amount) || amount < 10_000) {
      setNotice({ tone: "error", text: "Pilih rekening asal dan masukkan nominal minimal Rp10.000." })
      return
    }
    if (!/^\d{6}$/.test(transactionPin)) {
      setNotice({ tone: "error", text: "Masukkan PIN transaksi enam digit." })
      return
    }
    if (transactionKind === "TRANSFER" && !selectedDestination) {
      setNotice({ tone: "error", text: "Pilih rekening tujuan transfer." })
      return
    }

    setBusy(true)
    setNotice(null)
    try {
      const result = await createTransaction(token, {
        noRekening: sourceAccount.noRekening,
        jenis: transactionKind ?? "SETOR",
        nominal: amount,
        pin: transactionPin,
        ...(transactionKind === "TRANSFER" ? { tujuanTransfer: selectedDestination } : {}),
      })
      setNotice({ tone: result.data.status === "PENDING_APPROVAL" ? "info" : "success", text: result.message })
      setTransactionAmount("")
      setTransactionPin("")
      setSelectedDestination("")
      await refreshDashboard(token)
    } catch (error) {
      setNotice({ tone: "error", text: error instanceof Error ? error.message : "Transaksi gagal." })
    } finally {
      setBusy(false)
    }
  }

  function chooseTransaction(kind: TransactionKind) {
    setTransactionKind((current) => current === kind ? null : kind)
    setTransactionAmount("")
    setTransactionPin("")
    setSelectedDestination("")
    setNotice(null)
  }

  if (checkingSession) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator color={COLORS.blue} size="large" />
        <Text style={styles.loadingText}>Menyiapkan DanaAlir…</Text>
      </SafeAreaView>
    )
  }

  if (!token || !user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.authContent}
            keyboardShouldPersistTaps="handled"
          >
            <BrandMark />
            <View style={styles.authIntro}>
              <Text style={styles.eyebrow}>PERBANKAN DALAM GENGGAMAN</Text>
              <Text style={styles.authTitle}>
                {authView === "login" ? "Selamat datang kembali" : authView === "forgot" ? "Reset kata sandi" : "Buka akses DanaAlir"}
              </Text>
              <Text style={styles.bodyText}>
                {authView === "login"
                  ? "Masuk untuk melihat rekening dan mengelola transaksi Anda."
                  : authView === "forgot"
                    ? "Gunakan email terdaftar untuk menerima kode reset."
                    : "Daftarkan data sesuai identitas dan email aktif Anda."}
              </Text>
            </View>

            <NoticeBanner notice={notice} />
            {!getApiBaseUrl() && (
              <View style={styles.warningCard}>
                <Text style={styles.warningTitle}>Server belum dikonfigurasi</Text>
                <Text style={styles.warningText}>Isi EXPO_PUBLIC_API_URL dengan alamat server DanaAlir yang dapat dijangkau ponsel.</Text>
              </View>
            )}

            <View style={styles.card}>
              {authView === "login" ? (
                <>
                  <Text style={styles.sectionEyebrow}>AKUN NASABAH</Text>
                  <Text style={styles.cardTitle}>Masuk</Text>
                  <Field
                    autoCapitalize="none"
                    autoComplete="username"
                    autoCorrect={false}
                    label="Username"
                    onChangeText={setUsername}
                    placeholder="Contoh: nama.anda"
                    returnKeyType="next"
                    value={username}
                  />
                  <Text style={styles.suffixText}>Gunakan huruf kecil. Akhiran login: {USER_SUFFIX}</Text>
                  <Field
                    autoCapitalize="none"
                    autoComplete="current-password"
                    label="Kata sandi"
                    onChangeText={setPassword}
                    placeholder="Masukkan kata sandi"
                    returnKeyType="go"
                    secureTextEntry
                    value={password}
                    onSubmitEditing={() => void handleLogin()}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setAuthView("forgot")
                      setResetStep("request")
                      setResetCode("")
                      setNotice(null)
                    }}
                    style={styles.textLinkHit}
                  >
                    <Text style={styles.textLink}>Lupa kata sandi?</Text>
                  </Pressable>
                  <RaisedButton disabled={busy} onPress={() => void handleLogin()}>
                    {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Masuk ke rekening</Text>}
                  </RaisedButton>
                  <View style={styles.authDivider} />
                  <Text style={styles.smallLabel}>Belum memiliki akun aplikasi?</Text>
                  <RaisedButton secondary onPress={() => { setAuthView("register"); setRegistrationKind("existing"); setClaimStep("request"); setClaimCode(""); setNoRekening(""); setNotice(null) }}>
                    <Text style={styles.secondaryButtonText}>Saya sudah punya rekening</Text>
                  </RaisedButton>
                  <RaisedButton secondary onPress={() => { setAuthView("register"); setRegistrationKind("new"); setClaimStep("request"); setClaimCode(""); setNotice(null) }}>
                    <Text style={styles.secondaryButtonText}>Saya belum punya rekening</Text>
                  </RaisedButton>
                </>
              ) : authView === "forgot" ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => { setAuthView("login"); setNotice(null) }}
                    style={styles.backLink}
                  >
                    <Text style={styles.textLink}>‹ Kembali ke login</Text>
                  </Pressable>
                  <Text style={styles.sectionEyebrow}>PEMULIHAN AKUN NASABAH</Text>
                  <Text style={styles.cardTitle}>{resetStep === "request" ? "Kirim kode reset" : "Buat kata sandi baru"}</Text>
                  {resetStep === "request" ? (
                    <>
                      <Field
                        autoCapitalize="none"
                        autoComplete="email"
                        autoCorrect={false}
                        keyboardType="email-address"
                        label="Email terdaftar"
                        onChangeText={setResetEmail}
                        placeholder="nama@email.com"
                        value={resetEmail}
                      />
                      <RaisedButton disabled={busy} onPress={() => void sendPasswordResetCode()}>
                        {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Kirim kode OTP</Text>}
                      </RaisedButton>
                    </>
                  ) : (
                    <>
                      <Text style={styles.bodyText}>Jika email terdaftar, kode reset dikirim ke alamat tersebut. Kode berlaku 10 menit.</Text>
                      <Field
                        autoComplete="one-time-code"
                        keyboardType="number-pad"
                        label="Kode OTP"
                        maxLength={6}
                        onChangeText={(value) => setResetCode(value.replace(/[^\d]/g, ""))}
                        placeholder="6 digit"
                        value={resetCode}
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="new-password"
                        label="Kata sandi baru"
                        onChangeText={setResetPassword}
                        placeholder="Minimal 10 karakter"
                        secureTextEntry
                        value={resetPassword}
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="new-password"
                        label="Ketik ulang kata sandi baru"
                        onChangeText={setResetPasswordConfirm}
                        placeholder="Ulangi kata sandi"
                        secureTextEntry
                        value={resetPasswordConfirm}
                      />
                      <RaisedButton disabled={busy} onPress={() => void submitPasswordReset()}>
                        {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Simpan kata sandi baru</Text>}
                      </RaisedButton>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => { setResetStep("request"); setResetCode(""); setNotice(null) }}
                        style={styles.textLinkHit}
                      >
                        <Text style={styles.textLink}>Kirim ulang kode</Text>
                      </Pressable>
                    </>
                  )}
                </>
              ) : (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => { setAuthView("login"); setNotice(null) }}
                    style={styles.backLink}
                  >
                    <Text style={styles.textLink}>‹ Kembali ke login</Text>
                  </Pressable>
                  <Text style={styles.sectionEyebrow}>PENDAFTARAN NASABAH</Text>
                  <Text style={styles.cardTitle}>{registrationKind === "existing" ? "Hubungkan rekening" : "Buka rekening"}</Text>
                  <Text style={styles.bodyText}>
                    {registrationKind === "existing"
                      ? "Kami akan mengirim kode sekali pakai ke email yang sudah tercatat di server."
                      : "Isi detail identitas, email aktif, dan setoran awal."}
                  </Text>
                  <View style={styles.choiceRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: registrationKind === "existing" }}
                      onPress={() => { setRegistrationKind("existing"); setClaimStep("request"); setClaimCode(""); setNotice(null) }}
                      style={[styles.choiceButton, registrationKind === "existing" ? styles.choiceSelected : null]}
                    >
                      <Text style={[styles.choiceText, registrationKind === "existing" ? styles.choiceTextSelected : null]}>Sudah punya rekening</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: registrationKind === "new" }}
                      onPress={() => { setRegistrationKind("new"); setClaimStep("request"); setClaimCode(""); setNotice(null) }}
                      style={[styles.choiceButton, registrationKind === "new" ? styles.choiceSelected : null]}
                    >
                      <Text style={[styles.choiceText, registrationKind === "new" ? styles.choiceTextSelected : null]}>Buka rekening baru</Text>
                    </Pressable>
                  </View>
                  {registrationKind === "existing" ? (
                    <>
                      <Field
                        autoCapitalize="characters"
                        autoComplete="off"
                        label="Nomor rekening"
                        onChangeText={setNoRekening}
                        placeholder="Contoh: ACC123456"
                        value={noRekening}
                      />
                      {claimStep === "request" ? (
                        <>
                          <Text style={styles.hintText}>
                            Nama, NIK, telepon, dan email tidak perlu diisi ulang. Kode dikirim ke email yang tercatat.
                            Jika email belum tercatat atau kode tidak sampai, hubungi 140507.
                          </Text>
                          <RaisedButton disabled={busy} onPress={() => void handleRegister()}>
                            {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Kirim kode verifikasi</Text>}
                          </RaisedButton>
                        </>
                      ) : (
                        <>
                          <Field
                            autoComplete="one-time-code"
                            keyboardType="number-pad"
                            label="Kode verifikasi email"
                            maxLength={6}
                            onChangeText={(value) => setClaimCode(value.replace(/[^\d]/g, ""))}
                            placeholder="6 digit · berlaku 10 menit"
                            value={claimCode}
                          />
                          <Field
                            autoCapitalize="none"
                            autoComplete="username-new"
                            autoCorrect={false}
                            label="Buat username"
                            onChangeText={setUsername}
                            placeholder="Contoh: nama.anda"
                            value={username}
                            hint={`Akan menjadi ${username.trim() || "username"}${USER_SUFFIX}`}
                          />
                          <Field
                            autoCapitalize="none"
                            autoComplete="new-password"
                            label="Buat kata sandi"
                            onChangeText={setPassword}
                            placeholder="Minimal 10 karakter"
                            secureTextEntry
                            value={password}
                          />
                          <RaisedButton disabled={busy} onPress={() => void handleRegister()}>
                            {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Verifikasi dan aktifkan akun</Text>}
                          </RaisedButton>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => { setClaimStep("request"); setClaimCode(""); setNotice(null) }}
                            style={styles.textLinkHit}
                          >
                            <Text style={styles.textLink}>Minta kode baru</Text>
                          </Pressable>
                          <Text style={styles.hintText}>Jika kode tidak sampai, hubungi pengelola DanaAlir di 140507.</Text>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <Field
                        autoComplete="name"
                        label="Nama lengkap"
                        onChangeText={setNama}
                        placeholder="Sesuai identitas"
                        value={nama}
                      />
                      <Field
                        autoComplete="off"
                        keyboardType="number-pad"
                        label="NIK (16 digit)"
                        maxLength={16}
                        onChangeText={setNik}
                        placeholder="Masukkan 16 digit NIK"
                        value={nik}
                      />
                      <Field
                        autoComplete="tel"
                        keyboardType="phone-pad"
                        label="Nomor telepon"
                        maxLength={15}
                        onChangeText={setTelepon}
                        placeholder="08xx atau +628xx"
                        value={telepon}
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="email"
                        autoCorrect={false}
                        keyboardType="email-address"
                        label="Email aktif"
                        onChangeText={setEmail}
                        placeholder="nama@email.com"
                        value={email}
                      />
                      <Field
                        keyboardType="number-pad"
                        label="Setoran awal"
                        onChangeText={(value) => setSaldoAwal(value.replace(/[^\d]/g, ""))}
                        placeholder="Minimal Rp0"
                        value={saldoAwal}
                        hint="Dana awal dicatat di buku besar demo DanaAlir."
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="username-new"
                        autoCorrect={false}
                        label="Buat username"
                        onChangeText={setUsername}
                        placeholder="Contoh: nama.anda"
                        value={username}
                        hint={`Akan menjadi ${username.trim() || "username"}${USER_SUFFIX}`}
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="new-password"
                        label="Buat kata sandi"
                        onChangeText={setPassword}
                        placeholder="Minimal 10 karakter"
                        secureTextEntry
                        value={password}
                      />
                      <RaisedButton disabled={busy} onPress={() => void handleRegister()}>
                        {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Daftar dan lanjutkan</Text>}
                      </RaisedButton>
                    </>
                  )}
                </>
              )}
            </View>
            <Text style={styles.demoFootnote}>Layanan transaksi ini terhubung ke server aplikasi, bukan jaringan pembayaran antarbank.</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    )
  }

  if (pinSetupOpen) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.pinPageContent} keyboardShouldPersistTaps="handled">
            <BrandMark />
            {user.pinActive && (
              <Pressable accessibilityRole="button" onPress={cancelPinSetup} style={styles.backLink}>
                <Text style={styles.textLink}>‹ Kembali ke rekening</Text>
              </Pressable>
            )}
            <Text style={styles.eyebrow}>KEAMANAN TRANSAKSI</Text>
            <Text style={styles.authTitle}>{user.pinActive ? "Ganti atau pulihkan PIN" : "Buat PIN transaksi"}</Text>
            <Text style={styles.bodyText}>
              Verifikasi email terdaftar dahulu. PIN enam digit ini diminta setiap kali Anda bertransaksi.
            </Text>
            <NoticeBanner notice={notice} />

            <View style={styles.card}>
              {pinSetupStep === "request" && (
                <>
                  <Text style={styles.sectionTitle}>Langkah 1 · Verifikasi email</Text>
                  <Text style={styles.bodyText}>Kami mengirim kode OTP ke email yang tercatat di server.</Text>
                  <RaisedButton disabled={pinBusy} onPress={() => void sendPinOtp()}>
                    {pinBusy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Kirim kode OTP</Text>}
                  </RaisedButton>
                </>
              )}
              {pinSetupStep === "verify" && (
                <>
                  <Text style={styles.sectionTitle}>Langkah 1 · Masukkan OTP</Text>
                  <Field
                    autoComplete="one-time-code"
                    keyboardType="number-pad"
                    label="Kode OTP email"
                    maxLength={6}
                    onChangeText={(value) => setPinOtp(value.replace(/[^\d]/g, ""))}
                    placeholder="6 digit · berlaku 10 menit"
                    value={pinOtp}
                  />
                  <RaisedButton disabled={pinBusy} onPress={() => void verifyPinOtp()}>
                    {pinBusy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Verifikasi email</Text>}
                  </RaisedButton>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => { setPinSetupStep("request"); setPinOtp(""); setNotice(null) }}
                    style={styles.textLinkHit}
                  >
                    <Text style={styles.textLink}>Kirim ulang kode</Text>
                  </Pressable>
                </>
              )}
              {pinSetupStep === "set" && (
                <>
                  <Text style={styles.sectionTitle}>Langkah 2 · Buat PIN baru</Text>
                  <Field
                    autoComplete="off"
                    keyboardType="number-pad"
                    label="PIN baru"
                    maxLength={6}
                    onChangeText={(value) => setNewPin(value.replace(/[^\d]/g, ""))}
                    placeholder="6 digit"
                    secureTextEntry
                    value={newPin}
                  />
                  <Field
                    autoComplete="off"
                    keyboardType="number-pad"
                    label="Ketik ulang PIN"
                    maxLength={6}
                    onChangeText={(value) => setConfirmPin(value.replace(/[^\d]/g, ""))}
                    placeholder="Ulangi 6 digit PIN"
                    secureTextEntry
                    value={confirmPin}
                  />
                  <Text style={styles.hintText}>Hindari angka berulang atau berurutan. Jangan bagikan PIN kepada siapa pun.</Text>
                  <RaisedButton disabled={pinBusy} onPress={() => void submitNewPin()}>
                    {pinBusy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Simpan PIN</Text>}
                  </RaisedButton>
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.appFrame}>
        <ScrollView
          contentContainerStyle={styles.dashboardContent}
          refreshControl={<RefreshControl onRefresh={() => void refresh()} refreshing={refreshing} tintColor={COLORS.blue} />}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.dashboardHeader}>
            <View>
              <Text style={styles.eyebrow}>DANAALIR MOBILE</Text>
              <Text style={styles.greeting}>Halo, {user.nasabah?.nama?.split(" ")[0] || "Nasabah"}</Text>
            </View>
            <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.signOutButton}>
              <Text style={styles.signOutText}>Keluar</Text>
            </Pressable>
          </View>

          <NoticeBanner notice={notice} />

          {activeTab === "home" ? (
            <>
              <View style={styles.balanceCard}>
                <View style={styles.balanceTopRow}>
                  <Text style={styles.balanceCaption}>SALDO TERSEDIA</Text>
                  <Pressable
                    accessibilityLabel={showBalance ? "Sembunyikan saldo" : "Tampilkan saldo"}
                    accessibilityRole="button"
                    accessibilityState={{ selected: showBalance }}
                    onPress={() => setShowBalance((current) => !current)}
                    style={styles.balanceVisibility}
                  >
                    <Text style={styles.balanceVisibilityText}>{showBalance ? "Sembunyikan" : "Tampilkan"}</Text>
                  </Pressable>
                </View>
                <Text adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={1} style={styles.balanceAmount}>
                  {showBalance ? currency(Math.max(0, (sourceAccount?.saldo ?? 0) - (sourceAccount?.saldoDitahan ?? 0))) : "••••••••"}
                </Text>
                <View style={styles.balanceDivider} />
                <View style={styles.accountDetails}>
                  <View>
                    <Text style={styles.balanceCaption}>REKENING AKTIF</Text>
                    <Text style={styles.accountNumber}>{sourceAccount?.noRekening ?? "Belum tersedia"}</Text>
                  </View>
                  <View style={styles.accountStatus}>
                    <View style={styles.statusIndicator} />
                    <Text style={styles.activeLabel}>{activeAccounts.length} aktif</Text>
                  </View>
                </View>
                {(sourceAccount?.saldoDitahan ?? 0) > 0 && (
                  <View style={styles.heldBalance}>
                    <Text style={styles.heldLabel}>Dana menunggu pemeriksaan</Text>
                    <Text style={styles.heldAmount}>{currency(sourceAccount?.saldoDitahan ?? 0)}</Text>
                  </View>
                )}
                <View style={styles.pinStatusRow}>
                  <View>
                    <Text style={styles.pinStatusLabel}>PIN TRANSAKSI</Text>
                    <Text style={styles.pinStatusValue}>{user.pinActive ? "PIN aktif" : "PIN belum aktif"}</Text>
                  </View>
                  {user.pinActive && (
                    <Pressable accessibilityRole="button" onPress={startPinSetup} style={styles.pinManageButton}>
                      <Text style={styles.pinManageText}>Ganti / lupa PIN</Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {accounts.length > 1 && (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Pilih rekening</Text>
                  {activeAccounts.map((account) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: account.noRekening === sourceAccount?.noRekening }}
                      key={account.noRekening}
                      onPress={() => {
                        setSelectedSource(account.noRekening)
                        setTransactionPin("")
                      }}
                      style={[styles.accountOption, account.noRekening === sourceAccount?.noRekening ? styles.accountOptionSelected : null]}
                    >
                      <Text style={styles.accountOptionNumber}>{account.noRekening}</Text>
                      <Text style={styles.accountOptionBalance}>{currency(account.saldo - account.saldoDitahan)}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <View style={styles.quickActions}>
                {([
                  ["SETOR", "Setor"],
                  ["TARIK", "Tarik"],
                  ["TRANSFER", "Transfer"],
                ] as const).map(([kind, label]) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: transactionKind === kind }}
                    key={kind}
                    onPress={() => chooseTransaction(kind)}
                    style={({ pressed }) => [
                      styles.quickAction,
                      transactionKind === kind ? styles.quickActionSelected : null,
                      pressed ? styles.buttonPressed : null,
                    ]}
                  >
                    <Text style={[styles.quickActionTitle, transactionKind === kind ? styles.quickActionTitleSelected : null]}>{label}</Text>
                    <Text style={styles.quickActionDescription}>
                      {kind === "SETOR" ? "Tambah dana" : kind === "TARIK" ? "Tarik dana" : "Antar rekening"}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {transactionKind && (
                <View style={styles.card}>
                  <View style={styles.cardHeadingRow}>
                    <View>
                      <Text style={styles.sectionEyebrow}>TRANSAKSI BARU</Text>
                      <Text style={styles.sectionTitle}>{transactionKind === "SETOR" ? "Setor dana" : transactionKind === "TARIK" ? "Tarik dana" : "Transfer rekening"}</Text>
                    </View>
                    <Pressable accessibilityRole="button" onPress={() => setTransactionKind(null)} style={styles.closeButton}>
                      <Text style={styles.closeButtonText}>Tutup</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    accessibilityLabel={`Rekening asal ${sourceAccount?.noRekening ?? "belum dipilih"}`}
                    accessibilityRole="button"
                    disabled={activeAccounts.length < 2}
                    onPress={() => setAccountPicker("source")}
                    style={[styles.selectControl, activeAccounts.length < 2 ? styles.disabledSelect : null]}
                  >
                    <View>
                      <Text style={styles.selectLabel}>Rekening asal</Text>
                      <Text style={styles.selectValue}>{sourceAccount?.noRekening ?? "Tidak ada rekening aktif"}</Text>
                    </View>
                    {activeAccounts.length > 1 && <Text style={styles.chevron}>⌄</Text>}
                  </Pressable>

                  {transactionKind === "TRANSFER" && (
                    <Pressable
                      accessibilityLabel={`Rekening tujuan ${selectedDestination || "belum dipilih"}`}
                      accessibilityRole="button"
                      disabled={filteredDestinations.length === 0}
                      onPress={() => setAccountPicker("destination")}
                      style={[styles.selectControl, filteredDestinations.length === 0 ? styles.disabledSelect : null]}
                    >
                      <View>
                        <Text style={styles.selectLabel}>Rekening tujuan</Text>
                        <Text style={styles.selectValue}>
                          {filteredDestinations.find((account) => account.noRekening === selectedDestination)
                            ? `${filteredDestinations.find((account) => account.noRekening === selectedDestination)?.noRekening} · ${filteredDestinations.find((account) => account.noRekening === selectedDestination)?.nasabah.nama}`
                            : filteredDestinations.length ? "Pilih rekening penerima" : "Belum ada rekening tujuan"}
                        </Text>
                      </View>
                      {filteredDestinations.length > 0 && <Text style={styles.chevron}>⌄</Text>}
                    </Pressable>
                  )}

                  <Field
                    keyboardType="number-pad"
                    label="Nominal"
                    onChangeText={(value) => {
                      setTransactionAmount(value.replace(/[^\d]/g, ""))
                      setTransactionPin("")
                    }}
                    placeholder="Minimal Rp10.000"
                    value={transactionAmount}
                  />
                  {Number(transactionAmount) >= 20_000_000 && (
                    <View style={styles.warningCard}>
                      <Text style={styles.warningTitle}>Pemeriksaan tambahan</Text>
                      <Text style={styles.warningText}>Transaksi Rp20 juta atau lebih akan ditahan sampai administrator meninjaunya.</Text>
                    </View>
                  )}
                  <Field
                    autoComplete="off"
                    keyboardType="number-pad"
                    label="PIN transaksi"
                    maxLength={6}
                    onChangeText={(value) => setTransactionPin(value.replace(/[^\d]/g, ""))}
                    placeholder="Masukkan 6 digit PIN"
                    secureTextEntry
                    value={transactionPin}
                  />
                  <RaisedButton disabled={busy || !sourceAccount || (transactionKind === "TRANSFER" && !filteredDestinations.length)} onPress={() => void submitTransaction()}>
                    {busy ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.primaryButtonText}>Konfirmasi transaksi</Text>}
                  </RaisedButton>
                  <Text style={styles.demoFootnote}>Transfer hanya tersedia ke rekening aktif yang terdaftar pada server DanaAlir.</Text>
                </View>
              )}

              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionEyebrow}>AKTIVITAS TERBARU</Text>
                  <Text style={styles.sectionTitle}>Mutasi rekening</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setActiveTab("history")} style={styles.textLinkHit}>
                  <Text style={styles.textLink}>Lihat semua</Text>
                </Pressable>
              </View>
              {transactions.slice(0, 4).map((transaction) => (
                <TransactionRow key={transaction.id} transaction={transaction} />
              ))}
              {transactions.length === 0 && <EmptyState text="Belum ada aktivitas. Transaksi Anda akan tampil di sini." />}

              <Pressable
                accessibilityRole="button"
                onPress={() => void callCenter()}
                style={({ pressed }) => [styles.supportCard, pressed ? styles.buttonPressed : null]}
              >
                <View>
                  <Text style={styles.supportLabel}>PERLU BANTUAN?</Text>
                  <Text style={styles.supportTitle}>Hubungi Call Center</Text>
                  <Text style={styles.supportNumber}>{CENTER_NUMBER}</Text>
                </View>
                <Text style={styles.callAction}>Telepon</Text>
              </Pressable>
              <Text style={styles.demoFootnote}>Nomor alternatif belum tersedia. Gunakan kanal resmi DanaAlir jika nomor utama tidak dapat dihubungi.</Text>
            </>
          ) : (
            <>
              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionEyebrow}>RIWAYAT REKENING</Text>
                  <Text style={styles.sectionTitle}>Semua transaksi</Text>
                </View>
                <Text style={styles.recordCount}>{transactions.length} mutasi</Text>
              </View>
              {transactions.map((transaction) => (
                <TransactionRow key={transaction.id} transaction={transaction} />
              ))}
              {transactions.length === 0 && <EmptyState text="Belum ada transaksi tercatat." />}
            </>
          )}
        </ScrollView>

        <View style={styles.bottomNav}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "home" }}
            onPress={() => setActiveTab("home")}
            style={styles.bottomNavItem}
          >
            <Text style={[styles.bottomNavLabel, activeTab === "home" ? styles.bottomNavLabelActive : null]}>Beranda</Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === "history" }}
            onPress={() => setActiveTab("history")}
            style={styles.bottomNavItem}
          >
            <Text style={[styles.bottomNavLabel, activeTab === "history" ? styles.bottomNavLabelActive : null]}>Aktivitas</Text>
          </Pressable>
        </View>
      </View>

      <Modal
        animationType="fade"
        onRequestClose={() => setAccountPicker(null)}
        transparent
        visible={accountPicker !== null}
      >
        <View style={styles.modalScrim}>
          <SafeAreaView style={styles.modalSafeArea}>
            <View accessibilityViewIsModal style={styles.modalCard}>
              <Text style={styles.sectionEyebrow}>PILIH REKENING</Text>
              <Text style={styles.sectionTitle}>{accountPicker === "source" ? "Rekening asal" : "Rekening tujuan"}</Text>
              <ScrollView style={styles.modalOptions}>
                {(accountPicker === "source" ? activeAccounts : filteredDestinations).map((account) => {
                  const accountNumber = "noRekening" in account ? account.noRekening : ""
                  const accountName = "nasabah" in account ? account.nasabah.nama : ""
                  const selected = accountPicker === "source"
                    ? selectedSource === accountNumber
                    : selectedDestination === accountNumber
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={accountNumber}
                      onPress={() => {
                        if (accountPicker === "source") {
                          setSelectedSource(accountNumber)
                          setSelectedDestination("")
                          setTransactionPin("")
                        } else {
                          setSelectedDestination(accountNumber)
                          setTransactionPin("")
                        }
                        setAccountPicker(null)
                      }}
                      style={[styles.modalOption, selected ? styles.modalOptionSelected : null]}
                    >
                      <Text style={styles.accountOptionNumber}>{accountNumber}{accountName ? ` · ${accountName}` : ""}</Text>
                      {accountPicker === "source" && "saldo" in account
                        ? <Text style={styles.accountOptionBalance}>{currency(account.saldo - account.saldoDitahan)}</Text>
                        : null}
                    </Pressable>
                  )
                })}
              </ScrollView>
              <RaisedButton secondary onPress={() => setAccountPicker(null)}>
                <Text style={styles.secondaryButtonText}>Tutup</Text>
              </RaisedButton>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (user.pinActive) setPinSheetVisible(false)
        }}
        transparent
        visible={pinSheetVisible && !pinSetupOpen}
      >
        <View style={styles.pinSheetScrim}>
          <View accessibilityViewIsModal style={styles.pinSheet}>
            <View style={styles.pinSheetHandle} />
            <Text style={styles.sectionEyebrow}>KEAMANAN REKENING</Text>
            <Text style={styles.sectionTitle}>PIN transaksi belum aktif</Text>
            <Text style={styles.bodyText}>Buat PIN untuk mengonfirmasi setor, tarik, dan transfer. Kode OTP dikirim ke email terdaftar.</Text>
            <RaisedButton onPress={startPinSetup}>
              <Text style={styles.primaryButtonText}>Buat PIN sekarang</Text>
            </RaisedButton>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

function TransactionRow({ transaction }: { transaction: Transaction }) {
  const isIncoming = transaction.jenis === "SETOR"
  const delta = isIncoming ? "+" : transaction.jenis === "TARIK" ? "−" : ""
  const colors = statusColor(transaction.status)
  return (
    <View style={styles.transactionRow}>
      <View style={[styles.transactionMark, isIncoming ? styles.transactionMarkIn : transaction.status === "PENDING_APPROVAL" ? styles.transactionMarkPending : styles.transactionMarkOut]}>
        <Text style={styles.transactionMarkText}>{transaction.jenis.slice(0, 1)}</Text>
      </View>
      <View style={styles.transactionCopy}>
        <Text style={styles.transactionTitle}>{transaction.jenis === "TRANSFER" ? "Transfer" : transaction.jenis === "SETOR" ? "Setoran" : "Penarikan"}</Text>
        <Text style={styles.transactionMeta}>{dateLabel(transaction.waktu)}</Text>
        <View style={[styles.statusPill, { backgroundColor: colors.backgroundColor }]}>
          <Text style={[styles.statusText, { color: colors.color }]}>{statusLabel(transaction.status)}</Text>
        </View>
      </View>
      <Text style={[styles.transactionAmount, isIncoming ? styles.amountIn : null]}>
        {delta}{currency(transaction.nominal)}
      </Text>
    </View>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>Belum ada data</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  loadingScreen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, backgroundColor: COLORS.background },
  loadingText: { color: COLORS.muted, fontSize: 14 },
  authContent: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 36, gap: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 },
  brandMark: {
    width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.white,
    shadowColor: "#203858", shadowOffset: { width: 4, height: 5 }, shadowOpacity: 0.13, shadowRadius: 10, elevation: 3,
  },
  brandInitial: { color: COLORS.navy, fontSize: 22, fontWeight: "800" },
  brandName: { color: COLORS.navy, fontSize: 19, fontWeight: "800", letterSpacing: -0.5 },
  brandCaption: { marginTop: 2, color: COLORS.muted, fontSize: 9, fontWeight: "700", letterSpacing: 1.1 },
  authIntro: { gap: 7, marginBottom: 2 },
  eyebrow: { color: COLORS.blue, fontSize: 10, fontWeight: "800", letterSpacing: 1.3 },
  authTitle: { color: COLORS.text, fontSize: 30, lineHeight: 36, fontWeight: "700", letterSpacing: -0.8 },
  bodyText: { color: COLORS.muted, fontSize: 14, lineHeight: 21 },
  card: {
    padding: 18, gap: 14, borderRadius: 20, backgroundColor: COLORS.surface,
    borderWidth: 1, borderColor: COLORS.white,
    shadowColor: "#233b5b", shadowOffset: { width: 6, height: 7 }, shadowOpacity: 0.12, shadowRadius: 16, elevation: 4,
  },
  sectionEyebrow: { color: COLORS.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.15 },
  cardTitle: { marginTop: -7, color: COLORS.text, fontSize: 22, fontWeight: "700", letterSpacing: -0.4 },
  field: { gap: 7 },
  fieldLabel: { color: "#34445a", fontSize: 13, fontWeight: "700" },
  input: {
    minHeight: 50, paddingHorizontal: 14, paddingVertical: 11,
    borderWidth: 1, borderColor: COLORS.line, borderRadius: 13,
    backgroundColor: "#f0f3f8", color: COLORS.text, fontSize: 16,
    shadowColor: "#243954", shadowOffset: { width: 2, height: 3 }, shadowOpacity: 0.08, shadowRadius: 5, elevation: 1,
  },
  inputError: { borderColor: "#b85a5f" },
  multilineInput: { minHeight: 82, textAlignVertical: "top" },
  hintText: { color: COLORS.muted, fontSize: 11, lineHeight: 16 },
  errorText: { color: COLORS.red, fontSize: 12, fontWeight: "600" },
  suffixText: { marginTop: -8, color: COLORS.muted, fontSize: 11, lineHeight: 16 },
  button: {
    minHeight: 50, paddingHorizontal: 16, borderRadius: 14,
    alignItems: "center", justifyContent: "center",
  },
  primaryButton: {
    backgroundColor: COLORS.navy,
    shadowColor: "#132e50", shadowOffset: { width: 3, height: 4 }, shadowOpacity: 0.2, shadowRadius: 7, elevation: 3,
  },
  secondaryButton: {
    borderWidth: 1, borderColor: "#d3dce8", backgroundColor: "#f5f7fb",
    shadowColor: "#253b59", shadowOffset: { width: 2, height: 3 }, shadowOpacity: 0.09, shadowRadius: 5, elevation: 1,
  },
  buttonPressed: { opacity: 0.82 },
  buttonDisabled: { opacity: 0.55 },
  primaryButtonText: { color: COLORS.white, fontSize: 15, fontWeight: "700" },
  secondaryButtonText: { color: COLORS.navy, fontSize: 13, fontWeight: "700" },
  textLinkHit: { minHeight: 44, alignSelf: "flex-end", justifyContent: "center", paddingHorizontal: 3 },
  textLink: { color: COLORS.blue, fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
  authDivider: { height: 1, marginVertical: 2, backgroundColor: COLORS.line },
  smallLabel: { marginBottom: -8, color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  backLink: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingRight: 8 },
  choiceRow: { flexDirection: "row", gap: 9 },
  choiceButton: {
    minHeight: 56, flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 10,
    borderRadius: 13, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#f1f4f9",
  },
  choiceSelected: { borderColor: "#7990b5", backgroundColor: "#e2eaf5" },
  choiceText: { color: COLORS.muted, textAlign: "center", fontSize: 12, fontWeight: "600" },
  choiceTextSelected: { color: COLORS.navy, fontWeight: "700" },
  notice: { paddingHorizontal: 13, paddingVertical: 11, borderWidth: 1, borderRadius: 12 },
  noticeText: { fontSize: 12, lineHeight: 18, fontWeight: "600" },
  warningCard: { padding: 12, borderWidth: 1, borderColor: "#e8d4b0", borderRadius: 12, backgroundColor: COLORS.goldSoft, gap: 3 },
  warningTitle: { color: COLORS.gold, fontSize: 12, fontWeight: "700" },
  warningText: { color: "#694916", fontSize: 12, lineHeight: 17 },
  supportLink: {
    minHeight: 62, paddingHorizontal: 15, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderRadius: 14, borderWidth: 1, borderColor: "#d3dce8", backgroundColor: "#f6f8fc",
  },
  supportCard: {
    minHeight: 76, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 15, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: COLORS.white,
    backgroundColor: COLORS.surface, shadowColor: "#203753", shadowOffset: { width: 3, height: 4 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 2,
  },
  supportLabel: { color: COLORS.muted, fontSize: 10, fontWeight: "700", letterSpacing: 0.45 },
  supportNumber: { marginTop: 3, color: COLORS.navy, fontSize: 17, fontWeight: "800", letterSpacing: 0.2 },
  supportTitle: { marginTop: 3, color: COLORS.text, fontSize: 14, fontWeight: "700" },
  callAction: { color: COLORS.blue, fontSize: 12, fontWeight: "700" },
  demoFootnote: { color: COLORS.muted, fontSize: 10, lineHeight: 15, textAlign: "center" },
  appFrame: { flex: 1, width: "100%", maxWidth: 620, alignSelf: "center" },
  dashboardContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 24, gap: 15 },
  pinPageContent: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 20, paddingTop: 18, paddingBottom: 36, gap: 16 },
  dashboardHeader: { minHeight: 56, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  greeting: { marginTop: 3, color: COLORS.text, fontSize: 24, fontWeight: "700", letterSpacing: -0.5 },
  signOutButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface },
  signOutText: { color: COLORS.blue, fontSize: 12, fontWeight: "700" },
  balanceCard: {
    padding: 20, borderRadius: 22, backgroundColor: COLORS.navy,
    shadowColor: "#142d4b", shadowOffset: { width: 6, height: 8 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 5,
  },
  balanceTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  balanceCaption: { color: "#d5e0f0", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  balanceVisibility: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  balanceVisibilityText: { color: "#fff", fontSize: 11, fontWeight: "600", textDecorationLine: "underline" },
  balanceAmount: { marginTop: 9, color: COLORS.white, fontSize: 30, fontWeight: "800", letterSpacing: -0.8 },
  balanceDivider: { height: 1, marginVertical: 16, backgroundColor: "rgba(255,255,255,0.22)" },
  accountDetails: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  accountNumber: { marginTop: 5, color: COLORS.white, fontSize: 15, fontWeight: "700", letterSpacing: 0.4 },
  accountStatus: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.13)" },
  statusIndicator: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#76d6a5" },
  activeLabel: { color: COLORS.white, fontSize: 11, fontWeight: "600" },
  heldBalance: { marginTop: 17, paddingTop: 13, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.2)", flexDirection: "row", justifyContent: "space-between", gap: 10 },
  heldLabel: { color: "#f3d996", fontSize: 11, fontWeight: "600" },
  heldAmount: { color: "#fff", fontSize: 12, fontWeight: "700" },
  pinStatusRow: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.2)", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  pinStatusLabel: { color: "#d5e0f0", fontSize: 9, fontWeight: "700", letterSpacing: 0.8 },
  pinStatusValue: { marginTop: 4, color: COLORS.white, fontSize: 12, fontWeight: "700" },
  pinManageButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  pinManageText: { color: "#fff", fontSize: 11, fontWeight: "700", textDecorationLine: "underline" },
  accountOption: { minHeight: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 11, borderRadius: 11 },
  accountOptionSelected: { backgroundColor: "#e2eaf5" },
  accountOptionNumber: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  accountOptionBalance: { color: COLORS.green, fontSize: 12, fontWeight: "700" },
  quickActions: { flexDirection: "row", gap: 10 },
  quickAction: {
    minHeight: 78, flex: 1, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 12,
    borderRadius: 16, borderWidth: 1, borderColor: COLORS.white, backgroundColor: "#f8faff",
    shadowColor: "#243954", shadowOffset: { width: 3, height: 4 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 2,
  },
  quickActionSelected: { borderColor: "#9badc8", backgroundColor: "#e5edf9" },
  quickActionTitle: { color: COLORS.navy, fontSize: 14, fontWeight: "700" },
  quickActionTitleSelected: { color: COLORS.blue },
  quickActionDescription: { marginTop: 4, color: COLORS.muted, fontSize: 10, lineHeight: 14 },
  cardHeadingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  sectionTitle: { marginTop: 4, color: COLORS.text, fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },
  closeButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 9 },
  closeButtonText: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  selectControl: {
    minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#f0f3f8",
  },
  disabledSelect: { opacity: 0.72 },
  selectLabel: { color: COLORS.muted, fontSize: 10, fontWeight: "600" },
  selectValue: { marginTop: 4, color: COLORS.text, fontSize: 13, fontWeight: "700" },
  chevron: { color: COLORS.blue, fontSize: 22, fontWeight: "500" },
  sectionHeader: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  transactionRow: {
    minHeight: 88, flexDirection: "row", alignItems: "center", gap: 11,
    paddingHorizontal: 12, paddingVertical: 11, borderRadius: 15, borderWidth: 1, borderColor: COLORS.white,
    backgroundColor: COLORS.surface, shadowColor: "#203753", shadowOffset: { width: 2, height: 3 }, shadowOpacity: 0.07, shadowRadius: 6, elevation: 1,
  },
  transactionMark: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  transactionMarkIn: { backgroundColor: COLORS.greenSoft },
  transactionMarkOut: { backgroundColor: "#e5edf9" },
  transactionMarkPending: { backgroundColor: COLORS.goldSoft },
  transactionMarkText: { color: COLORS.navy, fontSize: 14, fontWeight: "800" },
  transactionCopy: { flex: 1, minWidth: 0 },
  transactionTitle: { color: COLORS.text, fontSize: 13, fontWeight: "700" },
  transactionMeta: { marginTop: 3, color: COLORS.muted, fontSize: 10 },
  statusPill: { alignSelf: "flex-start", marginTop: 5, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  statusText: { fontSize: 9, fontWeight: "700" },
  transactionAmount: { maxWidth: 130, color: COLORS.text, fontSize: 12, fontWeight: "700", textAlign: "right" },
  amountIn: { color: COLORS.green },
  emptyState: { alignItems: "center", paddingHorizontal: 20, paddingVertical: 28, borderRadius: 15, backgroundColor: "#f3f6fb" },
  emptyTitle: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  emptyText: { marginTop: 5, color: COLORS.muted, fontSize: 12, lineHeight: 18, textAlign: "center" },
  bottomNav: {
    minHeight: 60, flexDirection: "row", justifyContent: "space-around", alignItems: "center",
    paddingHorizontal: 20, borderTopWidth: 1, borderColor: COLORS.line, backgroundColor: "#f7f9fc",
  },
  bottomNavItem: { minWidth: 100, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 13 },
  bottomNavLabel: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  bottomNavLabelActive: { color: COLORS.navy, fontWeight: "800" },
  recordCount: { color: COLORS.muted, fontSize: 11, fontWeight: "600" },
  modalScrim: { flex: 1, justifyContent: "center", paddingHorizontal: 18, backgroundColor: "rgba(15, 23, 42, 0.5)" },
  modalSafeArea: { maxHeight: "85%" },
  modalCard: {
    maxHeight: "100%", padding: 18, borderRadius: 20, backgroundColor: COLORS.surface,
    shadowColor: "#13263e", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.22, shadowRadius: 22, elevation: 8,
  },
  modalOptions: { marginVertical: 12 },
  modalOption: { minHeight: 52, justifyContent: "center", paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: COLORS.line },
  modalOptionSelected: { borderRadius: 10, backgroundColor: "#e5edf9" },
  pinSheetScrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15, 23, 42, 0.48)" },
  pinSheet: {
    width: "100%", maxWidth: 620, alignSelf: "center", gap: 12, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: COLORS.white, backgroundColor: COLORS.surface,
    shadowColor: "#142d4b", shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.16, shadowRadius: 18, elevation: 8,
  },
  pinSheetHandle: { width: 42, height: 4, alignSelf: "center", marginBottom: 5, borderRadius: 2, backgroundColor: "#b8c5d6" },
})
