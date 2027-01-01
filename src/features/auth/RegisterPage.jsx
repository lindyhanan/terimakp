import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Input, Label } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'

export function RegisterPage() {
  const { registerAccount } = useAuth()
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.')
      return
    }

    setSubmitting(true)
    try {
      await registerAccount({ fullName, username, password })
      setSuccess(true)
    } catch (err) {
      setError(err.message || 'Gagal mendaftarkan akun.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <img
          src="/LOGO BMS.avif"
          alt="Logo PT Besmindo Materi Sewatama"
          className="mx-auto h-14 w-14 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-xs"
        />
        <p className="mt-3 text-xs font-extrabold tracking-wider text-blue-700 uppercase">
          PT BESMINDO MATERI SEWATAMA
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Pendaftaran Akun Pengguna
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-600">
          Sistem Informasi Serah Terima Kartu Pengemudi
        </p>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <Card>
          <CardHeader>
            <CardTitle>Buat Akun Baru</CardTitle>
          </CardHeader>
          <CardContent>
            {success ? (
              <div className="space-y-4 text-center py-2">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Akun Berhasil Didaftarkan
                  </h3>
                  <p className="text-xs text-slate-600">
                    Username <strong>{username}</strong> siap digunakan untuk masuk ke sistem.
                  </p>
                </div>
                <Button className="w-full" onClick={() => navigate('/dashboard')}>
                  Masuk ke Dashboard Sekarang
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <Label htmlFor="fullName" required>
                    Nama Lengkap Petugas
                  </Label>
                  <Input
                    id="fullName"
                    placeholder="Contoh: Hendra Wijaya"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="username" required>
                    Username
                  </Label>
                  <Input
                    id="username"
                    type="text"
                    autoComplete="username"
                    placeholder="Contoh: admin atau lindy"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="password" required>
                    Kata Sandi (Minimal 6 Karakter)
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Minimal 6 karakter"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <Label htmlFor="confirmPassword" required>
                    Ulangi Kata Sandi
                  </Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    placeholder="Ketik ulang kata sandi"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>

                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Memproses...' : 'Daftarkan Akun'}
                </Button>

                <div className="pt-3 border-t border-slate-100 text-center">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-600"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali ke Halaman Login
                  </Link>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
