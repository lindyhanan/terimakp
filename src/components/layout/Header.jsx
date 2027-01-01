import { Link } from 'react-router-dom'
import { Menu, Lock, UserCog } from 'lucide-react'
import { ROLE_LABELS } from '../../context/AuthContext'
import { NotificationBell } from './NotificationBell'
import { Badge } from '../ui/Modal'

export function Header({ onOpenMobileMenu, userRole, profile }) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Buka Menu"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      <div className="flex items-center gap-2.5">
        <NotificationBell />

        <Link
          to="/pengaturan/pengguna"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors"
          title="Buka Kontrol Akun Pengguna"
        >
          <UserCog className="h-3.5 w-3.5 text-blue-600" />
          <span className="hidden sm:inline font-semibold">
            {profile?.full_name || 'Akun Saya'}
          </span>
          <span className="text-slate-500">
            (@{profile?.username || 'admin'})
          </span>
        </Link>

        <Badge className="bg-blue-50 text-blue-700 border-blue-200 hidden md:inline-flex">
          <Lock className="h-3 w-3" />
          {ROLE_LABELS[userRole] || userRole}
        </Badge>
      </div>
    </header>
  )
}
