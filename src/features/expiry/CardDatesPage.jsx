import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  RefreshCw,
  Search,
  FilePlus2,
  AlertCircle,
} from 'lucide-react'
import {
  fetchKpCards,
  fetchRigs,
  fetchRenewalCases,
  upsertRenewalCase,
  issueReplacementKpCard,
} from '../../api/kpRepository'
import { useAuth } from '../../context/AuthContext'
import {
  formatDateId,
  formatDateTimeId,
  getExpiryStatusMeta,
  getPickupStatusMeta,
  getTodayWibString,
} from '../../lib/formatters'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Input, Label, Select, Textarea } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

const RENEWAL_STATUS_LABELS = {
  none: {
    label: 'Belum Ditindaklanjuti',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  open: {
    label: 'Belum Ditindaklanjuti',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  in_progress: {
    label: 'Dalam Proses Perpanjangan',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  waiting_replacement: {
    label: 'Menunggu Kartu Pengganti',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  completed: {
    label: 'Selesai (Digantikan)',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  cancelled: {
    label: 'Dibatalkan',
    badgeClass: 'bg-slate-100 text-slate-500 border-slate-200',
  },
}

export function CardDatesPage() {
  const { profile, canWriteOperational } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeSubmenu = searchParams.get('tab') || 'semua'

  const [cards, setCards] = useState([])
  const [rigs, setRigs] = useState([])
  const [renewalCases, setRenewalCases] = useState([])
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState(null)

  const [search, setSearch] = useState('')
  const [rigFilter, setRigFilter] = useState('all')

  // Modal Tindak Lanjut Perpanjangan
  const [followUpCard, setFollowUpCard] = useState(null)
  const [followUpStatus, setFollowUpStatus] = useState('in_progress')
  const [followUpNotes, setFollowUpNotes] = useState('')
  const [savingFollowUp, setSavingFollowUp] = useState(false)

  // Modal Terbitkan Kartu Pengganti
  const [replaceTarget, setReplaceTarget] = useState(null)
  const [replaceForm, setReplaceForm] = useState({
    permit_number: '',
    issued_at: getTodayWibString(),
    expired_at: '',
    received_at: getTodayWibString(),
    notes: '',
  })
  const [replaceError, setReplaceError] = useState('')
  const [savingReplace, setSavingReplace] = useState(false)

  async function reloadData() {
    setLoading(true)
    try {
      const [cardsData, rigsData, casesData] = await Promise.all([
        fetchKpCards(),
        fetchRigs(),
        fetchRenewalCases(),
      ])
      setCards(cardsData)
      setRigs(rigsData)
      setRenewalCases(casesData)
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    Promise.all([fetchKpCards(), fetchRigs(), fetchRenewalCases()])
      .then(([cardsData, rigsData, casesData]) => {
        if (!ignore) {
          setCards(cardsData)
          setRigs(rigsData)
          setRenewalCases(casesData)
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

  const currentCardsEnriched = useMemo(() => {
    return cards
      .filter((c) => c.lifecycle_status === 'current')
      .map((card) => {
        const activeCase = renewalCases.find(
          (rc) =>
            rc.kp_card_id === card.id &&
            ['open', 'in_progress', 'waiting_replacement'].includes(rc.status)
        )
        return {
          ...card,
          expiryMeta: getExpiryStatusMeta(card.expired_at),
          pickupMeta: getPickupStatusMeta(card),
          renewalStatus: activeCase?.status || 'none',
          renewalCase: activeCase || null,
        }
      })
      .sort(
        (a, b) =>
          (a.expiryMeta.daysRemaining ?? 999) -
          (b.expiryMeta.daysRemaining ?? 999)
      )
  }, [cards, renewalCases])

  // 6 Summary Cards sesuai Spesifikasi Menu Tanggal Kartu (#8)
  const summaryStats = useMemo(() => {
    let activeCount = 0
    let in30Days = 0
    let in14Days = 0
    let in7Days = 0
    let todayCount = 0
    let expiredCount = 0

    for (const c of currentCardsEnriched) {
      const d = c.expiryMeta.daysRemaining
      if (d === null) continue
      if (d >= 0) activeCount += 1
      if (d >= 1 && d <= 30) in30Days += 1
      if (d >= 1 && d <= 14) in14Days += 1
      if (d >= 1 && d <= 7) in7Days += 1
      if (d === 0) todayCount += 1
      if (d < 0) expiredCount += 1
    }

    return {
      activeCount,
      in30Days,
      in14Days,
      in7Days,
      todayCount,
      expiredCount,
    }
  }, [currentCardsEnriched])

  const displayedCards = useMemo(() => {
    const q = search.trim().toLowerCase()
    return currentCardsEnriched.filter((c) => {
      if (rigFilter !== 'all' && c.rig_id !== rigFilter) return false

      const d = c.expiryMeta.daysRemaining ?? 999
      if (activeSubmenu === 'segera' && !(d >= 0 && d <= 30)) return false
      if (activeSubmenu === 'expired' && !(d <= 0)) return false

      if (!q) return true
      return (
        (c.employee?.full_name || '').toLowerCase().includes(q) ||
        (c.permit_number || '').toLowerCase().includes(q) ||
        (c.rig?.rig_code || '').toLowerCase().includes(q)
      )
    })
  }, [currentCardsEnriched, activeSubmenu, rigFilter, search])

  function openFollowUpModal(card) {
    setFollowUpCard(card)
    setFollowUpStatus(card.renewalCase?.status || 'in_progress')
    setFollowUpNotes(card.renewalCase?.notes || '')
  }

  async function handleSaveFollowUp(e) {
    e.preventDefault()
    setSavingFollowUp(true)
    try {
      await upsertRenewalCase({
        kpCardId: followUpCard.id,
        status: followUpStatus,
        notes: followUpNotes,
        actorId: profile?.id,
      })
      setFeedback({
        type: 'success',
        message: `Status tindak lanjut perpanjangan untuk KP ${followUpCard.permit_number} berhasil disimpan.`,
      })
      setFollowUpCard(null)
      await reloadData()
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSavingFollowUp(false)
    }
  }

  function openReplaceModal(card) {
    const nextYear = new Date()
    nextYear.setFullYear(nextYear.getFullYear() + 1)

    setReplaceTarget(card)
    setReplaceForm({
      // Default menggunakan nomor permit yang sama (sesuai proses bisnis PHR) namun dapat diubah jika nomor baru
      permit_number: card.permit_number,
      issued_at: getTodayWibString(),
      expired_at: nextYear.toISOString().slice(0, 10),
      received_at: getTodayWibString(),
      notes: `Perpanjangan dari Nomor KP ${card.permit_number} (expired ${card.expired_at}).`,
    })
    setReplaceError('')
  }

  async function handleConfirmReplacement(e) {
    e.preventDefault()
    setReplaceError('')
    setSavingReplace(true)
    try {
      const newCard = await issueReplacementKpCard({
        oldCardId: replaceTarget.id,
        permitNumber: replaceForm.permit_number,
        issuedAt: replaceForm.issued_at,
        expiredAt: replaceForm.expired_at,
        receivedAt: replaceForm.received_at,
        notes: replaceForm.notes,
        actorId: profile?.id,
      })
      setFeedback({
        type: 'success',
        message: `Kartu pengganti (${newCard.permit_number}) berhasil diterbitkan.`,
      })
      setReplaceTarget(null)
      await reloadData()
    } catch (err) {
      setReplaceError(err.message)
    } finally {
      setSavingReplace(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & 4 Submenu Tanggal Kartu */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Masa Berlaku Kartu
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'semua', label: 'Semua Masa Berlaku' },
            { key: 'segera', label: 'Segera Expired (≤ 30 Hari)' },
            { key: 'expired', label: 'Sudah Expired' },
            { key: 'perpanjangan', label: 'Riwayat Perpanjangan' },
          ].map((tab) => (
            <Button
              key={tab.key}
              size="sm"
              variant={activeSubmenu === tab.key ? 'default' : 'outline'}
              onClick={() => setSearchParams({ tab: tab.key })}
            >
              {tab.label}
            </Button>
          ))}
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
            <AlertCircle className="h-4 w-4 shrink-0" />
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

      {/* 6 Summary Cards sesuai Spesifikasi #8 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium text-emerald-800">
              Total KP Masih Aktif
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">
              {summaryStats.activeCount}
            </p>
          </CardContent>
        </Card>

        <Card className="border-sky-200 bg-sky-50/40">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium text-sky-800">
              Expired ≤ 30 Hari
            </p>
            <p className="mt-1 text-2xl font-bold text-sky-900 tabular-nums">
              {summaryStats.in30Days}
            </p>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-amber-50/40">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium text-amber-800">
              Expired ≤ 14 Hari
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
              {summaryStats.in14Days}
            </p>
          </CardContent>
        </Card>

        <Card className="border-orange-200 bg-orange-50/40">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-medium text-orange-800">
              Expired ≤ 7 Hari
            </p>
            <p className="mt-1 text-2xl font-bold text-orange-900 tabular-nums">
              {summaryStats.in7Days}
            </p>
          </CardContent>
        </Card>

        <Card className="border-rose-300 bg-rose-50/60">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-rose-800">
              Expired Hari Ini
            </p>
            <p className="mt-1 text-2xl font-bold text-rose-900 tabular-nums">
              {summaryStats.todayCount}
            </p>
          </CardContent>
        </Card>

        <Card className="border-red-300 bg-red-50/80">
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold text-red-800">
              Sudah Expired
            </p>
            <p className="mt-1 text-2xl font-bold text-red-900 tabular-nums">
              {summaryStats.expiredCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* SUBMENU 1-3: TABEL MONITORING MASA BERLAKU */}
      {activeSubmenu !== 'perpanjangan' ? (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <Input
                  placeholder="Cari nama karyawan atau nomor KP..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="w-full sm:w-56">
                <Select
                  value={rigFilter}
                  onChange={(e) => setRigFilter(e.target.value)}
                >
                  <option value="all">Semua Rig</option>
                  {rigs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.rig_code} — {r.rig_name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Memuat data masa berlaku kartu...
              </div>
            ) : displayedCards.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Tidak ada Kartu Pengemudi pada kategori masa berlaku ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                      <th className="py-3 px-4">Nama Karyawan</th>
                      <th className="py-3 px-4">Rig</th>
                      <th className="py-3 px-4">Nomor KP</th>
                      <th className="py-3 px-4">Tanggal Expired</th>
                      <th className="py-3 px-4">Sisa Hari</th>
                      <th className="py-3 px-4">Status Masa Berlaku</th>
                      <th className="py-3 px-4">Status Pengambilan</th>
                      <th className="py-3 px-4">Status Perpanjangan</th>
                      {canWriteOperational && (
                        <th className="py-3 px-4 text-right">
                          Aksi Tindak Lanjut
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedCards.map((card) => {
                      const renMeta =
                        RENEWAL_STATUS_LABELS[card.renewalStatus] ||
                        RENEWAL_STATUS_LABELS.none
                      const d = card.expiryMeta.daysRemaining

                      return (
                        <tr key={card.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            {card.employee?.full_name}
                          </td>
                          <td className="py-3 px-4 font-medium text-blue-700">
                            {card.rig?.rig_code}
                          </td>
                          <td className="py-3 px-4 font-bold tabular-nums">
                            {card.permit_number}
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            {formatDateId(card.expired_at)}
                          </td>
                          <td className="py-3 px-4 font-bold tabular-nums">
                            {d < 0 ? (
                              <span className="text-red-600">
                                {d} hari (Lewat {Math.abs(d)} hr)
                              </span>
                            ) : d === 0 ? (
                              <span className="text-rose-700">0 hari (Hari Ini)</span>
                            ) : (
                              <span className="text-slate-800">+{d} hari</span>
                            )}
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
                          </td>
                          <td className="py-3 px-4">
                            <Badge className={renMeta.badgeClass}>
                              {renMeta.label}
                            </Badge>
                          </td>
                          {canWriteOperational && (
                            <td className="py-3 px-4 text-right space-x-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openFollowUpModal(card)}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Tindak Lanjut
                              </Button>
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => openReplaceModal(card)}
                              >
                                <FilePlus2 className="h-3.5 w-3.5" />
                                Terbitkan Pengganti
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
      ) : (
        /* SUBMENU 4: RIWAYAT PERPANJANGAN & PENGGANTIAN KP */
        <Card>
          <CardHeader>
            <CardTitle>Riwayat Tindak Lanjut & Perpanjangan KP</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {renewalCases.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Belum ada catatan tindak lanjut perpanjangan KP.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                      <th className="py-3 px-4">Karyawan & Rig</th>
                      <th className="py-3 px-4">Kartu Lama (Expired)</th>
                      <th className="py-3 px-4">Status Proses</th>
                      <th className="py-3 px-4">Kartu Pengganti Baru</th>
                      <th className="py-3 px-4">Catatan Tindak Lanjut</th>
                      <th className="py-3 px-4">Waktu Mulai / Selesai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {renewalCases.map((rc) => {
                      const stMeta =
                        RENEWAL_STATUS_LABELS[rc.status] ||
                        RENEWAL_STATUS_LABELS.open
                      return (
                        <tr key={rc.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {rc.card?.employee?.full_name || '-'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {rc.card?.rig?.rig_code}
                            </p>
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            <p className="font-bold text-slate-800">
                              {rc.card?.permit_number}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Exp: {formatDateId(rc.card?.expired_at)}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <Badge className={stMeta.badgeClass}>
                              {stMeta.label}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            {rc.replacement ? (
                              <div>
                                <p className="font-bold text-emerald-700">
                                  {rc.replacement.permit_number}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  Exp Baru: {formatDateId(rc.replacement.expired_at)}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400">
                                Belum diterbitkan
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-700 max-w-xs">
                            {rc.notes || '-'}
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-500">
                            <div>Mulai: {formatDateTimeId(rc.started_at)}</div>
                            {rc.completed_at && (
                              <div className="text-emerald-700 font-medium">
                                Selesai: {formatDateTimeId(rc.completed_at)}
                              </div>
                            )}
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
      )}

      {/* Modal Catat Tindak Lanjut Perpanjangan */}
      <Modal
        open={Boolean(followUpCard)}
        onClose={() => setFollowUpCard(null)}
        title={`Tindak Lanjut — ${followUpCard?.permit_number || ''}`}
      >
        <form onSubmit={handleSaveFollowUp} className="space-y-4">
          <div>
            <Label htmlFor="renewal_status" required>
              Status Proses
            </Label>
            <Select
              id="renewal_status"
              value={followUpStatus}
              onChange={(e) => setFollowUpStatus(e.target.value)}
            >
              <option value="open">Belum Ditindaklanjuti</option>
              <option value="in_progress">Dalam Proses Pengajuan</option>
              <option value="waiting_replacement">
                Menunggu Kartu Pengganti
              </option>
              <option value="cancelled">Dibatalkan</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="renewal_notes" required>
              Catatan
            </Label>
            <Textarea
              id="renewal_notes"
              placeholder="Catatan proses perpanjangan..."
              value={followUpNotes}
              onChange={(e) => setFollowUpNotes(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFollowUpCard(null)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingFollowUp}>
              {savingFollowUp ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Terbitkan Kartu Pengganti */}
      <Modal
        open={Boolean(replaceTarget)}
        onClose={() => setReplaceTarget(null)}
        title={`Terbitkan Pengganti — ${replaceTarget?.employee?.full_name || ''}`}
      >
        <form onSubmit={handleConfirmReplacement} className="space-y-4">
          {replaceError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {replaceError}
            </div>
          )}

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
            <div>
              <strong>Nomor KP Lama:</strong> {replaceTarget?.permit_number}
            </div>
            <div>
              <strong>Tanggal Expired Lama:</strong>{' '}
              {formatDateId(replaceTarget?.expired_at)}
            </div>
          </div>

          <div>
            <Label htmlFor="new_permit" required>
              Nomor KP Baru
            </Label>
            <Input
              id="new_permit"
              value={replaceForm.permit_number}
              onChange={(e) =>
                setReplaceForm({ ...replaceForm, permit_number: e.target.value })
              }
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="new_issued">Tanggal Terbit</Label>
              <Input
                id="new_issued"
                type="date"
                value={replaceForm.issued_at}
                onChange={(e) =>
                  setReplaceForm({ ...replaceForm, issued_at: e.target.value })
                }
              />
            </div>
            <div>
              <Label htmlFor="new_expired" required>
                Tanggal Expired Baru
              </Label>
              <Input
                id="new_expired"
                type="date"
                value={replaceForm.expired_at}
                onChange={(e) =>
                  setReplaceForm({ ...replaceForm, expired_at: e.target.value })
                }
                required
              />
            </div>
          </div>

          <div>
            <Label htmlFor="new_received">Tanggal Diterima</Label>
            <Input
              id="new_received"
              type="date"
              value={replaceForm.received_at}
              onChange={(e) =>
                setReplaceForm({ ...replaceForm, received_at: e.target.value })
              }
            />
          </div>

          <div>
            <Label htmlFor="new_notes">Catatan</Label>
            <Textarea
              id="new_notes"
              value={replaceForm.notes}
              onChange={(e) =>
                setReplaceForm({ ...replaceForm, notes: e.target.value })
              }
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReplaceTarget(null)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savingReplace}>
              {savingReplace ? 'Memproses...' : 'Terbitkan Kartu Pengganti'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
