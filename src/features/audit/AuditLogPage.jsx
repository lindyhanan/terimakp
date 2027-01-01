import { useEffect, useMemo, useState } from 'react'
import { History, Search, Eye } from 'lucide-react'
import { fetchAuditLogs } from '../../api/kpRepository'
import { formatDateTimeId } from '../../lib/formatters'
import {
  Card,
  CardContent,
  CardHeader,
} from '../../components/ui/Card'
import { Input, Select } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

const ACTION_LABELS = {
  KP_CREATED: 'Tambah KP',
  KP_UPDATED: 'Ubah Data KP',
  KP_ARCHIVED: 'Arsip KP',
  KP_REPLACED: 'Perpanjangan KP',
  HANDOVER_COMPLETED: 'Serah Terima KP',
  HANDOVER_CANCELLED: 'Pembatalan Serah Terima',
  USER_ACCESS_CHANGED: 'Perubahan Akses',
  SETTING_UPDATED: 'Pengaturan Sistem',
  BACKUP_RESTORED: 'Pemulihan Data',
}

const ENTITY_LABELS = {
  kp_cards: 'Kartu Pengemudi',
  handover_transactions: 'Serah Terima KP',
  profiles: 'Akun Pengguna',
  app_settings: 'Pengaturan Sistem',
  employees: 'Data Karyawan',
  rigs: 'Data Rig',
}

const ACTION_BADGES = {
  KP_CREATED: 'bg-blue-50 text-blue-700 border-blue-200',
  KP_UPDATED: 'bg-amber-50 text-amber-700 border-amber-200',
  KP_ARCHIVED: 'bg-slate-100 text-slate-700 border-slate-300',
  KP_REPLACED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  HANDOVER_COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  HANDOVER_CANCELLED: 'bg-red-50 text-red-700 border-red-200',
  USER_ACCESS_CHANGED: 'bg-purple-50 text-purple-700 border-purple-200',
  SETTING_UPDATED: 'bg-sky-50 text-sky-700 border-sky-200',
  BACKUP_RESTORED: 'bg-orange-100 text-orange-800 border-orange-300',
}

export function AuditLogPage() {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [actionFilter, setActionFilter] = useState('all')
  const [selectedLog, setSelectedLog] = useState(null)

  useEffect(() => {
    let ignore = false
    fetchAuditLogs()
      .then((data) => {
        if (!ignore) {
          setLogs(data)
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

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase()
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false
      if (!q) return true
      return (
        (log.summary || '').toLowerCase().includes(q) ||
        (log.actor_name || '').toLowerCase().includes(q) ||
        (log.entity_name || '').toLowerCase().includes(q) ||
        (log.reason || '').toLowerCase().includes(q)
      )
    })
  }, [logs, search, actionFilter])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Riwayat Aktivitas
          </h2>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <Input
                placeholder="Cari ringkasan aktivitas, pelaku, atau alasan..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="w-full sm:w-56">
              <Select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              >
                <option value="all">Semua Aktivitas</option>
                <option value="KP_CREATED">Tambah KP</option>
                <option value="KP_UPDATED">Ubah Data KP</option>
                <option value="KP_ARCHIVED">Arsip KP</option>
                <option value="KP_REPLACED">Perpanjangan KP</option>
                <option value="HANDOVER_COMPLETED">Serah Terima KP</option>
                <option value="HANDOVER_CANCELLED">
                  Pembatalan Serah Terima
                </option>
                <option value="USER_ACCESS_CHANGED">Perubahan Akses</option>
                <option value="SETTING_UPDATED">Pengaturan Sistem</option>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Memuat riwayat aktivitas...
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <History className="mx-auto h-8 w-8 text-slate-300" />
              <p className="text-xs text-slate-500">
                Tidak ada riwayat aktivitas.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Waktu (WIB)</th>
                    <th className="py-3 px-4">Pengguna</th>
                    <th className="py-3 px-4">Aktivitas</th>
                    <th className="py-3 px-4">Keterangan</th>
                    <th className="py-3 px-4 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTimeId(log.created_at)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">
                          {log.actor_name || 'Petugas'}
                        </p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {log.actor_role?.replace('_', ' ') || 'Admin'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          className={
                            ACTION_BADGES[log.action] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }
                        >
                          {ACTION_LABELS[log.action] || log.action}
                        </Badge>
                        {log.entity_name && (
                          <span className="block text-[11px] text-slate-500 mt-1">
                            {ENTITY_LABELS[log.entity_name] || log.entity_name}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800">{log.summary}</p>
                        {log.reason && (
                          <p className="text-[11px] text-amber-700 mt-0.5">
                            Alasan: {log.reason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedLog(log)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Detail
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Detail Aktivitas */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Detail Aktivitas — ${
          ACTION_LABELS[selectedLog?.action] || selectedLog?.action || ''
        }`}
        description={formatDateTimeId(selectedLog?.created_at)}
        maxWidth="max-w-2xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
              <div>
                <span className="text-slate-500">Pengguna:</span>{' '}
                <strong className="text-slate-900">{selectedLog.actor_name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Modul:</span>{' '}
                <strong className="text-slate-900">
                  {ENTITY_LABELS[selectedLog.entity_name] ||
                    selectedLog.entity_name}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Ringkasan:</span>{' '}
                <strong className="text-slate-900">{selectedLog.summary}</strong>
              </div>
              {selectedLog.reason && (
                <div className="text-amber-800">
                  <span className="font-medium">Alasan:</span> {selectedLog.reason}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                <p className="font-semibold text-slate-700 mb-2">
                  Data Sebelumnya
                </p>
                <pre className="text-[11px] text-slate-600 overflow-x-auto whitespace-pre-wrap">
                  {selectedLog.old_data
                    ? JSON.stringify(selectedLog.old_data, null, 2)
                    : '-'}
                </pre>
              </div>

              <div className="rounded-lg border border-blue-200 p-3 bg-blue-50/30">
                <p className="font-semibold text-blue-900 mb-2">
                  Data Terbaru
                </p>
                <pre className="text-[11px] text-slate-800 overflow-x-auto whitespace-pre-wrap">
                  {selectedLog.new_data
                    ? JSON.stringify(selectedLog.new_data, null, 2)
                    : '-'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
