import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  CreditCard,
  Users,
  Building2,
  FileCheck2,
  CalendarClock,
  FileSpreadsheet,
  History,
  Settings,
  LogOut,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { ROLE_LABELS } from '../../context/AuthContext'
import { Button } from '../ui/Button'
import { cn } from '../../lib/utils'

const NAV_SECTIONS = [
  {
    group: 'Menu Utama',
    items: [
      {
        label: 'Dashboard',
        to: '/dashboard',
        icon: LayoutDashboard,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 1,
      },
    ],
  },
  {
    group: 'Data Dokumen & Master',
    items: [
      {
        label: 'Daftar Dokumen',
        to: '/kp',
        icon: CreditCard,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 1,
      },
      {
        label: 'Data Karyawan',
        to: '/master/karyawan',
        icon: Users,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 1,
      },
      {
        label: 'Data Rig',
        to: '/master/rig',
        icon: Building2,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 1,
      },
    ],
  },
  {
    group: 'Operasional & Monitoring',
    items: [
      {
        label: 'Buku Serah Terima',
        to: '/serah-terima',
        icon: FileCheck2,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 2,
      },
      {
        label: 'Tanggal Kartu',
        to: '/tanggal-kartu',
        icon: CalendarClock,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 2,
      },
      {
        label: 'Laporan',
        to: '/laporan',
        icon: FileSpreadsheet,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 2,
      },
      {
        label: 'Riwayat Aktivitas',
        to: '/audit-log',
        icon: History,
        roles: ['admin', 'supervisor', 'system_admin'],
        phase: 3,
      },
    ],
  },
  {
    group: 'Administrasi Sistem',
    items: [
      {
        label: 'Kontrol Akun Pengguna',
        to: '/pengaturan/pengguna',
        icon: Settings,
        roles: ['admin', 'system_admin'],
        phase: 1,
      },
    ],
  },
]

export function Sidebar({
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
  profile,
  userRole,
  onSignOut,
}) {
  function renderNavItems(isMobile = false) {
    return NAV_SECTIONS.map((section) => {
      const visibleItems = section.items.filter((item) =>
        item.roles.includes(userRole)
      )
      if (visibleItems.length === 0) return null

      return (
        <div key={section.group} className="mb-4">
          {(!collapsed || isMobile) && (
            <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {section.group}
            </p>
          )}
          <div className="space-y-1">
            {visibleItems.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => isMobile && setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                      collapsed && !isMobile && 'justify-center px-2'
                    )
                  }
                  title={collapsed && !isMobile ? item.label : undefined}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  {(!collapsed || isMobile) && (
                    <span className="flex-1 truncate">{item.label}</span>
                  )}
                </NavLink>
              )
            })}
          </div>
        </div>
      )
    })
  }

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col bg-slate-900 text-white border-r border-slate-800 transition-all duration-200 shrink-0',
          collapsed ? 'w-18' : 'w-64'
        )}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
          {!collapsed ? (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <img
                src="/LOGO BMS.avif"
                alt="Logo PT Besmindo Materi Sewatama"
                className="h-9 w-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
              />
              <div className="truncate">
                <p className="text-xs font-bold leading-tight text-white truncate">
                  PT BESMINDO MATERI SEWATAMA
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  Serah Terima KP
                </p>
              </div>
            </div>
          ) : (
            <img
              src="/LOGO BMS.avif"
              alt="Logo PT Besmindo Materi Sewatama"
              className="mx-auto h-9 w-9 rounded-lg object-contain bg-white p-0.5"
            />
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            title={collapsed ? 'Perluas Sidebar' : 'Kecilkan Sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {renderNavItems(false)}
        </nav>

        <div className="border-t border-slate-800 p-3">
          {!collapsed ? (
            <div className="rounded-lg bg-slate-800/70 p-3">
              <p className="text-xs font-medium text-white truncate">
                {profile?.full_name}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                @{profile?.username || 'admin'} • {ROLE_LABELS[userRole] || userRole}
              </p>
              <div className="mt-2.5 flex flex-col gap-1.5">
                <NavLink
                  to="/pengaturan/pengguna"
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600/90 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Kontrol Akun Pengguna
                </NavLink>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar Aplikasi
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-600 hover:text-white cursor-pointer"
              title="Keluar Aplikasi"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-68 max-w-[82vw] bg-slate-900 text-white flex flex-col h-full">
            <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <img
                  src="/LOGO BMS.avif"
                  alt="Logo PT Besmindo Materi Sewatama"
                  className="h-9 w-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                />
                <div className="truncate">
                  <p className="text-xs font-bold text-white truncate">
                    PT BESMINDO MATERI SEWATAMA
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    Serah Terima KP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4">
              {renderNavItems(true)}
            </nav>
            <div className="border-t border-slate-800 p-4">
              <Button
                variant="destructive"
                size="sm"
                className="w-full"
                onClick={onSignOut}
              >
                <LogOut className="h-4 w-4" />
                Keluar Aplikasi
              </Button>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
