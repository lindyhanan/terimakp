import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CreditCard,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  CalendarClock,
  Hourglass,
  PlusCircle,
  ArrowRight,
  Building2,
  RotateCcw,
  FileCheck2,
  BarChart3,
} from 'lucide-react'
import {
  fetchKpCards,
  fetchRigs,
  fetchHandoverTransactions,
  resetSandboxData,
} from '../../api/kpRepository'
import { useAuth } from '../../context/AuthContext'
import {
  formatDateId,
  formatDateTimeId,
  getExpiryStatusMeta,
  getPickupStatusMeta,
} from '../../lib/formatters'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Modal'

export function Dashboard() {
  const { canWriteOperational, isSupabaseConfigured } = useAuth()
  const [cards, setCards] = useState([])
  const [rigs, setRigs] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function refreshData() {
    setLoading(true)
    setError('')
    try {
      const [cardsData, rigsData, txData] = await Promise.all([
        fetchKpCards(),
        fetchRigs(),
        fetchHandoverTransactions(),
      ])
      setCards(cardsData)
      setRigs(rigsData)
      setTransactions(txData)
    } catch (err) {
      setError(err.message || 'Gagal memuat data dashboard.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let ignore = false
    Promise.all([fetchKpCards(), fetchRigs(), fetchHandoverTransactions()])
      .then(([cardsData, rigsData, txData]) => {
        if (!ignore) {
          setCards(cardsData)
          setRigs(rigsData)
          setTransactions(txData)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err.message || 'Gagal memuat data dashboard.')
          setLoading(false)
        }
      })
    return () => {
      ignore = true
    }
  }, [])

  // Hanya kartu berstatus current yang dihitung pada statistik operasional aktif
  const currentCards = useMemo(
    () => cards.filter((c) => c.lifecycle_status === 'current'),
    [cards]
  )

  const stats = useMemo(() => {
    let waitingPickup = 0
    let pickedUp = 0
    let expiringSoon = 0
    let expiredToday = 0
    let alreadyExpired = 0
    let overduePickup = 0

    for (const card of currentCards) {
      const expiry = getExpiryStatusMeta(card.expired_at)
      const pickup = getPickupStatusMeta(card)

      if (pickup.code === 'picked_up') {
        pickedUp += 1
      } else if (card.received_at) {
        waitingPickup += 1
        if (pickup.code === 'overdue') {
          overduePickup += 1
        }
      }

      if (expiry.code === 'expired') {
        alreadyExpired += 1
      } else if (expiry.code === 'last_day') {
        expiredToday += 1
      } else if (['urgent', 'warning', 'notice'].includes(expiry.code)) {
        expiringSoon += 1
      }
    }

    return {
      totalCurrent: currentCards.length,
      waitingPickup,
      pickedUp,
      expiringSoon,
      expiredToday,
      alreadyExpired,
      overduePickup,
    }
  }, [currentCards])

  // Data Grafik Transaksi Serah Terima per Bulan (6 Bulan Terakhir)
  const monthlyChartData = useMemo(() => {
    const months = []
    const now = new Date()
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const label = new Intl.DateTimeFormat('id-ID', {
        month: 'short',
        year: '2-digit',
      }).format(d)
      months.push({ key, label, txCount: 0, cardCount: 0 })
    }

    for (const tx of transactions) {
      if (tx.status !== 'completed' || !tx.handed_over_at) continue
      const key = tx.handed_over_at.slice(0, 7)
      const bucket = months.find((m) => m.key === key)
      if (bucket) {
        bucket.txCount += 1
        bucket.cardCount += (tx.items || []).length || 1
      }
    }

    const maxVal = Math.max(1, ...months.map((m) => m.cardCount))
    return months.map((m) => ({
      ...m,
      heightPct: Math.round((m.cardCount / maxVal) * 100),
    }))
  }, [transactions])

  const attentionCards = useMemo(() => {
    return currentCards
      .map((card) => ({
        ...card,
        expiryMeta: getExpiryStatusMeta(card.expired_at),
        pickupMeta: getPickupStatusMeta(card),
      }))
      .filter(
        (c) =>
          c.expiryMeta.daysRemaining !== null &&
          (c.expiryMeta.daysRemaining <= 30 || c.pickupMeta.code === 'overdue')
      )
      .sort((a, b) => (a.expiryMeta.daysRemaining ?? 999) - (b.expiryMeta.daysRemaining ?? 999))
      .slice(0, 6)
  }, [currentCards])

  function handleResetSimulation() {
    resetSandboxData()
    refreshData()
  }

  if (loading) {
    return (
      <div className="py-16 text-center space-y-2">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
        <p className="text-xs text-slate-500">Memuat ringkasan operasional KP...</p>
      </div>
    )
  }

  const summaryItems = [
    {
      title: 'KP Aktif',
      value: stats.totalCurrent,
      icon: CreditCard,
      color: 'text-blue-600 bg-blue-50 border-blue-100',
      onClick: () => navigate('/kp'),
    },
    {
      title: 'Belum Dijemput',
      value: stats.waitingPickup,
      icon: Clock,
      color: 'text-sky-600 bg-sky-50 border-sky-100',
      onClick: () => navigate('/serah-terima?tab=menunggu'),
    },
    {
      title: 'Sudah Diserahkan',
      value: stats.pickedUp,
      icon: CheckCircle2,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-100',
      onClick: () => navigate('/serah-terima?tab=daftar'),
    },
    {
      title: 'Akan Expired (≤ 30 Hari)',
      value: stats.expiringSoon,
      icon: CalendarClock,
      color: 'text-amber-600 bg-amber-50 border-amber-100',
      onClick: () => navigate('/tanggal-kartu?tab=segera'),
    },
    {
      title: 'Expired Hari Ini',
      value: stats.expiredToday,
      icon: AlertTriangle,
      color: 'text-rose-600 bg-rose-50 border-rose-100',
      onClick: () => navigate('/tanggal-kartu?tab=expired'),
    },
    {
      title: 'Sudah Expired',
      value: stats.alreadyExpired,
      icon: AlertOctagon,
      color: 'text-red-600 bg-red-50 border-red-200',
      onClick: () => navigate('/tanggal-kartu?tab=expired'),
    },
    {
      title: 'Terlambat Dijemput (> 5 Hari)',
      value: stats.overduePickup,
      icon: Hourglass,
      color: 'text-orange-600 bg-orange-50 border-orange-100',
      onClick: () => navigate('/serah-terima?tab=menunggu'),
    },
  ]

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Dashboard</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWriteOperational && (
            <>
              <Button size="sm" onClick={() => navigate('/kp?action=tambah')}>
                <PlusCircle className="h-4 w-4" />
                Tambah KP
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate('/serah-terima?tab=baru')}
              >
                <FileCheck2 className="h-4 w-4 text-blue-600" />
                Serah Terima KP
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate('/tanggal-kartu?tab=expired')}
          >
            Lihat KP Expired
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate('/laporan')}
          >
            Lihat Laporan
          </Button>
          {!isSupabaseConfigured && (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleResetSimulation}
              title="Kembalikan data simulasi awal"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Data Uji
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* 7 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryItems.map((item) => {
          const Icon = item.icon
          return (
            <Card
              key={item.title}
              onClick={item.onClick}
              className="cursor-pointer hover:border-blue-300 hover:shadow-sm transition-all"
            >
              <CardContent className="p-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">{item.title}</p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                    {item.value}
                  </p>
                </div>
                <div
                  className={`h-10 w-10 rounded-lg border flex items-center justify-center shrink-0 ${item.color}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Baris Grafik: Grafik Serah Terima per Bulan & Grafik Jumlah KP Berdasarkan Rig */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              Serah Terima per Bulan
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-48 flex items-end justify-between gap-3 pt-6 px-2 border-b border-slate-200">
              {monthlyChartData.map((m) => (
                <div
                  key={m.key}
                  className="flex-1 flex flex-col items-center gap-2"
                >
                  <span className="text-[11px] font-bold text-blue-700 tabular-nums">
                    {m.cardCount} KP
                  </span>
                  <div className="w-full max-w-[44px] h-32 bg-slate-100 rounded-t-lg flex items-end overflow-hidden">
                    <div
                      className="w-full bg-blue-600 rounded-t-lg transition-all"
                      style={{
                        height: `${m.cardCount > 0 ? Math.max(m.heightPct, 16) : 4}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-between gap-3 pt-2 px-2 text-[11px] font-medium text-slate-600">
              {monthlyChartData.map((m) => (
                <div key={m.key} className="flex-1 text-center">
                  {m.label}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Distribusi KP per Rig</CardTitle>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/master/rig')}
            >
              Kelola Rig
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {rigs.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                Belum ada data Rig terdaftar.
              </p>
            ) : (
              rigs.map((rig) => {
                const count = rig.active_kp_count || 0
                const pct =
                  stats.totalCurrent > 0
                    ? Math.round((count / stats.totalCurrent) * 100)
                    : 0
                return (
                  <div
                    key={rig.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/60 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 font-semibold text-slate-800">
                        <Building2 className="h-3.5 w-3.5 text-blue-600" />
                        <span>{rig.rig_code}</span>
                        <span className="font-normal text-slate-500 truncate max-w-[180px]">
                          ({rig.rig_name})
                        </span>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {count} KP ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600 transition-all"
                        style={{ width: `${Math.max(pct, count > 0 ? 8 : 0)}%` }}
                      />
                    </div>
                  </div>
                )
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Baris Tabel: Daftar KP Membutuhkan Perhatian & Riwayat Transaksi Terbaru */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Perlu Perhatian</CardTitle>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/tanggal-kartu')}>
              Tanggal Kartu
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {attentionCards.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Tidak ada Kartu Pengemudi yang membutuhkan perhatian mendesak saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                      <th className="py-3 px-4">Karyawan & Rig</th>
                      <th className="py-3 px-4">No. Permit</th>
                      <th className="py-3 px-4">Tgl Expired</th>
                      <th className="py-3 px-4">Status Masa Berlaku</th>
                      <th className="py-3 px-4">Status Penjemputan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attentionCards.map((card) => (
                      <tr key={card.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">
                            {card.employee?.full_name || '-'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {card.rig?.rig_code} — {card.rig?.rig_name}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-medium tabular-nums text-slate-800">
                          {card.permit_number}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700">
                          {formatDateId(card.expired_at)}
                          <span className="block text-[11px] text-slate-400">
                            {card.expiryMeta.daysRemaining < 0
                              ? `Lewat ${Math.abs(card.expiryMeta.daysRemaining)} hari`
                              : card.expiryMeta.daysRemaining === 0
                              ? 'Hari ini'
                              : `Sisa ${card.expiryMeta.daysRemaining} hari`}
                          </span>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Riwayat Transaksi Serah Terima Terbaru */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Transaksi Terbaru</CardTitle>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/serah-terima')}
            >
              Semua
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {transactions.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                Belum ada riwayat transaksi serah terima.
              </p>
            ) : (
              transactions.slice(0, 5).map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 truncate">
                      Penerima: {tx.recipient_name}
                    </p>
                    <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] shrink-0">
                      {(tx.items || []).length} KP
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {formatDateTimeId(tx.handed_over_at)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
