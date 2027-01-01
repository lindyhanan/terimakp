import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  UserCheck,
  ArrowLeft,
  Shield,
  Eye,
  Settings,
  Clock,
  CheckCircle2,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Modal'

const SIMULATION_ROLES = [
  {
    key: 'admin',
    title: 'Admin KP (Petugas Operasional)',
    badge: 'Operasional Penuh',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: CheckCircle2,
    description:
      'Mengelola master data Rig & Karyawan, registrasi KP baru, mencatat transaksi Serah Terima KP dengan tanda tangan digital, dan memproses perpanjangan masa berlaku.',
  },
  {
    key: 'supervisor',
    title: 'Supervisor / Mentor (Read-Only)',
    badge: 'Monitoring & Audit',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: Eye,
    description:
      'Memantau dashboard, melihat bukti tanda tangan serah terima, mengekspor laporan Excel/PDF, dan memeriksa Riwayat Aktivitas (Audit Log) tanpa mengubah data.',
  },
  {
    key: 'system_admin',
    title: 'System Administrator',
    badge: 'Akses Penuh & Pengaturan',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: Settings,
    description:
      'Memiliki seluruh hak operasional Admin KP ditambah manajemen aktivasi akun pengguna, pengaturan parameter sistem, dan unduh cadangan data (JSON Backup).',
  },
  {
    key: 'pending',
    title: 'Akun Baru (Menunggu Persetujuan)',
    badge: 'Belum Diaktifkan',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: Clock,
    description:
      'Simulasi tampilan pengguna baru yang sudah mendaftar namun belum diverifikasi atau diberikan role oleh System Administrator.',
  },
]

export function SimulationAccessPage() {
  const { user, profile, signInSandboxRole } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const redirectPath = location.state?.from?.pathname || '/dashboard'

  if (user && profile) {
    return <Navigate to={redirectPath} replace />
  }

  function handleSelectRole(roleKey) {
    signInSandboxRole(roleKey)
    navigate(redirectPath, { replace: true })
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-3xl">
        {/* Header Branding */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/LOGO BMS.avif"
              alt="Logo PT Besmindo Materi Sewatama"
              className="h-12 w-12 rounded-xl object-contain bg-white p-1 shadow-xs border border-slate-200"
            />
            <div>
              <p className="text-xs font-bold tracking-wider uppercase text-blue-700">
                PT BESMINDO MATERI SEWATAMA
              </p>
              <h1 className="text-xl font-bold text-slate-900">
                Halaman Simulasi Hak Akses (UAT)
              </h1>
              <p className="text-xs text-slate-500">
                Sistem Informasi Serah Terima Kartu Pengemudi
              </p>
            </div>
          </div>

          <Link to="/login">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Kembali ke Halaman Login
            </Button>
          </Link>
        </div>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="border-b border-slate-100 bg-slate-50/60">
            <div className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-blue-600" />
              <CardTitle>Pilih Role untuk Pengujian Sistem (UAT)</CardTitle>
            </div>
            <CardDescription>
              Halaman ini disediakan khusus untuk menguji perbedaan hak akses (*Role-Based Access Control*) tanpa mengganggu sesi login akun utama.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SIMULATION_ROLES.map((item) => {
                const Icon = item.icon
                return (
                  <div
                    key={item.key}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-300 hover:shadow-xs transition-all"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="h-9 w-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                          <Icon className="h-4.5 w-4.5 text-blue-600" />
                        </div>
                        <Badge className={item.badgeClass}>{item.badge}</Badge>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <Button
                        size="sm"
                        variant={item.key === 'admin' ? 'default' : 'outline'}
                        className="w-full"
                        onClick={() => handleSelectRole(item.key)}
                      >
                        Masuk Simulasi sebagai {item.title.split(' (')[0]}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
          <Shield className="h-3.5 w-3.5 text-slate-400" />
          PT Besmindo Materi Sewatama — Lingkungan Pengujian Hak Akses Internal
        </p>
      </div>
    </div>
  )
}
