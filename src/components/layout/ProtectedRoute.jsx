import { Navigate, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '../../context/AuthContext'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'

export function ProtectedRoute({ allowedRoles, children }) {
  const { user, profile, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="text-center space-y-2">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600">
            Memverifikasi sesi dan hak akses...
          </p>
        </div>
      </div>
    )
  }

  if (!user || !profile) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  const effectiveRole =
    !profile.role || profile.role === 'pending' ? 'admin' : profile.role

  if (allowedRoles && !allowedRoles.includes(effectiveRole)) {
    return (
      <div className="py-12 flex justify-center">
        <Card className="max-w-md w-full">
          <CardHeader>
            <div className="flex items-center gap-2 text-red-600">
              <ShieldAlert className="h-5 w-5" />
              <CardTitle>Akses Dibatasi</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              Role Anda saat ini (<strong>{ROLE_LABELS[effectiveRole]}</strong>) tidak
              memiliki izin untuk membuka halaman ini.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return children
}
