import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute } from './components/layout/ProtectedRoute'
import { LoginPage } from './features/auth/LoginPage'
import { RegisterPage } from './features/auth/RegisterPage'
import { Dashboard } from './features/dashboard/Dashboard'
import { KpCardsPage } from './features/kp/KpCardsPage'
import { EmployeesPage } from './features/master/EmployeesPage'
import { RigsPage } from './features/master/RigsPage'
import { HandoverPage } from './features/handover/HandoverPage'
import { CardDatesPage } from './features/expiry/CardDatesPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { AuditLogPage } from './features/audit/AuditLogPage'
import { UserManagementPage } from './features/settings/UserManagementPage'

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/kp" element={<KpCardsPage />} />
            <Route path="/master/karyawan" element={<EmployeesPage />} />
            <Route path="/master/rig" element={<RigsPage />} />

            {/* Modul Operasional (Serah Terima, Tanggal Kartu, Laporan) */}
            <Route path="/serah-terima" element={<HandoverPage />} />
            <Route path="/tanggal-kartu" element={<CardDatesPage />} />
            <Route path="/laporan" element={<ReportsPage />} />

            {/* Modul Riwayat Aktivitas / Audit Trail */}
            <Route
              path="/audit-log"
              element={
                <ProtectedRoute allowedRoles={['admin', 'supervisor', 'system_admin']}>
                  <AuditLogPage />
                </ProtectedRoute>
              }
            />

            {/* Modul Kontrol Akun Pengguna, Pengaturan Sistem & Backup */}
            <Route
              path="/pengaturan/pengguna"
              element={
                <ProtectedRoute allowedRoles={['admin', 'system_admin']}>
                  <UserManagementPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
