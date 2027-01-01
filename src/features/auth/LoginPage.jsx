import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  Lock,
  User,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Input, Label } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'

export function LoginPage() {
  const {
    user,
    profile,
    signInWithUsername,
    resetPasswordByUsername,
  } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [infoMessage, setInfoMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Modal Lupa Kata Sandi / Reset Password Berdasarkan Username
  const [forgotModalOpen, setForgotModalOpen] = useState(false)
  const [forgotUsername, setForgotUsername] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [forgotFeedback, setForgotFeedback] = useState(null)
  const [savingReset, setSavingReset] = useState(false)

  const navigate = useNavigate()
  const location = useLocation()

  const redirectPath = location.state?.from?.pathname || '/dashboard'

  if (user && profile) {
    return <Navigate to={redirectPath} replace />
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setInfoMessage('')
    setSubmitting(true)
    try {
      await signInWithUsername(username, password)
      navigate(redirectPath, { replace: true })
    } catch (err) {
      setError(err.message || 'Gagal masuk ke sistem.')
    } finally {
      setSubmitting(false)
    }
  }

  function openForgotPassword() {
    setForgotUsername(username || '')
    setNewPassword('')
    setConfirmNewPassword('')
    setForgotFeedback(null)
    setForgotModalOpen(true)
  }

  async function handleResetByUsername(e) {
    e.preventDefault()
    setForgotFeedback(null)

    if (newPassword !== confirmNewPassword) {
      setForgotFeedback({
        type: 'error',
        message: 'Konfirmasi kata sandi baru tidak cocok.',
      })
      return
    }

    setSavingReset(true)
    try {
      await resetPasswordByUsername(forgotUsername, newPassword)
      setUsername(forgotUsername.trim().toLowerCase())
      setPassword(newPassword)
      setForgotModalOpen(false)
      setError('')
      setInfoMessage(
        `Kata sandi untuk username "${forgotUsername.trim().toLowerCase()}" berhasil diperbarui. Silakan klik "Masuk ke Aplikasi".`
      )
    } catch (err) {
      setForgotFeedback({
        type: 'error',
        message: err.message || 'Gagal mengatur ulang kata sandi.',
      })
    } finally {
      setSavingReset(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 sm:p-6 lg:p-8">
      <div className="w-full max-w-5xl min-h-[540px] rounded-2xl bg-white shadow-xl border border-slate-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Panel Kiri: Kosongan Hanya Gambar Lokasi Rig */}
        <div className="hidden lg:block lg:col-span-6 relative bg-slate-900">
          <img
            src="/rig-location.png"
            onError={(e) => {
              e.currentTarget.onerror = null
              e.currentTarget.src =
                'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1200&q=85'
            }}
            alt="Lokasi Operasional Rig"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/40 via-transparent to-transparent" />
        </div>

        {/* Panel Kanan: Formulir Login */}
        <div className="lg:col-span-6 p-6 sm:p-10 flex flex-col justify-between bg-white">
          <div className="space-y-6">
            {/* Identitas Perusahaan */}
            <div className="flex items-center gap-3.5 pb-5 border-b border-slate-100">
              <img
                src="/LOGO BMS.avif"
                alt="Logo PT Besmindo Materi Sewatama"
                className="h-12 w-12 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-2xs shrink-0"
              />
              <div>
                <p className="text-xs font-extrabold tracking-wide text-blue-700 uppercase">
                  PT BESMINDO MATERI SEWATAMA
                </p>
                <h2 className="text-lg font-bold text-slate-900">
                  Sistem Serah Terima KP
                </h2>
                <p className="text-xs text-slate-500">
                  Masuk dengan username dan kata sandi
                </p>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            {infoMessage && (
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{infoMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="username" required>
                  Username
                </Label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                  <Input
                    id="username"
                    type="text"
                    autoComplete="username"
                    placeholder="Masukkan username Anda"
                    className="pl-10 h-10"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="password" className="mb-0" required>
                    Kata Sandi
                  </Label>
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi Anda"
                    className="pl-10 pr-10 h-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-1">
                <Button
                  type="submit"
                  className="w-full h-10 text-sm font-semibold shadow-xs"
                  disabled={submitting}
                >
                  {submitting ? 'Memverifikasi Kredensial...' : 'Masuk ke Aplikasi'}
                </Button>
              </div>
            </form>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <span>Belum memiliki akun operasional?</span>
              <Link
                to="/register"
                className="font-semibold text-blue-600 hover:text-blue-700 hover:underline"
              >
                Buat / Daftarkan Username
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Atur Ulang Kata Sandi */}
      <Modal
        open={forgotModalOpen}
        onClose={() => setForgotModalOpen(false)}
        title="Atur Ulang Kata Sandi"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleResetByUsername} className="space-y-4 text-xs">
          {forgotFeedback && (
            <div
              className={`flex items-start gap-2 rounded-lg border p-3 ${
                forgotFeedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {forgotFeedback.type === 'error' ? (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>{forgotFeedback.message}</span>
            </div>
          )}

          <div>
            <Label htmlFor="forgot_username" required>
              Username
            </Label>
            <Input
              id="forgot_username"
              type="text"
              placeholder="Masukkan username"
              value={forgotUsername}
              onChange={(e) => setForgotUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="reset_new_password" required>
              Kata Sandi Baru (Min. 6 Karakter)
            </Label>
            <Input
              id="reset_new_password"
              type="password"
              placeholder="Masukkan kata sandi baru"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="reset_confirm_password" required>
              Ulangi Kata Sandi Baru
            </Label>
            <Input
              id="reset_confirm_password"
              type="password"
              placeholder="Ketik ulang kata sandi baru"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setForgotModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingReset}>
              {savingReset ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
