import { useEffect, useState } from 'react'
import {
  Shield,
  CheckCircle2,
  AlertCircle,
  Settings,
  Bell,
  Database,
  Download,
  Upload,
  UserPlus,
  KeyRound,
  Pencil,
  Trash2,
  UserCheck,
  RefreshCw,
} from 'lucide-react'
import {
  fetchProfiles,
  updateUserAccess,
  updateUserProfileDetails,
  deleteUserProfile,
  fetchAppSettings,
  saveAppSettings,
  exportFullDatabaseBackupJson,
  restoreFullDatabaseBackupJson,
} from '../../api/kpRepository'
import { useAuth, ROLE_LABELS, normalizeUsername } from '../../context/AuthContext'
import { formatDateTimeId } from '../../lib/formatters'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Input, Label, Select } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

export function UserManagementPage() {
  const {
    profile: currentUser,
    refreshProfile,
    createManagedUserAccount,
    resetPasswordByUsername,
    updateOwnPassword,
  } = useAuth()

  const [activeTab, setActiveTab] = useState('users')
  const [profiles, setProfiles] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [settings, setSettings] = useState({
    operational_timezone: 'Asia/Jakarta',
    expiry_notice_days: 30,
    expiry_warning_days: 14,
    expiry_urgent_days: 7,
    pickup_warning_days: 3,
    pickup_overdue_days: 5,
    expired_handover_policy: 'block',
    organization_name: 'PT BESMINDO MATERI SEWATAMA',
  })
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [feedback, setFeedback] = useState(null)

  // Modal Tambah Akun Pengguna Baru
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [newAccountForm, setNewAccountForm] = useState({
    fullName: '',
    username: '',
    password: '',
    role: 'admin',
  })
  const [savingAdd, setSavingAdd] = useState(false)

  // Modal Edit Profil / Username Akun
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState(null)
  const [editForm, setEditForm] = useState({
    fullName: '',
    username: '',
    role: 'admin',
    isActive: true,
  })
  const [savingEdit, setSavingEdit] = useState(false)

  // Modal Ganti / Reset Kata Sandi Akun
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)
  const [passwordTarget, setPasswordTarget] = useState(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)

  async function loadProfiles() {
    setLoading(true)
    try {
      const [profData, setMap] = await Promise.all([
        fetchProfiles(),
        fetchAppSettings(),
      ])
      setProfiles(profData || [])
      if (setMap) setSettings((prev) => ({ ...prev, ...setMap }))
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    Promise.all([fetchProfiles(), fetchAppSettings()])
      .then(([profData, setMap]) => {
        if (!ignore) {
          setProfiles(profData || [])
          if (setMap) setSettings((prev) => ({ ...prev, ...setMap }))
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!ignore) {
          setFeedback({ type: 'error', message: err.message })
          setLoading(false)
        }
      })
    return () => {
      ignore = true
    }
  }, [])

  async function handleSaveSettings(e) {
    e.preventDefault()
    setFeedback(null)
    setSavingSettings(true)
    try {
      const updated = await saveAppSettings(settings, currentUser)
      setSettings(updated)
      setFeedback({
        type: 'success',
        message:
          'Parameter konfigurasi sistem & batas notifikasi berhasil disimpan.',
      })
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSavingSettings(false)
    }
  }

  function handleRestoreFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (ev) => {
      try {
        restoreFullDatabaseBackupJson(
          String(ev.target?.result || ''),
          currentUser
        )
        setFeedback({
          type: 'success',
          message: `Data sistem berhasil dipulihkan dari file backup "${file.name}".`,
        })
        await loadProfiles()
      } catch (err) {
        setFeedback({ type: 'error', message: err.message })
      }
    }
    reader.readAsText(file)
  }

  async function handleAccessChange(targetUser, newRole, newActive) {
    setFeedback(null)
    try {
      await updateUserAccess(targetUser.id, newRole, newActive)
      if (targetUser.id === currentUser?.id) {
        await refreshProfile()
      }
      setFeedback({
        type: 'success',
        message: `Hak akses ${targetUser.full_name} (@${
          targetUser.username
        }) berhasil diperbarui menjadi ${ROLE_LABELS[newRole]} (${
          newActive ? 'Aktif' : 'Nonaktif'
        }).`,
      })
      await loadProfiles()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    }
  }

  async function handleAddAccountSubmit(e) {
    e.preventDefault()
    setFeedback(null)
    setSavingAdd(true)
    try {
      await createManagedUserAccount(newAccountForm)
      setAddModalOpen(false)
      setNewAccountForm({
        fullName: '',
        username: '',
        password: '',
        role: 'admin',
      })
      setFeedback({
        type: 'success',
        message: `Akun pengguna "${newAccountForm.fullName}" (@${normalizeUsername(
          newAccountForm.username
        )}) berhasil dibuat dan siap digunakan login.`,
      })
      await loadProfiles()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSavingAdd(false)
    }
  }

  function openEditProfileModal(targetProfile) {
    const cleanUser = normalizeUsername(
      targetProfile.username || targetProfile.email || targetProfile.full_name
    )
    setEditingProfile(targetProfile)
    setEditForm({
      fullName: targetProfile.full_name || '',
      username: cleanUser,
      role:
        !targetProfile.role || targetProfile.role === 'pending'
          ? 'admin'
          : targetProfile.role,
      isActive: targetProfile.is_active ?? true,
    })
    setEditModalOpen(true)
  }

  async function handleEditProfileSubmit(e) {
    e.preventDefault()
    if (!editingProfile) return
    setFeedback(null)
    setSavingEdit(true)
    try {
      await updateUserProfileDetails(editingProfile.id, editForm)
      if (editingProfile.id === currentUser?.id) {
        await refreshProfile()
      }
      setEditModalOpen(false)
      setFeedback({
        type: 'success',
        message: `Profil akun "${editForm.fullName}" (@${normalizeUsername(
          editForm.username
        )}) berhasil diperbarui.`,
      })
      await loadProfiles()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSavingEdit(false)
    }
  }

  function openPasswordModal(targetProfile) {
    const cleanUser = normalizeUsername(
      targetProfile.username || targetProfile.email || targetProfile.full_name
    )
    setPasswordTarget({
      ...targetProfile,
      username: cleanUser,
    })
    setNewPassword('')
    setConfirmPassword('')
    setPasswordModalOpen(true)
  }

  async function handlePasswordResetSubmit(e) {
    e.preventDefault()
    if (!passwordTarget) return
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'error',
        message: 'Konfirmasi kata sandi baru tidak cocok.',
      })
      return
    }
    setFeedback(null)
    setSavingPassword(true)
    try {
      if (passwordTarget.id === currentUser?.id) {
        await updateOwnPassword(newPassword)
      } else {
        await resetPasswordByUsername(passwordTarget.username, newPassword)
      }
      setPasswordModalOpen(false)
      setFeedback({
        type: 'success',
        message: `Kata sandi untuk akun "${passwordTarget.full_name}" (@${passwordTarget.username}) berhasil diperbarui.`,
      })
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSavingPassword(false)
    }
  }

  async function handleDeleteAccount(targetProfile) {
    if (targetProfile.id === currentUser?.id) {
      setFeedback({
        type: 'error',
        message: 'Anda tidak dapat menghapus akun yang sedang Anda gunakan login saat ini.',
      })
      return
    }
    const confirmed = window.confirm(
      `Apakah Anda yakin ingin menghapus akun pengguna "${targetProfile.full_name}" (@${targetProfile.username})?`
    )
    if (!confirmed) return

    setFeedback(null)
    try {
      await deleteUserProfile(targetProfile.id)
      setFeedback({
        type: 'success',
        message: `Akun pengguna "${targetProfile.full_name}" (@${targetProfile.username}) berhasil dihapus.`,
      })
      await loadProfiles()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    }
  }

  // Pastikan akun yang sedang login selalu tampil di daftar meskipun RLS tabel profiles belum terbuka penuh
  const mergedProfiles = (() => {
    const list = [...profiles]
    if (currentUser?.id && !list.some((p) => p.id === currentUser.id)) {
      list.unshift({
        id: currentUser.id,
        full_name: currentUser.full_name,
        username: currentUser.username,
        role: currentUser.role || 'admin',
        is_active: true,
        created_at: new Date().toISOString(),
      })
    }
    const q = searchQuery.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (p) =>
        String(p.full_name || '')
          .toLowerCase()
          .includes(q) ||
        String(p.username || '')
          .toLowerCase()
          .includes(q)
    )
  })()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Pengaturan & Akun Pengguna
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={activeTab === 'users' ? 'default' : 'outline'}
            onClick={() => setActiveTab('users')}
          >
            <Shield className="h-4 w-4" />
            Akun Pengguna
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'notifications' ? 'default' : 'outline'}
            onClick={() => setActiveTab('notifications')}
          >
            <Bell className="h-4 w-4" />
            Notifikasi & Sistem
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'backup' ? 'default' : 'outline'}
            onClick={() => setActiveTab('backup')}
          >
            <Database className="h-4 w-4" />
            Backup Data
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border p-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline ml-4 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="space-y-6">
          {/* Kartu Kontrol Akun Saya */}
          {currentUser && (
            <Card className="border-blue-200 bg-blue-50/40">
              <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                    {(currentUser.full_name || 'U').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      {currentUser.full_name}
                    </h3>
                    <Badge className="bg-blue-100 text-blue-800 border-blue-200">
                      @{currentUser.username}
                    </Badge>
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                      {ROLE_LABELS[currentUser.role] || 'Admin KP'}
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="bg-white"
                    onClick={() => openEditProfileModal(currentUser)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Profil
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="bg-white"
                    onClick={() => openPasswordModal(currentUser)}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Ganti Sandi
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Tabel Daftar Seluruh Akun Terdaftar */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-blue-600" />
                Daftar Akun ({mergedProfiles.length})
              </CardTitle>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Cari nama atau @username..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 w-52 text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={loadProfiles}
                  disabled={loading}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                  />
                  Segarkan
                </Button>
                <Button size="sm" onClick={() => setAddModalOpen(true)}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Tambah Akun Pengguna
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Memuat daftar akun pengguna...
                </div>
              ) : mergedProfiles.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada akun pengguna yang cocok dengan pencarian.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                        <th className="py-3 px-4">Nama Lengkap</th>
                        <th className="py-3 px-4">Username Login</th>
                        <th className="py-3 px-4">Role Akses</th>
                        <th className="py-3 px-4">Status Akun</th>
                        <th className="py-3 px-4">Terdaftar Pada</th>
                        <th className="py-3 px-4 text-right">Kontrol Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mergedProfiles.map((p) => {
                        const isSelf = p.id === currentUser?.id
                        const displayUsername = normalizeUsername(
                          p.username || p.email || p.full_name
                        )
                        const currentRole =
                          !p.role || p.role === 'pending' ? 'admin' : p.role

                        return (
                          <tr key={p.id} className="hover:bg-slate-50/80">
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-900">
                                {p.full_name}
                                {isSelf && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                                    Akun Anda
                                  </span>
                                )}
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <span className="font-mono font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                                {displayUsername}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <Select
                                className="h-8 w-44 text-xs py-1"
                                value={currentRole}
                                onChange={(e) =>
                                  handleAccessChange(p, e.target.value, true)
                                }
                              >
                                <option value="admin">Admin KP</option>
                                <option value="supervisor">
                                  Supervisor / Mentor
                                </option>
                                <option value="system_admin">
                                  System Administrator
                                </option>
                              </Select>
                            </td>
                            <td className="py-3 px-4">
                              {p.is_active && p.role !== 'pending' ? (
                                <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                                  Aktif
                                </Badge>
                              ) : (
                                <Badge className="bg-amber-50 text-amber-700 border-amber-200">
                                  Belum Aktif
                                </Badge>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-600">
                              {formatDateTimeId(p.created_at)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openEditProfileModal(p)}
                                  title="Edit Nama, Username & Role"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openPasswordModal(p)}
                                  title="Ganti / Reset Kata Sandi"
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  Sandi
                                </Button>
                                {!p.is_active || p.role === 'pending' ? (
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      handleAccessChange(p, 'admin', true)
                                    }
                                  >
                                    Aktifkan
                                  </Button>
                                ) : (
                                  !isSelf && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        handleAccessChange(
                                          p,
                                          currentRole,
                                          !p.is_active
                                        )
                                      }
                                    >
                                      Nonaktifkan
                                    </Button>
                                  )
                                )}
                                {!isSelf && (
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => handleDeleteAccount(p)}
                                    title="Hapus Akun Pengguna"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'notifications' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-blue-600" />
              Parameter Peringatan & Konfigurasi Sistem
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="set_notice" required>
                    Pengingat Awal (Hari)
                  </Label>
                  <Input
                    id="set_notice"
                    type="number"
                    min={15}
                    max={90}
                    value={settings.expiry_notice_days}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        expiry_notice_days: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="set_warning" required>
                    Perlu Perhatian (Hari)
                  </Label>
                  <Input
                    id="set_warning"
                    type="number"
                    min={5}
                    max={60}
                    value={settings.expiry_warning_days}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        expiry_warning_days: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="set_urgent" required>
                    Mendesak (Hari)
                  </Label>
                  <Input
                    id="set_urgent"
                    type="number"
                    min={1}
                    max={30}
                    value={settings.expiry_urgent_days}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        expiry_urgent_days: e.target.value,
                      })
                    }
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="set_pickup_warn" required>
                    Batas Menunggu Perlu Perhatian (Hari)
                  </Label>
                  <Input
                    id="set_pickup_warn"
                    type="number"
                    min={1}
                    max={14}
                    value={settings.pickup_warning_days}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        pickup_warning_days: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="set_pickup_overdue" required>
                    Batas Terlambat Dijemput (Hari)
                  </Label>
                  <Input
                    id="set_pickup_overdue"
                    type="number"
                    min={2}
                    max={30}
                    value={settings.pickup_overdue_days}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        pickup_overdue_days: e.target.value,
                      })
                    }
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="set_tz">Zona Waktu Operasional</Label>
                  <Select
                    id="set_tz"
                    value={settings.operational_timezone}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        operational_timezone: e.target.value,
                      })
                    }
                  >
                    <option value="Asia/Jakarta">
                      WIB — Asia/Jakarta (UTC+07:00)
                    </option>
                    <option value="Asia/Makassar">
                      WITA — Asia/Makassar (UTC+08:00)
                    </option>
                    <option value="Asia/Jayapura">
                      WIT — Asia/Jayapura (UTC+09:00)
                    </option>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="set_policy">
                    Kebijakan Serah Terima Kartu Expired
                  </Label>
                  <Select
                    id="set_policy"
                    value={settings.expired_handover_policy}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        expired_handover_policy: e.target.value,
                      })
                    }
                  >
                    <option value="block">Tolak Kartu Expired</option>
                    <option value="supervisor_approval">
                      Dengan Persetujuan Supervisor
                    </option>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="set_org">Nama Unit / Kop Dokumen PDF</Label>
                <Input
                  id="set_org"
                  value={settings.organization_name || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      organization_name: e.target.value,
                    })
                  }
                />
              </div>

              <Button type="submit" disabled={savingSettings}>
                {savingSettings
                  ? 'Menyimpan Konfigurasi...'
                  : 'Simpan Konfigurasi Sistem'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {activeTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Download className="h-4 w-4 text-blue-600" />
                Cadangkan Data Sistem (Backup)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs text-slate-600">
              <Button onClick={exportFullDatabaseBackupJson}>
                <Download className="h-4 w-4" />
                Unduh File Backup Lengkap (.json)
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-emerald-600" />
                Pulihkan Data dari Backup
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs text-slate-600">
              <div>
                <Label htmlFor="restore_file">Pilih File Backup (.json)</Label>
                <Input
                  id="restore_file"
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreFile}
                  className="cursor-pointer"
                />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Modal Tambah Akun Pengguna Baru */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Tambah Akun Pengguna Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddAccountSubmit} className="space-y-4 text-xs">
          <div>
            <Label htmlFor="add_full_name" required>
              Nama Lengkap Petugas
            </Label>
            <Input
              id="add_full_name"
              placeholder="Contoh: Nandia Firna Dewi"
              value={newAccountForm.fullName}
              onChange={(e) =>
                setNewAccountForm({
                  ...newAccountForm,
                  fullName: e.target.value,
                })
              }
              required
            />
          </div>

          <div>
            <Label htmlFor="add_username" required>
              Username Login
            </Label>
            <Input
              id="add_username"
              placeholder="Contoh: dewihrd"
              value={newAccountForm.username}
              onChange={(e) =>
                setNewAccountForm({
                  ...newAccountForm,
                  username: e.target.value,
                })
              }
              required
            />
          </div>

          <div>
            <Label htmlFor="add_password" required>
              Kata Sandi (Minimal 6 Karakter)
            </Label>
            <Input
              id="add_password"
              type="password"
              placeholder="Minimal 6 karakter"
              value={newAccountForm.password}
              onChange={(e) =>
                setNewAccountForm({
                  ...newAccountForm,
                  password: e.target.value,
                })
              }
              required
            />
          </div>

          <div>
            <Label htmlFor="add_role" required>
              Role Hak Akses
            </Label>
            <Select
              id="add_role"
              value={newAccountForm.role}
              onChange={(e) =>
                setNewAccountForm({ ...newAccountForm, role: e.target.value })
              }
            >
              <option value="admin">Admin KP</option>
              <option value="supervisor">Supervisor / Mentor</option>
              <option value="system_admin">System Administrator</option>
            </Select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingAdd}>
              {savingAdd ? 'Menyimpan...' : 'Buat Akun Pengguna'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Edit Profil / Username Akun */}
      <Modal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Edit Profil & Username Akun"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleEditProfileSubmit} className="space-y-4 text-xs">
          <div>
            <Label htmlFor="edit_full_name" required>
              Nama Lengkap
            </Label>
            <Input
              id="edit_full_name"
              value={editForm.fullName}
              onChange={(e) =>
                setEditForm({ ...editForm, fullName: e.target.value })
              }
              required
            />
          </div>

          <div>
            <Label htmlFor="edit_username" required>
              Username Login
            </Label>
            <Input
              id="edit_username"
              value={editForm.username}
              onChange={(e) =>
                setEditForm({ ...editForm, username: e.target.value })
              }
              required
            />
          </div>

          <div>
            <Label htmlFor="edit_role" required>
              Role Hak Akses
            </Label>
            <Select
              id="edit_role"
              value={editForm.role}
              onChange={(e) =>
                setEditForm({ ...editForm, role: e.target.value })
              }
            >
              <option value="admin">Admin KP</option>
              <option value="supervisor">Supervisor / Mentor</option>
              <option value="system_admin">System Administrator</option>
            </Select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Ganti / Reset Kata Sandi Akun */}
      <Modal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        title={`Ganti Kata Sandi (@${passwordTarget?.username || ''})`}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={handlePasswordResetSubmit}
          className="space-y-4 text-xs"
        >
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-slate-700">
            Mengubah kata sandi untuk akun{' '}
            <strong>{passwordTarget?.full_name}</strong> (Username:{' '}
            <code>{passwordTarget?.username}</code>).
          </div>

          <div>
            <Label htmlFor="modal_new_password" required>
              Kata Sandi Baru (Minimal 6 Karakter)
            </Label>
            <Input
              id="modal_new_password"
              type="password"
              placeholder="Masukkan kata sandi baru"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="modal_confirm_password" required>
              Ulangi Kata Sandi Baru
            </Label>
            <Input
              id="modal_confirm_password"
              type="password"
              placeholder="Ketik ulang kata sandi baru"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPasswordModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingPassword}>
              {savingPassword ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
