import { useEffect, useMemo, useState } from 'react'
import {
  FileSpreadsheet,
  Printer,
  Download,
  Filter,
  RotateCcw,
} from 'lucide-react'
import {
  fetchKpCards,
  fetchRigs,
  fetchHandoverTransactions,
  fetchRenewalCases,
} from '../../api/kpRepository'
import {
  formatDateId,
  formatDateTimeId,
  getExpiryStatusMeta,
  getPickupStatusMeta,
} from '../../lib/formatters'
import {
  exportRowsToExcelCsv,
  printReportTablePdf,
  printHandoverReceiptPdf,
} from '../../lib/exportUtils'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Input, Label, Select } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Modal'

const REPORT_TYPES = [
  { id: 'handover_all', label: 'Transaksi Serah Terima KP' },
  { id: 'kp_unpicked', label: 'KP Belum Dijemput' },
  { id: 'kp_expiring', label: 'KP Akan Expired (≤ 30 Hari)' },
  { id: 'kp_expired', label: 'KP Sudah Expired' },
  { id: 'kp_by_rig', label: 'Rekap KP per Rig' },
  { id: 'kp_renewal', label: 'Tindak Lanjut Perpanjangan' },
]

export function ReportsPage() {
  const [reportType, setReportType] = useState('handover_all')
  const [rigFilter, setRigFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const [cards, setCards] = useState([])
  const [rigs, setRigs] = useState([])
  const [transactions, setTransactions] = useState([])
  const [renewals, setRenewals] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let ignore = false
    Promise.all([
      fetchKpCards(),
      fetchRigs(),
      fetchHandoverTransactions(),
      fetchRenewalCases(),
    ])
      .then(([cardsData, rigsData, txData, renData]) => {
        if (!ignore) {
          setCards(cardsData)
          setRigs(rigsData)
          setTransactions(txData)
          setRenewals(renData)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!ignore) setLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [])

  const enrichedCards = useMemo(() => {
    return cards
      .filter((c) => c.lifecycle_status === 'current')
      .map((c) => ({
        ...c,
        expiryMeta: getExpiryStatusMeta(c.expired_at),
        pickupMeta: getPickupStatusMeta(c),
      }))
  }, [cards])

  const reportData = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    if (reportType === 'handover_all') {
      const rows = []
      for (const tx of transactions) {
        const txDate = tx.handed_over_at ? tx.handed_over_at.slice(0, 10) : ''
        if (startDate && txDate < startDate) continue
        if (endDate && txDate > endDate) continue

        for (const item of tx.items || []) {
          if (rigFilter !== 'all') {
            const matchedRig = rigs.find((r) => r.id === rigFilter)
            if (matchedRig && item.rig_code !== matchedRig.rig_code) continue
          }
          if (
            q &&
            !tx.recipient_name.toLowerCase().includes(q) &&
            !(tx.recipient_identifier || '').toLowerCase().includes(q) &&
            !(item.permit_number || '').toLowerCase().includes(q) &&
            !(item.employee_name || '').toLowerCase().includes(q)
          ) {
            continue
          }

          rows.push({
            tx,
            handed_over_at: formatDateTimeId(tx.handed_over_at),
            permit_number: item.permit_number,
            employee_name: item.employee_name,
            rig_code: item.rig_code,
            recipient_name: tx.recipient_name,
            handed_over_by_name: tx.handed_over_by_name || 'Admin KP',
            status: tx.status === 'completed' ? 'Selesai' : 'Dibatalkan',
          })
        }
      }
      return {
        title: 'Laporan Serah Terima Kartu Pengemudi PHR',
        columns: [
          { header: 'Waktu Serah Terima', accessor: 'handed_over_at' },
          { header: 'No. Permit KP', accessor: 'permit_number' },
          { header: 'Nama Karyawan', accessor: 'employee_name' },
          { header: 'Rig', accessor: 'rig_code' },
          { header: 'Penerima', accessor: 'recipient_name' },
          { header: 'Petugas Penyerah', accessor: 'handed_over_by_name' },
          { header: 'Status', accessor: 'status' },
        ],
        rows,
      }
    }

    if (reportType === 'kp_renewal') {
      const rows = renewals
        .filter((rc) => {
          if (rigFilter !== 'all' && rc.card?.rig_id !== rigFilter) return false
          if (!q) return true
          return (
            (rc.card?.employee?.full_name || '').toLowerCase().includes(q) ||
            (rc.card?.permit_number || '').toLowerCase().includes(q)
          )
        })
        .map((rc) => ({
          employee_name: rc.card?.employee?.full_name || '-',
          rig_code: rc.card?.rig?.rig_code || '-',
          old_permit: rc.card?.permit_number || '-',
          old_expired: formatDateId(rc.card?.expired_at),
          status: rc.status,
          new_permit: rc.replacement
            ? rc.replacement.permit_number
            : 'Belum terbit',
          notes: rc.notes || '-',
        }))

      return {
        title: 'Laporan Tindak Lanjut & Perpanjangan Kartu Pengemudi',
        columns: [
          { header: 'Nama Karyawan', accessor: 'employee_name' },
          { header: 'Rig', accessor: 'rig_code' },
          { header: 'Kartu Lama', accessor: 'old_permit' },
          { header: 'Tgl Expired Lama', accessor: 'old_expired' },
          { header: 'Status Proses', accessor: 'status' },
          { header: 'Kartu Pengganti', accessor: 'new_permit' },
          { header: 'Catatan', accessor: 'notes' },
        ],
        rows,
      }
    }

    // Laporan Berbasis Daftar KP (Belum Dijemput, Hampir Expired, Sudah Expired, Per Rig)
    const filtered = enrichedCards
      .filter((c) => {
        if (rigFilter !== 'all' && c.rig_id !== rigFilter) return false
        if (startDate && c.expired_at < startDate) return false
        if (endDate && c.expired_at > endDate) return false

        const d = c.expiryMeta.daysRemaining ?? 999
        if (reportType === 'kp_unpicked' && c.pickupMeta.code === 'picked_up') {
          return false
        }
        if (reportType === 'kp_expiring' && !(d >= 0 && d <= 30)) {
          return false
        }
        if (reportType === 'kp_expired' && !(d < 0)) {
          return false
        }

        if (!q) return true
        return (
          (c.employee?.full_name || '').toLowerCase().includes(q) ||
          (c.permit_number || '').toLowerCase().includes(q) ||
          (c.rig?.rig_code || '').toLowerCase().includes(q)
        )
      })
      .map((c) => ({
        permit_number: c.permit_number,
        employee_name: c.employee?.full_name || '-',
        rig_code: `${c.rig?.rig_code || ''} — ${c.rig?.rig_name || ''}`,
        expired_at: formatDateId(c.expired_at),
        days_remaining:
          c.expiryMeta.daysRemaining < 0
            ? `Lewat ${Math.abs(c.expiryMeta.daysRemaining)} hari`
            : `${c.expiryMeta.daysRemaining} hari`,
        expiry_status: c.expiryMeta.label,
        pickup_status: c.pickupMeta.label,
        recipient_name: c.recipient_name || '-',
      }))

    const titleMap = {
      kp_unpicked: 'Laporan Kartu Pengemudi Belum Dijemput',
      kp_expiring: 'Laporan Kartu Pengemudi Hampir Expired (<= 30 Hari)',
      kp_expired: 'Laporan Kartu Pengemudi Sudah Expired',
      kp_by_rig: 'Laporan Rekapitulasi Kartu Pengemudi Berdasarkan Rig',
    }

    return {
      title: titleMap[reportType] || 'Laporan Kartu Pengemudi',
      columns: [
        { header: 'No. Permit KP', accessor: 'permit_number' },
        { header: 'Nama Karyawan', accessor: 'employee_name' },
        { header: 'Rig', accessor: 'rig_code' },
        { header: 'Tgl Expired', accessor: 'expired_at' },
        { header: 'Sisa Hari', accessor: 'days_remaining' },
        { header: 'Status Masa Berlaku', accessor: 'expiry_status' },
        { header: 'Status Penjemputan', accessor: 'pickup_status' },
        { header: 'Penerima Terakhir', accessor: 'recipient_name' },
      ],
      rows: filtered,
    }
  }, [
    reportType,
    rigFilter,
    searchQuery,
    startDate,
    endDate,
    transactions,
    renewals,
    enrichedCards,
    rigs,
  ])

  function handleExportExcel() {
    exportRowsToExcelCsv(
      `Laporan_${reportType}_${new Date().toISOString().slice(0, 10)}`,
      reportData.columns,
      reportData.rows
    )
  }

  function handleExportPdf() {
    printReportTablePdf(
      reportData.title,
      `Filter Rig: ${rigFilter === 'all' ? 'Semua Rig' : rigFilter}`,
      reportData.columns,
      reportData.rows
    )
  }

  function handleResetFilters() {
    setRigFilter('all')
    setSearchQuery('')
    setStartDate('')
    setEndDate('')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Laporan & Ekspor Data
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportExcel}
            disabled={reportData.rows.length === 0}
          >
            <Download className="h-4 w-4 text-emerald-600" />
            Ekspor Excel (.csv / .xlsx)
          </Button>
          <Button
            size="sm"
            onClick={handleExportPdf}
            disabled={reportData.rows.length === 0}
          >
            <Printer className="h-4 w-4" />
            Cetak / Simpan PDF
          </Button>
        </div>
      </div>

      {/* Panel Filter Laporan */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Filter className="h-4 w-4 text-blue-600" />
            Filter & Jenis Laporan
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2">
              <Label>Jenis Laporan</Label>
              <Select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
              >
                {REPORT_TYPES.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Filter Rig</Label>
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

            <div>
              <Label>Dari Tanggal</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            <div>
              <Label>Sampai Tanggal</Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="w-full sm:max-w-md">
              <Input
                placeholder="Cari nama karyawan, nomor permit, atau nama bus driver..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <Button size="sm" variant="ghost" onClick={handleResetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Preview Laporan */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>{reportData.title}</CardTitle>
          </div>
          <Badge className="bg-blue-50 text-blue-700 border-blue-200">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {reportData.rows.length} Data
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Menyiapkan data laporan...
            </div>
          ) : reportData.rows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Tidak ada data laporan yang sesuai dengan filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                    {reportData.columns.map((col) => (
                      <th key={col.header} className="py-3 px-4">
                        {col.header}
                      </th>
                    ))}
                    {reportType === 'handover_all' && (
                      <th className="py-3 px-4 text-right">Bukti Satuan</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/80">
                      {reportData.columns.map((col) => (
                        <td key={col.header} className="py-2.5 px-4 text-slate-800">
                          {typeof col.accessor === 'function'
                            ? col.accessor(row)
                            : row[col.accessor]}
                        </td>
                      ))}
                      {reportType === 'handover_all' && (
                        <td className="py-2.5 px-4 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => printHandoverReceiptPdf(row.tx)}
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Cetak Bukti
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
    </div>
  )
}
