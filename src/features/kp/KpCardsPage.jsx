import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CreditCard,
  Plus,
  Search,
  Edit2,
  Eye,
  Archive,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import {
  fetchKpCards,
  fetchEmployees,
  fetchRigs,
  createKpCard,
  updateKpCard,
  archiveKpCard,
} from '../../api/kpRepository'
import { useAuth } from '../../context/AuthContext'
import {
  formatDateId,
  formatDateTimeId,
  getExpiryStatusMeta,
  getPickupStatusMeta,
  getTodayWibString,
} from '../../lib/formatters'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Input, Label, Select, Textarea } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

const DOCUMENT_FORM_CONFIG = {
  KP: {
    showNumber: true,
    numberRequired: true,
    numberLabel: 'Nomor Kartu',
    numberPlaceholder: 'Masukkan nomor KP',
    expiredLabel: 'Tanggal Expired KP',
    receivedLabel: 'Tanggal Kartu Diterima',
  },
  Badge: {
    showNumber: true,
    numberRequired: true,
    numberLabel: 'Nomor Badge',
    numberPlaceholder: 'Masukkan nomor badge',
    expiredLabel: 'Tanggal Expired Badge',
    receivedLabel: 'Tanggal Badge Diterima',
  },
  SWP: {
    showNumber: false,
    numberRequired: false,
    numberLabel: '',
    numberPlaceholder: '',
    expiredLabel: 'Tanggal Expired SWP',
    receivedLabel: 'Tanggal SWP Diterima',
  },
  LOP: {
    showNumber: true,
    numberRequired: false,
    numberLabel: 'Nomor LOP (Opsional)',
    numberPlaceholder: 'Kosongkan jika tidak ada',
    expiredLabel: 'Tanggal Expired LOP',
    receivedLabel: 'Tanggal LOP Diterima',
  },
}

