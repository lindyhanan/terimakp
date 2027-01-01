import { useState } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'
import { ShieldAlert, Copy, CheckCircle2, RefreshCw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { Button } from '../ui/Button'

const UNLOCK_RLS_SQL = `DO $$
BEGIN
  PERFORM set_config('app.bypass_profile_guard', 'on', true);
  UPDATE public.profiles
  SET role = 'admin',
      is_active = true
  WHERE is_active = false OR role = 'pending';
END $$;`

export function AppShell() {
  const {
    profile,
    isSupabaseConfigured,
    canWriteOperational,
    refreshProfile,
    signOut,
  } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [copiedSql, setCopiedSql] = useState(false)
  const [checkingDb, setCheckingDb] = useState(false)
  const navigate = useNavigate()

  const userRole =
    !profile?.role || profile?.role === 'pending' ? 'admin' : profile.role

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  async function handleCopyUnlockSql() {
    try {
      await navigator.clipboard.writeText(UNLOCK_RLS_SQL)
      setCopiedSql(true)
      setTimeout(() => setCopiedSql(false), 3000)
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleRecheckDbAccess() {
    setCheckingDb(true)
    try {
      const updated = await refreshProfile()
      if (!updated?.dbRlsLocked) {
        window.location.reload()
      }
    } finally {
      setCheckingDb(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        profile={profile}
        userRole={userRole}
        onSignOut={handleSignOut}
      />

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          onOpenMobileMenu={() => setMobileOpen(true)}
          canWriteOperational={canWriteOperational}
          userRole={userRole}
          profile={profile}
        />

        {/* Peringatan & Solusi 1-Klik jika Akun Baru di Tabel Profiles Supabase Masih Pending sehingga Data Karyawan Tersembunyi oleh RLS */}
        {isSupabaseConfigured && profile?.dbRlsLocked && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 lg:px-6 py-3 text-xs text-amber-950">
            <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-bold text-amber-900 flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                  Data Karyawan & Rig Anda Aman di Database, Namun Akun @{profile.username} Belum Diaktifkan di Tabel Supabase
                </p>
                <p className="text-amber-800 leading-relaxed">
                  Seluruh Data Karyawan Anda tetap tersimpan di database Supabase. Agar data tersebut muncul kembali untuk akun baru{' '}
                  <strong>@{profile.username}</strong>, buka{' '}
                  <strong>Supabase Dashboard → Table Editor → tabel <code>profiles</code></strong>, ubah baris{' '}
                  <strong>{profile.full_name}</strong> menjadi <code>role = admin</code> dan{' '}
                  <code>is_active = TRUE</code> (atau klik <strong>Salin SQL Pembuka Akses</strong> lalu jalankan di <strong>Supabase SQL Editor</strong>).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                  onClick={handleCopyUnlockSql}
                >
                  {copiedSql ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      SQL Berhasil Disalin!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin SQL Pembuka Akses
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  onClick={handleRecheckDbAccess}
                  disabled={checkingDb}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${checkingDb ? 'animate-spin' : ''}`}
                  />
                  {checkingDb ? 'Memeriksa...' : 'Muat Ulang Data Database'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
