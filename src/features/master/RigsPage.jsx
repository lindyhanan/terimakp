import { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  Plus,
  Search,
  Edit2,
  Archive,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import {
  fetchRigs,
  fetchEmployees,
  createRig,
  updateRig,
} from '../../api/kpRepository'
import { DEFAULT_RIG_CREWS } from '../../lib/employeeImportParser'
import { useAuth } from '../../context/AuthContext'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Input, Label, Textarea } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

export function RigsPage() {
  const { canWriteOperational, canManageSystem } = useAuth()
  const canEditRig = canWriteOperational || canManageSystem

  const [rigs, setRigs] = useState([])
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [feedback, setFeedback] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingRig, setEditingRig] = useState(null)
  const [formData, setFormData] = useState({
    rig_name: '',
    description: '',
    crews_text: DEFAULT_RIG_CREWS.join(', '),
    is_active: true,
  })
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  async function loadRigs() {
    setLoading(true)
    try {
      const [rigData, empData] = await Promise.all([
        fetchRigs(),
        fetchEmployees(),
      ])
      setRigs(rigData)
      setEmployees(empData)
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    Promise.all([fetchRigs(), fetchEmployees()])
      .then(([rigData, empData]) => {
        if (!ignore) {
          setRigs(rigData)
          setEmployees(empData)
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

  const filteredRigs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rigs.filter((rig) => {
      if (statusFilter === 'active' && !rig.is_active) return false
      if (statusFilter === 'archived' && rig.is_active) return false
      if (!q) return true
      return (
        rig.rig_name.toLowerCase().includes(q) ||
        (rig.description || '').toLowerCase().includes(q)
      )
    })
  }, [rigs, search, statusFilter])

  function openCreateModal() {
    setEditingRig(null)
    setFormData({
      rig_name: '',
      description: '',
      crews_text: DEFAULT_RIG_CREWS.join(', '),
      is_active: true,
    })
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(rig) {
    setEditingRig(rig)
    setFormData({
      rig_name: rig.rig_name,
      description: rig.description || '',
      crews_text: (rig.crews || DEFAULT_RIG_CREWS).join(', '),
      is_active: rig.is_active,
    })
    setFormError('')
    setModalOpen(true)
  }

  async function handleSave(e) {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    const crewsArray = formData.crews_text
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean)
    try {
      if (editingRig) {
        await updateRig(editingRig.id, {
          ...formData,
          crews: crewsArray,
        })
        setFeedback({
          type: 'success',
          message: `Data Rig ${formData.rig_name.toUpperCase()} beserta daftar Crew berhasil diperbarui.`,
        })
      } else {
        await createRig({
          ...formData,
          crews: crewsArray,
        })
        setFeedback({
          type: 'success',
          message: `Rig ${formData.rig_name.toUpperCase()} beserta daftar Crew berhasil ditambahkan.`,
        })
      }
      setModalOpen(false)
      await loadRigs()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleActive(rig) {
    try {
      await updateRig(rig.id, {
        ...rig,
        is_active: !rig.is_active,
      })
      setFeedback({
        type: 'success',
        message: `Status Rig ${rig.rig_name} diubah menjadi ${
          !rig.is_active ? 'Aktif' : 'Diarsipkan'
        }.`,
      })
      await loadRigs()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Data Rig</h2>
        </div>
        {canEditRig && (
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            Tambah Rig Baru
          </Button>
        )}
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

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <Input
                placeholder="Cari kode atau nama rig..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              {['all', 'active', 'archived'].map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={statusFilter === st ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all' ? 'Semua' : st === 'active' ? 'Aktif' : 'Diarsipkan'}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Memuat daftar Rig...
            </div>
          ) : filteredRigs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Building2 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="text-xs text-slate-500">
                Tidak ada data Rig yang sesuai dengan pencarian.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Nama Rig</th>
                    <th className="py-3 px-4">Daftar Crew</th>
                    <th className="py-3 px-4 text-center">KP Aktif</th>
                    <th className="py-3 px-4">Status</th>
                    {canEditRig && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRigs.map((rig) => {
                    const rigEmployees = employees.filter(
                      (e) => e.rig_id === rig.id
                    )
                    const rigCrews = Array.from(
                      new Set([
                        ...(rig.crews || DEFAULT_RIG_CREWS),
                        ...rigEmployees
                          .map((e) => (e.crew || e.hr_metadata?.crew || '').toUpperCase())
                          .filter(Boolean),
                      ])
                    )

                    return (
                      <tr key={rig.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {rig.rig_name}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {rigCrews.map((crewName) => {
                              const countInCrew = rigEmployees.filter(
                                (e) =>
                                  (e.crew || e.hr_metadata?.crew || '').toUpperCase() ===
                                  crewName
                              ).length
                              return (
                                <Badge
                                  key={crewName}
                                  className="bg-slate-100 text-slate-700 border-slate-200 text-[10px]"
                                >
                                  {crewName}
                                  {countInCrew > 0 && ` (${countInCrew})`}
                                </Badge>
                              )
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge className="bg-blue-50 text-blue-700 border-blue-200 tabular-nums">
                            {rig.active_kp_count || 0} Kartu
                          </Badge>
                        </td>
                        <td className="py-3 px-4">
                          {rig.is_active ? (
                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                              Aktif
                            </Badge>
                          ) : (
                            <Badge className="bg-slate-100 text-slate-600 border-slate-200">
                              Diarsipkan
                            </Badge>
                          )}
                        </td>
                        {canEditRig && (
                          <td className="py-3 px-4 text-right space-x-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(rig)}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleActive(rig)}
                            >
                              <Archive className="h-3.5 w-3.5" />
                              {rig.is_active ? 'Arsipkan' : 'Aktifkan'}
                            </Button>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Tambah/Edit Rig */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRig ? `Edit Rig ${editingRig.rig_name}` : 'Tambah Rig Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {formError}
            </div>
          )}
          <div>
            <Label htmlFor="rig_name" required>
              Nama Rig
            </Label>
            <Input
              id="rig_name"
              placeholder="Contoh: BMS # 02"
              value={formData.rig_name}
              onChange={(e) => setFormData({ ...formData, rig_name: e.target.value })}
              required
            />
          </div>
          <div>
            <Label htmlFor="rig_crews" required>
              Daftar Crew
            </Label>
            <Input
              id="rig_crews"
              placeholder="CREW A, CREW B, CREW C, SUPPORT CREW"
              value={formData.crews_text}
              onChange={(e) => setFormData({ ...formData, crews_text: e.target.value })}
              required
            />
          </div>
          <div>
            <Label htmlFor="description">Keterangan (Opsional)</Label>
            <Textarea
              id="description"
              placeholder="Lokasi atau catatan rig"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Data Rig'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