export function KpCardsPage() {
  const { profile, canWriteOperational } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const [cards, setCards] = useState([])
  const [employees, setEmployees] = useState([])
  const [rigs, setRigs] = useState([])
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState(null)

  // Filter, Search, Sort & Pagination State
  const [search, setSearch] = useState('')
  const [rigFilter, setRigFilter] = useState('all')
  const [pickupFilter, setPickupFilter] = useState(
    searchParams.get('pickup') || 'waiting_pickup'
  )
  const [expiryFilter, setExpiryFilter] = useState(
    searchParams.get('expiry') || 'all'
  )
  const [docTypeFilter, setDocTypeFilter] = useState('all')
  const [lifecycleFilter, setLifecycleFilter] = useState('current')
  const [sortBy, setSortBy] = useState('expired_asc')
  const [page, setPage] = useState(1)
  const pageSize = 8

  // Modal Tambah/Edit
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingCard, setEditingCard] = useState(null)
  const [employeeModalSearch, setEmployeeModalSearch] = useState('')
  const [formData, setFormData] = useState({
    document_type: 'KP',
    employee_id: '',
    rig_id: '',
    permit_number: '',
    issued_at: '',
    expired_at: '',
    received_at: getTodayWibString(),
    notes: '',
  })
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  // Modal Detail & Arsip
  const [detailCard, setDetailCard] = useState(null)
  const [archiveTarget, setArchiveTarget] = useState(null)
  const [archiveReason, setArchiveReason] = useState('')
  const [archiveError, setArchiveError] = useState('')

  async function loadAll() {
    setLoading(true)
    try {
      const [cardsData, empData, rigData] = await Promise.all([
        fetchKpCards(),
        fetchEmployees(),
        fetchRigs(),
      ])
      setCards(cardsData)
      setEmployees(empData)
      setRigs(rigData)
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    Promise.all([fetchKpCards(), fetchEmployees(), fetchRigs()])
      .then(([cardsData, empData, rigData]) => {
        if (!ignore) {
          setCards(cardsData)
          setEmployees(empData)
          setRigs(rigData)
          setLoading(false)
          if (searchParams.get('action') === 'tambah' && canWriteOperational) {
            setEditingCard(null)
            setFormData({
              employee_id: '',
              rig_id: rigData.find((r) => r.is_active)?.id || '',
              permit_number: '',
              issued_at: '',
              expired_at: '',
              received_at: getTodayWibString(),
              notes: '',
            })
            setFormError('')
            setFormModalOpen(true)
            const nextParams = new URLSearchParams(searchParams)
            nextParams.delete('action')
            setSearchParams(nextParams, { replace: true })
          }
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
  }, [canWriteOperational, searchParams, setSearchParams])

  const enrichedCards = useMemo(() => {
    return cards.map((card) => ({
      ...card,
      expiryMeta: getExpiryStatusMeta(card.expired_at),
      pickupMeta: getPickupStatusMeta(card),
    }))
  }, [cards])

  const tabCounts = useMemo(() => {
    const activeCards = enrichedCards.filter(
      (c) => c.lifecycle_status === 'current'
    )
    const waiting = activeCards.filter(
      (c) =>
        c.pickupMeta.code !== 'picked_up' &&
        c.pickupMeta.code !== 'not_received_yet'
    ).length
    const pickedUp = activeCards.filter(
      (c) => c.pickupMeta.code === 'picked_up'
    ).length
    return {
      waiting,
      pickedUp,
      all: activeCards.length,
    }
  }, [enrichedCards])

  const filteredAndSortedCards = useMemo(() => {
    const q = search.trim().toLowerCase()

    const filtered = enrichedCards.filter((c) => {
      if (lifecycleFilter !== 'all' && c.lifecycle_status !== lifecycleFilter) {
        return false
      }
      if (rigFilter !== 'all' && c.rig_id !== rigFilter) {
        return false
      }
      if (pickupFilter !== 'all') {
        if (pickupFilter === 'waiting_pickup') {
          if (c.pickupMeta.code === 'picked_up' || c.pickupMeta.code === 'not_received_yet') {
            return false
          }
        } else if (c.pickupMeta.code !== pickupFilter) {
          return false
        }
      }
      if (expiryFilter !== 'all') {
        if (expiryFilter === 'expiring_soon') {
          if (!['urgent', 'warning', 'notice'].includes(c.expiryMeta.code)) {
            return false
          }
        } else if (c.expiryMeta.code !== expiryFilter) {
          return false
        }
      }
      if (docTypeFilter !== 'all') {
        const docs = c.book_entry?.documents?.length
          ? c.book_entry.documents
          : [detectDocumentType(c)]
        if (!docs.includes(docTypeFilter)) return false
      }
      if (!q) return true

      return (
        (c.employee?.full_name || '').toLowerCase().includes(q) ||
        (c.employee?.nik || c.employee?.employee_number || '')
          .toLowerCase()
          .includes(q) ||
        (c.employee?.badge_number || '').toLowerCase().includes(q) ||
        (c.permit_number || '').toLowerCase().includes(q)
      )
    })

    return filtered.sort((a, b) => {
      if (sortBy === 'expired_asc') {
        return (a.expired_at || '').localeCompare(b.expired_at || '')
      }
      if (sortBy === 'expired_desc') {
        return (b.expired_at || '').localeCompare(a.expired_at || '')
      }
      if (sortBy === 'name_asc') {
        return (a.employee?.full_name || '').localeCompare(
          b.employee?.full_name || ''
        )
      }
      return new Date(b.created_at) - new Date(a.created_at)
    })
  }, [
    enrichedCards,
    search,
    rigFilter,
    pickupFilter,
    expiryFilter,
    docTypeFilter,
    lifecycleFilter,
    sortBy,
  ])

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedCards.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const paginatedCards = filteredAndSortedCards.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  function detectDocumentType(card) {
    if (card?.document_type && ['KP', 'Badge', 'SWP', 'LOP'].includes(card.document_type)) {
      return card.document_type
    }
    if (card?.book_entry?.documents?.length) {
      return card.book_entry.documents[0]
    }
    const match = String(card?.notes || '').match(/^\[(KP|Badge|SWP|LOP)\]/i)
    if (match) return match[1]
    return 'KP'
  }

  const filteredModalEmployees = useMemo(() => {
    const q = employeeModalSearch.trim().toLowerCase()
    return employees.filter((e) => {
      if (!e.is_active && e.id !== formData.employee_id) return false
      if (!q) return true
      if (e.id === formData.employee_id) return true
      return (
        (e.full_name || '').toLowerCase().includes(q) ||
        (e.nik || e.employee_number || '').toLowerCase().includes(q) ||
        (e.badge_number || '').toLowerCase().includes(q)
      )
    })
  }, [employees, employeeModalSearch, formData.employee_id])

  function openCreateModal() {
    setEditingCard(null)
    setEmployeeModalSearch('')
    setFormData({
      document_type: 'KP',
      employee_id: '',
      rig_id: rigs.find((r) => r.is_active)?.id || '',
      permit_number: '',
      issued_at: '',
      expired_at: '',
      received_at: getTodayWibString(),
      notes: '',
    })
    setFormError('')
    setFormModalOpen(true)
  }

  function openEditModal(card) {
    setEditingCard(card)
    setEmployeeModalSearch('')
    setFormData({
      document_type: detectDocumentType(card),
      employee_id: card.employee_id,
      rig_id: card.rig_id,
      permit_number: card.permit_number,
      issued_at: card.issued_at || '',
      expired_at: card.expired_at,
      received_at: card.received_at ? card.received_at.slice(0, 10) : '',
      notes: String(card.notes || '').replace(/^\[(KP|Badge|SWP|LOP)\]\s*/i, ''),
    })
    setFormError('')
    setFormModalOpen(true)
  }

  function handleSelectEmployeeInForm(empId) {
    const selectedEmp = employees.find((e) => e.id === empId)
    setFormData((prev) => ({
      ...prev,
      employee_id: empId,
      rig_id: selectedEmp?.rig_id || prev.rig_id,
    }))
  }

  async function handleSaveCard(e) {
    e.preventDefault()
    setFormError('')
    setSaving(true)
    const docType = formData.document_type || 'KP'
    const docCfg = DOCUMENT_FORM_CONFIG[docType] || DOCUMENT_FORM_CONFIG.KP
    const rawNumber = String(formData.permit_number || '').trim()
    const resolvedPermitNumber =
      rawNumber ||
      (!docCfg.numberRequired
        ? `${docType}-${Date.now().toString().slice(-6)}`
        : '')
    const cleanNotes = String(formData.notes || '')
      .replace(/^\[(KP|Badge|SWP|LOP)\]\s*/i, '')
      .trim()
    const payloadToSave = {
      ...formData,
      permit_number: resolvedPermitNumber,
      notes:
        docType !== 'KP'
          ? `[${docType}]${cleanNotes ? ` ${cleanNotes}` : ''}`
          : cleanNotes,
    }
    try {
      if (editingCard) {
        await updateKpCard(editingCard.id, payloadToSave)
        setFeedback({
          type: 'success',
          message: `Dokumen ${docType} (${formData.permit_number}) berhasil diperbarui.`,
        })
      } else {
        await createKpCard(payloadToSave, profile?.id)
        setFeedback({
          type: 'success',
          message: `Dokumen ${docType} baru (${formData.permit_number}) berhasil dicatat.`,
        })
      }
      setFormModalOpen(false)
      await loadAll()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmArchive(e) {
    e.preventDefault()
    setArchiveError('')
    try {
      await archiveKpCard(archiveTarget.id, archiveReason)
      setFeedback({
        type: 'success',
        message: `Kartu ${archiveTarget.permit_number} berhasil diarsipkan.`,
      })
      setArchiveTarget(null)
      setArchiveReason('')
      await loadAll()
    } catch (err) {
      setArchiveError(err.message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Daftar Dokumen (KP, Badge, SWP, LOP)
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={pickupFilter === 'waiting_pickup' ? 'default' : 'outline'}
            onClick={() => {
              setPickupFilter('waiting_pickup')
              setLifecycleFilter('current')
              setPage(1)
            }}
          >
            Belum Diserahkan ({tabCounts.waiting})
          </Button>
          <Button
            size="sm"
            variant={pickupFilter === 'picked_up' ? 'default' : 'outline'}
            onClick={() => {
              setPickupFilter('picked_up')
              setLifecycleFilter('current')
              setPage(1)
            }}
          >
            Sudah Diserahkan ({tabCounts.pickedUp})
          </Button>
          <Button
            size="sm"
            variant={pickupFilter === 'all' ? 'default' : 'outline'}
            onClick={() => {
              setPickupFilter('all')
              setPage(1)
            }}
          >
            Semua ({tabCounts.all})
          </Button>
          {canWriteOperational && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Tambah Dokumen
            </Button>
          )}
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

      <Card>
        <CardHeader className="space-y-3 pb-4">
          {/* Baris Pencarian & Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <Input
                placeholder="Cari nama karyawan atau nomor permit KP..."
                className="pl-9"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
              />
            </div>

            <Select
              value={rigFilter}
              onChange={(e) => {
                setRigFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">Semua Rig</option>
              {rigs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.rig_name}
                </option>
              ))}
            </Select>

            <Select
              value={pickupFilter}
              onChange={(e) => {
                setPickupFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">Semua Status Pengambilan KP</option>
              <option value="waiting_pickup">Menunggu Penjemputan</option>
              <option value="overdue">Terlambat Dijemput (&gt; 5 Hari)</option>
              <option value="picked_up">Sudah Diserahkan</option>
            </Select>

            <Select
              value={docTypeFilter}
              onChange={(e) => {
                setDocTypeFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">Semua Jenis Dokumen</option>
              <option value="KP">KP</option>
              <option value="Badge">Badge</option>
              <option value="SWP">SWP</option>
              <option value="LOP">LOP</option>
            </Select>

            <Select
              value={expiryFilter}
              onChange={(e) => {
                setExpiryFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="all">Semua Status Masa Berlaku</option>
              <option value="active">Aktif (&gt; 30 Hari)</option>
              <option value="expiring_soon">Akan Expired (1–30 Hari)</option>
              <option value="last_day">Expired Hari Ini (0 Hari)</option>
              <option value="expired">Sudah Expired (&lt; 0 Hari)</option>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <span>Tampilan:</span>
              {['current', 'archived', 'all'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setLifecycleFilter(st)
                    setPage(1)
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    lifecycleFilter === st
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'current'
                    ? 'Aktif'
                    : st === 'archived'
                    ? 'Arsip'
                    : 'Semua'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
              <span>Urutkan:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
              >
                <option value="expired_asc">Tanggal Expired Terdekat</option>
                <option value="expired_desc">Tanggal Expired Terjauh</option>
                <option value="name_asc">Nama Karyawan (A-Z)</option>
                <option value="created_desc">Input Terbaru</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Memuat daftar dokumen...
            </div>
          ) : paginatedCards.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CreditCard className="mx-auto h-8 w-8 text-slate-300" />
              <p className="text-xs text-slate-500">
                Tidak ada dokumen yang sesuai.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Nomor Kartu</th>
                    <th className="py-3 px-4">Nama Karyawan</th>
                    <th className="py-3 px-4">Rig</th>
                    <th className="py-3 px-4">Tgl Expired & Sisa</th>
                    <th className="py-3 px-4">Status Masa Berlaku</th>
                    <th className="py-3 px-4">Status Pengambilan</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedCards.map((card) => (
                    <tr key={card.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900 tabular-nums">
                          {card.permit_number}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">
                          {card.employee?.full_name || '-'}
                        </p>
                        {(card.employee?.nik || card.employee?.employee_number) && (
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            No. KTP: {card.employee.nik || card.employee.employee_number}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="block text-[11px] text-slate-500">
                          {card.rig?.rig_name}
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <p className="font-medium text-slate-800">
                          {formatDateId(card.expired_at)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {card.expiryMeta.daysRemaining < 0
                            ? `Lewat ${Math.abs(card.expiryMeta.daysRemaining)} hari`
                            : card.expiryMeta.daysRemaining === 0
                            ? 'Berakhir hari ini'
                            : `${card.expiryMeta.daysRemaining} hari lagi`}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <Badge className={card.expiryMeta.badgeClass}>
                          {card.expiryMeta.label}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        <Badge className={card.pickupMeta.badgeClass}>
                          {card.pickupMeta.label}
                        </Badge>
                        {card.recipient_name && (
                          <span className="block text-[11px] font-medium text-slate-700 mt-1 truncate max-w-[180px]">
                            Bus driver: {card.recipient_name}
                          </span>
                        )}
                        {card.picked_up_at && (
                          <span className="block text-[10px] text-slate-400 tabular-nums">
                            {card.pickup_date ? formatDateId(card.pickup_date) : formatDateTimeId(card.picked_up_at)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDetailCard(card)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Detail
                        </Button>
                        {canWriteOperational && card.lifecycle_status === 'current' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(card)}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setArchiveTarget(card)
                                setArchiveReason('')
                                setArchiveError('')
                              }}
                              title="Arsipkan Kartu"
                            >
                              <Archive className="h-3.5 w-3.5 text-slate-500" />
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer */}
          <div className="border-t border-slate-100 px-4 py-3 flex items-center justify-between text-xs text-slate-600">
            <span>
              Menampilkan <strong>{paginatedCards.length}</strong> dari{' '}
              <strong>{filteredAndSortedCards.length}</strong> data KP
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Sebelumnya
              </Button>
              <span className="px-2 font-medium tabular-nums">
                Hal {currentPage} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Modal Tambah / Edit Dokumen */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={
          editingCard
            ? `Edit Dokumen (${editingCard.permit_number})`
            : 'Tambah Dokumen Baru'
        }
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Label htmlFor="doc_type" required>
                Jenis Dokumen
              </Label>
              <Select
                id="doc_type"
                value={formData.document_type || 'KP'}
                onChange={(e) =>
                  setFormData({ ...formData, document_type: e.target.value })
                }
                required
              >
                <option value="KP">KP (Kartu Pengemudi)</option>
                <option value="Badge">Badge</option>
                <option value="SWP">SWP</option>
                <option value="LOP">LOP</option>
              </Select>
            </div>

            <div className="sm:col-span-2 space-y-2">
              <Label htmlFor="kp_employee" required>
                Nama Karyawan
              </Label>
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                <Input
                  placeholder="Cari nama karyawan, No. KTP, atau badge..."
                  className="pl-9"
                  value={employeeModalSearch}
                  onChange={(e) => setEmployeeModalSearch(e.target.value)}
                />
              </div>
              <Select
                id="kp_employee"
                value={formData.employee_id}
                onChange={(e) => handleSelectEmployeeInForm(e.target.value)}
                required
              >
                <option value="">
                  {filteredModalEmployees.length > 0
                    ? `Pilih Karyawan (${filteredModalEmployees.length})`
                    : 'Karyawan tidak ditemukan'}
                </option>
                {filteredModalEmployees.map((emp) => {
                  const ktpLabel = emp.nik || emp.employee_number || ''
                  const badgeLabel = emp.badge_number || ''
                  return (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name}
                      {ktpLabel ? ` — KTP: ${ktpLabel}` : ''}
                      {badgeLabel ? ` (Badge: ${badgeLabel})` : ''}
                    </option>
                  )
                })}
              </Select>
            </div>

            <div>
              <Label htmlFor="kp_rig" required>
                Rig Asal
              </Label>
              <Select
                id="kp_rig"
                value={formData.rig_id}
                onChange={(e) =>
                  setFormData({ ...formData, rig_id: e.target.value })
                }
                required
              >
                <option value="">Pilih Rig</option>
                {rigs
                  .filter((r) => r.is_active || r.id === formData.rig_id)
                  .map((rig) => (
                    <option key={rig.id} value={rig.id}>
                       {rig.rig_name}
                    </option>
                  ))}
              </Select>
            </div>

            {(DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.showNumber ?? true) && (
              <div>
                <Label
                  htmlFor="kp_permit"
                  required={DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.numberRequired}
                >
                  {DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.numberLabel}
                </Label>
                <Input
                  id="kp_permit"
                  placeholder={DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.numberPlaceholder}
                  value={formData.permit_number}
                  onChange={(e) =>
                    setFormData({ ...formData, permit_number: e.target.value })
                  }
                  required={DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.numberRequired}
                />
              </div>
            )}

            <div>
              <Label htmlFor="kp_issued">Tanggal Terbit (Opsional)</Label>
              <Input
                id="kp_issued"
                type="date"
                value={formData.issued_at}
                onChange={(e) =>
                  setFormData({ ...formData, issued_at: e.target.value })
                }
              />
            </div>

            <div>
              <Label htmlFor="kp_expired" required>
                {DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.expiredLabel}
              </Label>
              <Input
                id="kp_expired"
                type="date"
                value={formData.expired_at}
                onChange={(e) =>
                  setFormData({ ...formData, expired_at: e.target.value })
                }
                required
              />
            </div>

            {!editingCard && (
              <div className="sm:col-span-2">
                <Label htmlFor="kp_received">
                  {DOCUMENT_FORM_CONFIG[formData.document_type || 'KP']?.receivedLabel}
                </Label>
                <Input
                  id="kp_received"
                  type="date"
                  value={formData.received_at}
                  onChange={(e) =>
                    setFormData({ ...formData, received_at: e.target.value })
                  }
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <Label htmlFor="kp_notes">Keterangan / Catatan</Label>
              <Textarea
                id="kp_notes"
                placeholder="Catatan tambahan terkait kartu ini (opsional)"
                value={formData.notes}
                onChange={(e) =>
                  setFormData({ ...formData, notes: e.target.value })
                }
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFormModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Dokumen'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Detail Dokumen */}
      <Modal
        open={Boolean(detailCard)}
        onClose={() => setDetailCard(null)}
        title={`Detail Dokumen — ${detailCard?.permit_number || ''}`}
        maxWidth="max-w-xl"
      >
        {detailCard && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-4">
              <div>
                <span className="text-slate-500 block">Nama Karyawan Pemilik:</span>
                <strong className="text-slate-900 text-sm">
                  {detailCard.employee?.full_name || '-'}
                </strong>
                <span className="text-[11px] text-slate-600 block tabular-nums mt-0.5">
                  No. KTP: {detailCard.employee?.nik || detailCard.employee?.employee_number || '-'}
                  {detailCard.employee?.badge_number
                    ? ` • Badge: ${detailCard.employee.badge_number}`
                    : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Rig Asal Kartu:</span>
                <strong className="text-slate-900 text-sm">
                  {detailCard.rig?.rig_name}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Nomor Kartu:</span>
                <strong className="text-slate-900 tabular-nums">
                  {detailCard.permit_number}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Tanggal Expired:</span>
                <strong className="text-slate-900 tabular-nums">
                  {formatDateId(detailCard.expired_at)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block mb-1">Status Masa Berlaku:</span>
                <Badge className={detailCard.expiryMeta.badgeClass}>
                  {detailCard.expiryMeta.label}
                </Badge>
              </div>
              <div>
                <span className="text-slate-500 block mb-1">Status Pengambilan KP:</span>
                <Badge className={detailCard.pickupMeta.badgeClass}>
                  {detailCard.pickupMeta.label}
                </Badge>
              </div>
              <div>
                <span className="text-slate-500 block">Tgl Tersedia di Admin:</span>
                <span className="text-slate-800">
                  {formatDateTimeId(detailCard.received_at)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Petugas Pencatat:</span>
                <span className="text-slate-800">
                  {detailCard.creator?.full_name || 'Admin KP'}
                </span>
              </div>
            </div>

            {detailCard.book_entry && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-1">
                <strong>Pengambilan KP • {formatDateId(detailCard.pickup_date)}</strong>
                <p>Bus driver: {detailCard.recipient_name}</p>
                <p>BMS / Rig: {detailCard.book_entry.bms}</p>
                <p>Dokumen: {detailCard.book_entry.documents.join(' / ')}</p>
                <p>Kedaluwarsa {detailCard.book_entry.expiry_document} dalam buku: {formatDateId(detailCard.book_entry.expired_at)}</p>
              </div>
            )}

            {detailCard.notes && (
              <div className="rounded-lg border border-slate-200 p-3">
                <span className="text-slate-500 block mb-1 font-medium">
                  Keterangan:
                </span>
                <p className="text-slate-800">{detailCard.notes}</p>
              </div>
            )}

            {detailCard.archive_reason && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <strong>Alasan Diarsipkan:</strong> {detailCard.archive_reason}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Konfirmasi Arsip */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={`Arsipkan Kartu ${archiveTarget?.permit_number || ''}`}
      >
        <form onSubmit={handleConfirmArchive} className="space-y-4">
          {archiveError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {archiveError}
            </div>
          )}
          <div>
            <Label htmlFor="archive_reason" required>
              Alasan Pengarsipan
            </Label>
            <Textarea
              id="archive_reason"
              placeholder="Tuliskan alasan pengarsipan..."
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setArchiveTarget(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="destructive">
              Arsipkan KP
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
