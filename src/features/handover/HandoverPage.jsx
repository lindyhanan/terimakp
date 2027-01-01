import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  FileCheck2,
  Plus,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertOctagon,
  Printer,
  Ban,
  Search,
  Eye,
  ChevronDown,
  X,
} from 'lucide-react'
import {
  fetchKpCards,
  BOOK_DOCUMENTS,
  fetchRigs,
  fetchEmployees,
  fetchHandoverTransactions,
  completeHandoverTransaction,
  cancelHandoverTransaction,
} from '../../api/kpRepository'
import { normalizeKtpNumber } from '../../lib/employeeImportParser'
import { useAuth } from '../../context/AuthContext'
import {
  formatDateId,
  formatDateTimeId,
  getTodayWibString,
  getExpiryStatusMeta,
  getPickupStatusMeta,
} from '../../lib/formatters'

import { HandoverPhotoInput } from '../../components/shared/HandoverPhotoInput'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Input, Label, Select, Textarea } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

function resolveRow(cand, draft = {}) {
  const documents = draft.documents || []
  const expiryDocument = documents.includes('Badge')
    ? 'Badge'
    : documents.length === 1
      ? documents[0]
      : documents.includes(draft.reference)
        ? draft.reference
        : ''
  const expiredAt =
    expiryDocument === 'KP'
      ? cand.expiredAt?.slice(0, 10) || ''
      : draft.dates?.[expiryDocument] || ''
  return {
    bms: draft.bms ?? cand.rigName,
    documents,
    expiryDocument,
    expiredAt,
  }
}

const bmsOf = (item) => item.bms || item.rig_name || item.rig_code || '—'
const docsOf = (item) =>
  item.documents?.length
    ? Array.isArray(item.documents)
      ? item.documents.join(' / ')
      : item.documents
    : item.includes_kp === false
      ? '—'
      : 'KP'
const pickupOf = (tx) =>
  tx.pickup_date
    ? formatDateId(tx.pickup_date)
    : formatDateTimeId(tx.handed_over_at)
const expiryOf = (item) =>
  item.expired_at
    ? formatDateId(item.expired_at) +
      ' (' +
      (item.expiry_document || 'KP') +
      ')'
    : '—'

function BookCells({ item }) {
  return (
    <>
      <td className="px-4 py-3 font-semibold text-blue-800">{bmsOf(item)}</td>
      <td className="px-4 py-3 whitespace-nowrap">
        {docsOf(item)}
        {item.permit_number && item.includes_kp !== false && (
          <p className="text-slate-500">{item.permit_number}</p>
        )}
      </td>
      <td className="px-4 py-3 font-semibold">{item.employee_name || '—'}</td>
      <td className="px-4 py-3 whitespace-nowrap">{expiryOf(item)}</td>
    </>
  )
}

// Gunakan textContent agar nama, nomor rig dan catatan tidak menjadi HTML.
function printBook(tx) {
  const win = window.open('', '_blank')
  if (!win) return window.alert('Izinkan jendela cetak di peramban.')
  win.opener = null
  const doc = win.document
  doc.title = tx.transaction_number || 'Serah Terima'
  function add(tag, value, parent = doc.body) {
    const element = doc.createElement(tag)
    element.textContent = value || ''
    parent.appendChild(element)
    return element
  }
  add(
    'style',
    'body{font:14px sans-serif;margin:32px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;text-align:left;padding:9px}img{max-width:220px;max-height:220px}tr{break-inside:avoid}',
    doc.head,
  )
  add('h2', 'Bukti serah terima dokumen • ' + doc.title)
  add(
    'p',
    pickupOf(tx) +
      ' • ' +
      (tx.status === 'completed' ? 'Selesai' : 'DIBATALKAN'),
  )
  const table = add('table')
  const header = add('tr', '', add('thead', '', table))
  for (const h of ['BMS', 'Dokumen', 'Karyawan', 'Kedaluwarsa', 'No. KP'])
    add('th', h, header)
  for (const item of tx.items || []) {
    const tr = add('tr', '', table)
    for (const value of [
      bmsOf(item),
      docsOf(item),
      item.employee_name,
      expiryOf(item),
      item.permit_number || '—',
    ])
      add('td', value, tr)
  }
  add('p', tx.notes)
  add('p', tx.cancellation_reason)
  add('p', 'Petugas: ' + (tx.handed_over_by_name || '—'))
  add('h3', 'Bus driver: ' + tx.recipient_name)
  const url = tx.photo_url || tx.signature_data_url
  if (!url) {
    add('p', 'Foto tidak tersedia')
    win.print()
    return
  }
  const img = add('img')
  img.onload = () => win.print()
  img.onerror = () =>
    add(
      'p',
      'Foto gagal dimuat. Tutup halaman ini dan muat ulang riwayat sebelum mencetak.',
    )
  img.src = url
}

export function HandoverPage() {
  const { profile, canWriteOperational } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get('tab') || 'daftar'
  const activeTab = rawTab === 'massal' ? 'baru' : rawTab

  const [cards, setCards] = useState([])
  const [rigs, setRigs] = useState([])
  const [allEmployees, setAllEmployees] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState(null)

  // State Form Serah Terima (Individu & Massal — Berbasis Pemilih Banyak Nama Karyawan)
  const [clientRequestId, setClientRequestId] = useState(() =>
    crypto.randomUUID(),
  )
  const [selectedKeys, setSelectedKeys] = useState([])
  const [drafts, setDrafts] = useState({})
  const [pickupDate, setPickupDate] = useState(() => getTodayWibString())
  const [driverId, setDriverId] = useState(null)
  const [showDrivers, setShowDrivers] = useState(false)
  const [recipientName, setRecipientName] = useState('')
  const [recipientKtp, setRecipientKtp] = useState('')
  const [recipientBadge, setRecipientBadge] = useState('')
  const [notes, setNotes] = useState('')
  const [photoDataUrl, setPhotoDataUrl] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Pencarian & Filter Nama Karyawan serta Daftar Transaksi
  const [employeeSearch, setEmployeeSearch] = useState('')
  const [cardRigFilter, setCardRigFilter] = useState('all')
  const [txSearch, setTxSearch] = useState('')
  const [employeePickerOpen, setEmployeePickerOpen] = useState(false)

  // Modal Detail & Pembatalan Transaksi
  const [detailTx, setDetailTx] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelError, setCancelError] = useState('')

  async function reloadAll() {
    setLoading(true)
    try {
      const [cardsRes, rigsRes, txRes, empRes] = await Promise.allSettled([
        fetchKpCards(),
        fetchRigs(),
        fetchHandoverTransactions(),
        fetchEmployees(),
      ])
      if (cardsRes.status === 'fulfilled') setCards(cardsRes.value)
      if (rigsRes.status === 'fulfilled') setRigs(rigsRes.value)
      if (txRes.status === 'fulfilled') setTransactions(txRes.value)
      if (empRes.status === 'fulfilled') setAllEmployees(empRes.value)

      const failed = [empRes, txRes, cardsRes, rigsRes].find(
        (res) => res.status === 'rejected',
      )
      if (failed) {
        setFeedback({
          type: 'error',
          message: failed.reason?.message || 'Gagal memuat data serah terima.',
        })
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    Promise.allSettled([
      fetchKpCards(),
      fetchRigs(),
      fetchHandoverTransactions(),
      fetchEmployees(),
    ]).then(([cardsRes, rigsRes, txRes, empRes]) => {
      if (ignore) return
      if (cardsRes.status === 'fulfilled') setCards(cardsRes.value)
      if (rigsRes.status === 'fulfilled') setRigs(rigsRes.value)
      if (txRes.status === 'fulfilled') setTransactions(txRes.value)
      if (empRes.status === 'fulfilled') setAllEmployees(empRes.value)
      const failed = [empRes, txRes, cardsRes, rigsRes].find(
        (res) => res.status === 'rejected',
      )
      if (failed) {
        setFeedback({
          type: 'error',
          message: failed.reason?.message || 'Gagal memuat data serah terima.',
        })
      }
      setLoading(false)
    })
    return () => {
      ignore = true
    }
  }, [])

  function switchTab(tabKey) {
    setSearchParams({ tab: tabKey })
  }

  // Kartu yang tersedia di administrasi dan belum dijemput (untuk Tab Menunggu Penjemputan)
  const waitingCards = useMemo(() => {
    return cards
      .filter(
        (c) =>
          c.lifecycle_status === 'current' &&
          c.pickup_status === 'waiting_pickup',
      )
      .map((card) => ({
        ...card,
        expiryMeta: getExpiryStatusMeta(card.expired_at),
        pickupMeta: getPickupStatusMeta(card),
      }))
  }, [cards])

  // Hanya tampilkan karyawan yang SUDAH memiliki dokumen aktif di Daftar Dokumen.
  // Jika 1 karyawan memiliki beberapa dokumen aktif (misal KP + SWP), gabungkan menjadi 1 baris per nama.
  const handoverCandidates = useMemo(() => {
    const activeCardsByEmpId = new Map()
    for (const c of cards) {
      if (c.lifecycle_status === 'current' && c.employee_id) {
        const listForEmp = activeCardsByEmpId.get(c.employee_id) || []
        listForEmp.push(c)
        activeCardsByEmpId.set(c.employee_id, listForEmp)
      }
    }

    const empMap = new Map()
    for (const emp of allEmployees) {
      if (emp?.id) empMap.set(emp.id, emp)
    }

    const list = []

    for (const [empId, empCards] of activeCardsByEmpId.entries()) {
      const emp = empMap.get(empId)
      if (emp && emp.is_active === false) continue

      const detectedDocs = []
      let waitingCard = null
      let kpWaitingCard = null
      let badgeCard = null
      let allPickedUp = true
      let allExpired = true

      for (const c of empCards) {
        const noteDocMatch = String(c.notes || '').match(
          /^\[(KP|Badge|SWP|LOP)\]/i
        )
        const docType = c.document_type || noteDocMatch?.[1] || 'KP'
        if (!detectedDocs.includes(docType)) detectedDocs.push(docType)

        const meta = getExpiryStatusMeta(c.expired_at)
        const expired = meta.code === 'expired'
        const pickedUp = c.pickup_status === 'picked_up'

        if (!pickedUp) allPickedUp = false
        if (!expired) allExpired = false
        if (!pickedUp && !expired && !waitingCard) waitingCard = c
        if (!pickedUp && !expired && docType === 'KP' && !kpWaitingCard) {
          kpWaitingCard = c
        }
        if (docType === 'Badge' && !badgeCard) badgeCard = c
      }

      const primaryCard = kpWaitingCard || waitingCard || badgeCard || empCards[0]
      const expirySourceCard = badgeCard || primaryCard
      const expiryMeta = getExpiryStatusMeta(expirySourceCard.expired_at)
      const isExpired = allExpired || expiryMeta.code === 'expired'
      const isPickedUp = allPickedUp

      list.push({
        key: `emp:${empId}`,
        employeeId: empId,
        fullName: emp?.full_name || primaryCard.employee?.full_name || '-',
        nik:
          emp?.nik ||
          emp?.employee_number ||
          primaryCard.employee?.nik ||
          primaryCard.employee?.employee_number ||
          '',
        badgeNumber:
          emp?.badge_number ||
          emp?.hr_metadata?.badge ||
          primaryCard.employee?.badge_number ||
          '',
        position: emp?.position || emp?.hr_metadata?.jabatan || '',
        crew: emp?.crew || emp?.hr_metadata?.crew || '',
        rigId: emp?.rig_id || emp?.rig?.id || primaryCard.rig_id || null,
        rigName:
          emp?.rig?.rig_name ||
          rigs.find((r) => r.id === emp?.rig_id)?.rig_name ||
          primaryCard.rig?.rig_name ||
          '',
        kpCardId: kpWaitingCard?.id || waitingCard?.id || null,
        availableDocs: detectedDocs,
        permitNumber: detectedDocs.join(' + '),
        expiredAt: expirySourceCard.expired_at || null,
        expiryMeta,
        isExpired,
        isPickedUp,
      })
    }

    return list.sort((a, b) => a.fullName.localeCompare(b.fullName))
  }, [allEmployees, cards, rigs])

  // Filter pencarian nama karyawan, No. KTP, badge, jabatan, crew, Rig, atau No. KP
  const filteredCandidates = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase()
    return handoverCandidates.filter(
      (cand) =>
        (cardRigFilter === 'all' || cand.rigId === cardRigFilter) &&
        (!q ||
          [
            cand.fullName,
            cand.nik,
            cand.badgeNumber,
            cand.position,
            cand.crew,
            cand.rigName,
            cand.permitNumber,
          ].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(q),
          )),
    )
  }, [handoverCandidates, employeeSearch, cardRigFilter])

  const selectedCandidates = useMemo(() => {
    const keySet = new Set(selectedKeys)
    return handoverCandidates.filter((c) => keySet.has(c.key))
  }, [handoverCandidates, selectedKeys])

  function toggleCandidateSelection(cand) {
    if (selectedKeys.includes(cand.key)) {
      setDrafts((prev) => {
        const copy = { ...prev }
        delete copy[cand.key]
        return copy
      })
    }
    setSelectedKeys((prev) =>
      prev.includes(cand.key)
        ? prev.filter((k) => k !== cand.key)
        : [...prev, cand.key],
    )
  }

  function selectAllInCurrentFilter() {
    const validKeys = filteredCandidates.map((c) => c.key)
    setSelectedKeys((prev) => Array.from(new Set([...prev, ...validKeys])))
  }

  function changeRow(cand, patch) {
    setDrafts((prev) => ({
      ...prev,
      [cand.key]: { ...prev[cand.key], ...patch },
    }))
  }

  function selectDriver(emp, name = emp.full_name) {
    setRecipientName(name)
    setDriverId(emp?.id || null)
    setRecipientKtp(
      emp ? normalizeKtpNumber(emp.nik || emp.employee_number || '') || '' : '',
    )
    setRecipientBadge(emp?.badge_number || emp?.hr_metadata?.badge || '')
    setShowDrivers(false)
  }

  const drivers = useMemo(
    () =>
      allEmployees.filter(
        (emp) =>
          emp.is_active !== false &&
          emp.full_name
            ?.toLowerCase()
            .includes(recipientName.trim().toLowerCase()),
      ),
    [recipientName, allEmployees],
  )

  function changeDriver(name) {
    const matches = allEmployees.filter(
      (emp) =>
        emp.is_active !== false &&
        emp.full_name?.trim().toLowerCase() === name.trim().toLowerCase(),
    )
    selectDriver(matches.length === 1 ? matches[0] : null, name)
    setShowDrivers(true)
  }

  async function handleConfirmHandover(e) {
    e.preventDefault()
    if (submitting) return
    setFeedback(null)

    if (selectedKeys.length !== selectedCandidates.length) {
      setFeedback({
        type: 'error',
        message:
          'Daftar karyawan berubah. Atur ulang pilihan dan periksa kembali.',
      })
      return
    }
    setSubmitting(true)
    try {
      const selectedItemsPayload = selectedCandidates.map((cand) => {
        const row = resolveRow(cand, drafts[cand.key])
        return {
          ...row,
          employeeId: cand.employeeId,
          employeeName: cand.fullName,
          kpCardId: cand.kpCardId,
          permitNumber: cand.permitNumber,
        }
      })
      await completeHandoverTransaction({
        clientRequestId,
        pickupDate,
        selectedItems: selectedItemsPayload,
        recipientName,
        recipientKtp,
        recipientBadge,
        photoDataUrl,
        notes,
        actorProfile: profile,
      })

      setFeedback({
        type: 'success',
        message: `Serah terima berhasil disimpan untuk ${selectedCandidates.length} Karyawan.`,
      })

      // Reset form dan pindah ke daftar transaksi
      setSelectedKeys([])
      setDrafts({})
      setDriverId(null)
      setShowDrivers(false)
      setPickupDate(getTodayWibString())
      setRecipientName('')
      setRecipientKtp('')
      setRecipientBadge('')
      setNotes('')
      setPhotoDataUrl(null)
      setEmployeePickerOpen(false)
      setEmployeeSearch('')
      setClientRequestId(crypto.randomUUID())

      await reloadAll()
      setSearchParams({ tab: 'daftar' })
    } catch (err) {
      setFeedback({ type: 'error', message: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmCancel(e) {
    e.preventDefault()
    setCancelError('')
    try {
      await cancelHandoverTransaction(cancelTarget.id, cancelReason)
      setFeedback({
        type: 'success',
        message: `Serah terima kepada ${cancelTarget.recipient_name} telah dibatalkan.`,
      })
      setCancelTarget(null)
      setCancelReason('')
      await reloadAll()
    } catch (err) {
      setCancelError(err.message)
    }
  }

  const rows = useMemo(() => {
    const q = txSearch.trim().toLowerCase()
    return transactions
      .flatMap((tx) =>
        (tx.items?.length ? tx.items : [{}]).map((item) => ({ tx, item })),
      )
      .filter(
        ({ tx, item }) =>
          !q ||
          [
            tx.recipient_name,
            tx.transaction_number,
            item.employee_name,
            item.permit_number,
            bmsOf(item),
            docsOf(item),
            tx.pickup_date,
            tx.recipient_identifier,
          ].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(q),
          ),
      )
  }, [transactions, txSearch])

  return (
    <div className="space-y-6">
      {/* Header & Submenu Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Buku Serah Terima Dokumen
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={activeTab === 'daftar' ? 'default' : 'outline'}
            onClick={() => switchTab('daftar')}
          >
            <FileCheck2 className="h-4 w-4" />
            Daftar Transaksi ({transactions.length})
          </Button>
          {canWriteOperational && (
            <Button
              size="sm"
              variant={activeTab === 'baru' ? 'default' : 'outline'}
              onClick={() => switchTab('baru')}
            >
              <Plus className="h-4 w-4" />
              Catat Pengambilan
            </Button>
          )}
          <Button
            size="sm"
            variant={activeTab === 'menunggu' ? 'default' : 'outline'}
            onClick={() => switchTab('menunggu')}
          >
            <Clock className="h-4 w-4" />
            Menunggu Penjemputan ({waitingCards.length})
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

      {/* TAB 1: DAFTAR TRANSAKSI SERAH TERIMA */}
      {activeTab === 'daftar' && (
        <Card>
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle>Riwayat Pengambilan</CardTitle>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <Input
                  placeholder="Cari BMS, dokumen, nama, atau KP..."
                  className="pl-9"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Memuat daftar transaksi...
              </div>
            ) : rows.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Belum ada transaksi serah terima yang cocok.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      {[
                        'BMS',
                        'Dokumen',
                        'Nama karyawan',
                        'Kedaluwarsa',
                        'Bus driver',
                        'Pengambilan',
                        'Status',
                        'Transaksi',
                      ].map((h) => (
                        <th key={h} className="px-4 py-3 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(({ tx, item }, i) => (
                      <tr key={tx.id + '-' + i} className="hover:bg-slate-50">
                        <BookCells item={item} />
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="flex gap-2 items-center text-left"
                            onClick={() => setDetailTx(tx)}
                          >
                            {tx.photo_url && (
                              <img
                                loading="lazy"
                                className="h-10 w-10 rounded-lg object-cover"
                                src={tx.photo_url}
                                alt="Foto bus driver"
                              />
                            )}
                            {tx.recipient_name}
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {pickupOf(tx)}
                          <div className="text-slate-500">
                            {tx.transaction_number}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {tx.status === 'completed' ? (
                            <Badge className="bg-emerald-50 text-emerald-800">
                              Selesai
                            </Badge>
                          ) : (
                            <Badge className="bg-red-50 text-red-700">
                              Dibatalkan
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setDetailTx(tx)}
                            >
                              <Eye className="h-4 w-4" />
                              Detail
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Cetak transaksi"
                              onClick={() => printBook(tx)}
                            >
                              <Printer className="h-4 w-4" />
                            </Button>
                            {canWriteOperational &&
                              tx.status === 'completed' && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Batalkan seluruh transaksi"
                                  onClick={() => {
                                    setCancelTarget(tx)
                                    setCancelError('')
                                    setCancelReason('')
                                  }}
                                >
                                  <Ban className="h-4 w-4 text-red-600" />
                                </Button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: FORM SERAH TERIMA KP TERPADU (BISA PILIH BANYAK NAMA KARYAWAN SEKALIGUS) */}
      {activeTab === 'baru' && canWriteOperational && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Kolom Kiri: Pencarian & Pilih Karyawan */}
          <Card className="lg:col-span-7">
            <CardHeader className="space-y-3 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CardTitle>1. Pilih Karyawan</CardTitle>
                  {selectedCandidates.length > 0 && (
                    <Badge className="bg-blue-600 text-white border-blue-600">
                      {selectedCandidates.length} Dipilih
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={filteredCandidates.length === 0}
                    onClick={selectAllInCurrentFilter}
                  >
                    Pilih Semua ({filteredCandidates.length})
                  </Button>
                  {selectedKeys.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setSelectedKeys([])
                        setDrafts({})
                      }}
                    >
                      Reset
                    </Button>
                  )}
                </div>
              </div>

              {/* Pencarian & Filter Rig */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="relative sm:col-span-8">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <Input
                      type="text"
                      placeholder="Cari nama karyawan, No. KTP, badge, atau Rig..."
                      className="pl-9 pr-8 bg-white"
                      value={employeeSearch}
                      onFocus={() => setEmployeePickerOpen(true)}
                      onChange={(e) => {
                        setEmployeeSearch(e.target.value)
                        setEmployeePickerOpen(true)
                      }}
                    />
                    {employeeSearch && (
                      <button
                        type="button"
                        onClick={() => setEmployeeSearch('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                        title="Bersihkan pencarian"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <div className="sm:col-span-4 flex gap-1.5">
                    <Select
                      value={cardRigFilter}
                      onChange={(e) => setCardRigFilter(e.target.value)}
                      className="bg-white"
                    >
                      <option value="all">
                        Semua Rig ({handoverCandidates.length})
                      </option>
                      {rigs.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.rig_name}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEmployeePickerOpen((prev) => !prev)}
                      className="h-10 px-2.5 bg-white shrink-0"
                      title="Daftar Cepat"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${
                          employeePickerOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </Button>
                  </div>
                </div>

                {/* Panel Dropdown Cepat */}
                {employeePickerOpen && (
                  <div className="rounded-lg border border-slate-200 bg-white shadow-md overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
                      <span>
                        <strong>{filteredCandidates.length}</strong> karyawan
                        {employeeSearch ? ` untuk "${employeeSearch}"` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEmployeePickerOpen(false)}
                        className="text-blue-600 hover:underline font-medium cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                      {filteredCandidates.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500">
                          Karyawan tidak ditemukan.
                        </div>
                      ) : (
                        filteredCandidates.slice(0, 100).map((cand) => {
                          const isChecked = selectedKeys.includes(cand.key)
                          const isDisabled = submitting
                          return (
                            <div
                              key={`drop-${cand.key}`}
                              onClick={() => toggleCandidateSelection(cand)}
                              className={`flex items-center justify-between gap-3 px-3 py-2 text-xs transition-colors ${
                                isDisabled
                                  ? 'bg-slate-50 opacity-65 cursor-not-allowed'
                                  : isChecked
                                    ? 'bg-blue-50/90 cursor-pointer'
                                    : 'hover:bg-slate-50 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={isDisabled}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={() =>
                                    toggleCandidateSelection(cand)
                                  }
                                  className="h-4 w-4 accent-blue-600 cursor-pointer shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900 truncate">
                                    {cand.fullName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate tabular-nums">
                                    KTP: {cand.nik || '-'}
                                    {cand.badgeNumber
                                      ? ` • Badge: ${cand.badgeNumber}`
                                      : ''}
                                    {cand.position ? ` • ${cand.position}` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {cand.rigName && (
                                  <span className="font-semibold text-blue-700 block">
                                    {cand.rigName}
                                  </span>
                                )}
                                {cand.isExpired ? (
                                  <span className="text-[10px] text-red-600 font-medium">
                                    KP Expired
                                  </span>
                                ) : cand.isPickedUp ? (
                                  <span className="text-[10px] text-emerald-700 font-medium">
                                    Sudah Diserahkan
                                  </span>
                                ) : cand.permitNumber ? (
                                  <span className="text-[10px] text-slate-600 tabular-nums">
                                    {cand.permitNumber}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Tag Karyawan Terpilih */}
                {selectedCandidates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCandidates.map((cand) => (
                      <span
                        key={`chip-${cand.key}`}
                        className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-medium text-blue-900"
                      >
                        <span>{cand.fullName}</span>
                        {cand.rigName && (
                          <span className="text-blue-600 font-semibold">
                            ({cand.rigName})
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleCandidateSelection(cand)}
                          className="ml-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          title={`Hapus ${cand.fullName}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-0 max-h-[480px] overflow-y-auto">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Memuat daftar nama karyawan...
                </div>
              ) : filteredCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {handoverCandidates.length === 0
                    ? 'Belum ada data karyawan aktif. Silakan tambahkan atau import di menu Data Karyawan.'
                    : 'Tidak ada nama karyawan yang cocok dengan pencarian / filter Rig ini.'}
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold sticky top-0 z-10">
                      <th className="py-2.5 px-4 w-10">Pilih</th>
                      <th className="py-2.5 px-4">Nama Karyawan & Identitas</th>
                      <th className="py-2.5 px-4">Jabatan & Rig</th>
                      <th className="py-2.5 px-4">Info KP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCandidates.map((cand) => {
                      const isSelected = selectedKeys.includes(cand.key)
                      const isDisabled = submitting
                      return (
                        <tr
                          key={cand.key}
                          onClick={() => toggleCandidateSelection(cand)}
                          className={`transition-colors ${
                            isDisabled
                              ? 'bg-slate-50/70 opacity-70 cursor-not-allowed'
                              : isSelected
                                ? 'bg-blue-50/90 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={isDisabled}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleCandidateSelection(cand)}
                              className="h-4 w-4 accent-blue-600 cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {cand.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              KTP: {cand.nik || '-'}
                              {cand.badgeNumber
                                ? ` • Badge: ${cand.badgeNumber}`
                                : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-800">
                              {cand.position || '-'}
                            </p>
                            <p className="text-[11px] text-blue-700 font-semibold">
                              {cand.rigName || '-'}
                              {cand.crew ? ` • ${cand.crew}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            {cand.permitNumber ? (
                              <div>
                                <p className="font-bold tabular-nums text-slate-800">
                                  {cand.permitNumber}
                                </p>
                                {cand.isPickedUp ? (
                                  <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 mt-0.5">
                                    Sudah Diserahkan
                                  </Badge>
                                ) : cand.expiryMeta ? (
                                  <Badge className={cand.expiryMeta.badgeClass}>
                                    {cand.expiryMeta.label}
                                  </Badge>
                                ) : null}
                              </div>
                            ) : (
                              <Badge className="bg-blue-50 text-blue-700 border-blue-200">
                                Belum ada KP
                              </Badge>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          {/* Kolom Kanan: Data Penerima & Foto bus driver */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>2. Dokumen dan pengambilan</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleConfirmHandover} className="space-y-4">
                {selectedCandidates.length === 0 && (
                  <p className="text-xs text-slate-500">
                    Pilih karyawan untuk mencatat dokumen.
                  </p>
                )}
                {selectedCandidates.map((cand) => {
                  const draft = drafts[cand.key] || {}
                  const { bms, documents, expiryDocument, expiredAt } =
                    resolveRow(cand, draft)
                  return (
                    <fieldset
                      disabled={submitting}
                      key={cand.key}
                      className="space-y-3 p-3 border rounded-lg border-blue-200 bg-blue-50/30 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <strong className="text-sm">{cand.fullName}</strong>
                        <button
                          type="button"
                          aria-label={'Hapus ' + cand.fullName}
                          onClick={() => toggleCandidateSelection(cand)}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <label className="block">
                        BMS / Rig
                        <Input
                          required
                          value={bms}
                          onChange={(e) =>
                            changeRow(cand, { bms: e.target.value })
                          }
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {BOOK_DOCUMENTS.map((doc) => {
                          const checked = documents.includes(doc)
                          const disabled = doc === 'KP' && !cand.kpCardId
                          return (
                            <label
                              key={doc}
                              className={
                                'flex gap-1.5 rounded-md border px-2 py-2 items-center ' +
                                (disabled
                                  ? 'opacity-50'
                                  : checked
                                    ? 'bg-blue-100 text-blue-900 border-blue-400'
                                    : 'bg-white')
                              }
                            >
                              <input
                                type="checkbox"
                                disabled={disabled}
                                checked={checked}
                                onChange={() =>
                                  changeRow(cand, {
                                    documents: checked
                                      ? documents.filter((d) => d !== doc)
                                      : [...documents, doc],
                                  })
                                }
                              />
                              {doc}
                            </label>
                          )
                        })}
                      </div>
                      {!cand.kpCardId && (
                        <p className="text-slate-600">
                          {cand.isExpired
                            ? 'KP kedaluwarsa.'
                            : cand.isPickedUp
                              ? 'KP sudah diambil.'
                              : 'KP belum tersedia di administrasi.'}{' '}
                          Dokumen lain tetap bisa dipilih.
                        </p>
                      )}
                      {documents.length > 1 && !documents.includes('Badge') && (
                        <label className="block">
                          Acuan kedaluwarsa
                          <Select
                            required
                            value={expiryDocument}
                            onChange={(e) =>
                              changeRow(cand, { reference: e.target.value })
                            }
                          >
                            <option value="">Pilih dokumen acuan</option>
                            {documents.map((d) => (
                              <option key={d}>{d}</option>
                            ))}
                          </Select>
                        </label>
                      )}
                      {expiryDocument && (
                        <label className="block">
                          Tanggal kedaluwarsa {expiryDocument}
                          <Input
                            type="date"
                            required
                            readOnly={expiryDocument === 'KP'}
                            value={expiredAt}
                            onChange={(e) =>
                              changeRow(cand, {
                                dates: {
                                  ...draft.dates,
                                  [expiryDocument]: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      )}
                      {documents.includes('KP') && (
                        <p>
                          KP {cand.permitNumber} • Berlaku sampai{' '}
                          {formatDateId(cand.expiredAt)}
                        </p>
                      )}
                    </fieldset>
                  )
                })}
                <label className="block text-sm font-semibold">
                  Tanggal pengambilan
                  <Input
                    type="date"
                    required
                    max={getTodayWibString()}
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                  />
                </label>
                <div>
                  <Label htmlFor="driver" required>
                    Nama bus driver
                  </Label>
                  <Input
                    id="driver"
                    required
                    autoComplete="off"
                    value={recipientName}
                    placeholder="Cari karyawan atau ketik nama pengambil"
                    onFocus={() => setShowDrivers(true)}
                    onChange={(e) => changeDriver(e.target.value)}
                  />
                  {showDrivers &&
                    recipientName.trim() &&
                    drivers.length > 0 && (
                      <div className="max-h-36 overflow-auto border rounded-md divide-y">
                        {drivers.slice(0, 30).map((emp) => (
                          <button
                            key={emp.id}
                            className="block w-full p-2 text-left text-xs hover:bg-blue-50"
                            type="button"
                            onClick={() => selectDriver(emp)}
                          >
                            {emp.full_name} • {emp.rig?.rig_name || '—'} • Badge{' '}
                            {emp.badge_number || emp.hr_metadata?.badge || '—'}
                          </button>
                        ))}
                      </div>
                    )}
                  <p className="mt-1 text-xs text-slate-500">
                    {driverId
                      ? 'Identitas dari data karyawan.'
                      : 'Untuk pengambil di luar daftar, KTP dan nomor badge boleh kosong.'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label>
                    KTP bus driver
                    <Input
                      inputMode="numeric"
                      pattern="[0-9]{16}"
                      maxLength={16}
                      placeholder="16 digit"
                      value={recipientKtp}
                      onChange={(e) =>
                        setRecipientKtp(e.target.value.replace(/\D/g, ''))
                      }
                    />
                  </label>
                  <label>
                    Nomor badge bus driver
                    <Input
                      value={recipientBadge}
                      onChange={(e) => setRecipientBadge(e.target.value)}
                    />
                  </label>
                </div>
                <div>
                  <Label htmlFor="handover_notes">Catatan (Opsional)</Label>
                  <Textarea
                    id="handover_notes"
                    placeholder="Catatan tambahan"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="min-h-[60px]"
                  />
                </div>

                <p className="text-sm font-semibold">
                  Foto bus driver sebagai bukti pengambilan *
                </p>
                <HandoverPhotoInput
                  value={photoDataUrl}
                  onChange={(dataUrl) => setPhotoDataUrl(dataUrl)}
                  disabled={submitting}
                />

                {feedback?.type === 'error' && (
                  <p role="alert" className="text-sm text-red-700">
                    {feedback.message}
                  </p>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={
                    submitting ||
                    selectedCandidates.length === 0 ||
                    !recipientName.trim() ||
                    !photoDataUrl
                  }
                >
                  {submitting
                    ? 'Menyimpan...'
                    : `Simpan Serah Terima (${selectedCandidates.length} Karyawan)`}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: MONITORING KP MENUNGGU PENJEMPUTAN */}
      {activeTab === 'menunggu' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>
                Monitoring KP Tersedia / Menunggu Penjemputan
              </CardTitle>
            </div>
            {canWriteOperational && (
              <Button size="sm" onClick={() => switchTab('baru')}>
                Catat Pengambilan
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {waitingCards.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Seluruh Kartu Pengemudi yang tersedia telah dijemput.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                      <th className="py-3 px-4">Nama Karyawan</th>
                      <th className="py-3 px-4">Rig</th>
                      <th className="py-3 px-4">No. Permit</th>
                      <th className="py-3 px-4">Tgl KP Tersedia</th>
                      <th className="py-3 px-4">Lama Menunggu</th>
                      <th className="py-3 px-4">Status Penjemputan</th>
                      <th className="py-3 px-4">Status Masa Berlaku</th>
                      {canWriteOperational && (
                        <th className="py-3 px-4 text-right">Aksi</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {waitingCards.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {card.employee?.full_name}
                        </td>
                        <td className="py-3 px-4 font-medium text-blue-700">
                          {card.rig?.rig_name}
                        </td>
                        <td className="py-3 px-4 font-bold tabular-nums">
                          {card.permit_number}
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          {formatDateId(card.received_at)}
                        </td>
                        <td className="py-3 px-4 font-semibold tabular-nums">
                          {card.pickupMeta.waitingDays} Hari
                        </td>
                        <td className="py-3 px-4">
                          <Badge className={card.pickupMeta.badgeClass}>
                            {card.pickupMeta.label}
                          </Badge>
                        </td>
                        <td className="py-3 px-4">
                          <Badge className={card.expiryMeta.badgeClass}>
                            {card.expiryMeta.label}
                          </Badge>
                        </td>
                        {canWriteOperational && (
                          <td className="py-3 px-4 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={card.expiryMeta.code === 'expired'}
                              onClick={() => {
                                const targetKey = card.employee_id
                                  ? `emp:${card.employee_id}`
                                  : `card:${card.id}`
                                setSelectedKeys([targetKey])
                                setDrafts({
                                  [targetKey]: { documents: ['KP'] },
                                })
                                switchTab('baru')
                              }}
                            >
                              Serahkan KP
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modal Detail Transaksi & Preview Tanda Tangan */}
      <Modal
        open={Boolean(detailTx)}
        onClose={() => setDetailTx(null)}
        title="Detail Buku Serah Terima Dokumen"
        description={
          detailTx
            ? 'Pengambilan ' +
              pickupOf(detailTx) +
              ' • ' +
              detailTx.transaction_number
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {detailTx && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-4">
              <div>
                <span className="text-slate-500 block">Nama bus driver</span>
                <strong className="text-slate-900 text-sm">
                  {detailTx.recipient_name}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Identitas Penerima</span>
                <strong className="text-slate-900">
                  {detailTx.recipient_identifier || '-'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Petugas Penyerah</span>
                <strong className="text-slate-900">
                  {detailTx.handed_over_by_name || 'Admin KP'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Status</span>
                <strong className="text-slate-900">
                  {detailTx.status === 'completed' ? 'Selesai' : 'Dibatalkan'}
                </strong>
              </div>
            </div>

            <div>
              <p className="font-semibold text-slate-800 mb-2">
                Dokumen untuk {detailTx.items?.length || 0} karyawan
              </p>
              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {['BMS', 'Dokumen', 'Nama karyawan', 'Kedaluwarsa'].map(
                        (h) => (
                          <th key={h} className="px-4 py-2">
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {(detailTx.items || []).map((item, i) => (
                      <tr key={i}>
                        <BookCells item={item} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {detailTx.notes && <p className="mt-2">{detailTx.notes}</p>}
            </div>

            {/* Foto bus driver */}
            <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
              <p className="font-semibold text-slate-900">Foto bus driver</p>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                {detailTx.photo_url || detailTx.signature_data_url ? (
                  <img
                    src={detailTx.photo_url || detailTx.signature_data_url}
                    alt="Foto bus driver"
                    className="max-h-64 mx-auto rounded-md object-contain bg-white"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400 py-6 block">
                    Foto tidak tersedia
                  </span>
                )}
              </div>
            </div>

            {detailTx.cancellation_reason && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                <AlertOctagon className="h-4 w-4 inline mr-1.5" />
                <strong>Alasan Pembatalan:</strong>{' '}
                {detailTx.cancellation_reason}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => printBook(detailTx)}>
                <Printer className="h-4 w-4" />
                Cetak / Simpan PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Pembatalan Transaksi */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Batalkan Serah Terima — ${cancelTarget?.recipient_name || ''}`}
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <p className="text-sm">
            Pembatalan berlaku untuk seluruh transaksi{' '}
            {cancelTarget?.transaction_number} ({cancelTarget?.items?.length}{' '}
            karyawan).
          </p>
          {cancelError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {cancelError}
            </div>
          )}
          <div>
            <Label htmlFor="cancel_reason" required>
              Alasan Pembatalan
            </Label>
            <Textarea
              id="cancel_reason"
              placeholder="Tuliskan alasan pembatalan..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelTarget(null)}
            >
              Tutup
            </Button>
            <Button type="submit" variant="destructive">
              Batalkan Serah Terima
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
