import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  CheckCheck,
  AlertOctagon,
  AlertTriangle,
  Clock,
  ExternalLink,
} from 'lucide-react'
import {
  fetchActiveNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '../../api/kpRepository'
import { Button } from '../ui/Button'
import { Badge } from '../ui/Modal'

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const [notifications, setNotifications] = useState([])
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    let ignore = false
    fetchActiveNotifications()
      .then((list) => {
        if (!ignore) setNotifications(list)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [location.pathname, location.search, open])

  const unreadCount = notifications.filter((n) => !n.is_read).length
  const displayed = notifications.filter((n) =>
    filter === 'unread' ? !n.is_read : true
  )

  function handleOpenNotification(notif) {
    markNotificationAsRead(notif.deduplication_key)
    setNotifications((prev) =>
      prev.map((n) =>
        n.deduplication_key === notif.deduplication_key
          ? { ...n, is_read: true }
          : n
      )
    )
    setOpen(false)
    if (notif.notification_type === 'pickup_overdue') {
      navigate('/serah-terima?tab=menunggu')
    } else {
      navigate('/tanggal-kartu?tab=semua')
    }
  }

  function handleMarkAllRead() {
    const keys = notifications.map((n) => n.deduplication_key)
    markAllNotificationsAsRead(keys)
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
  }

  function getPriorityBadge(priority) {
    if (priority === 'critical') {
      return (
        <Badge className="bg-red-600 text-white border-red-600 text-[10px]">
          <AlertOctagon className="h-3 w-3" />
          Kritis
        </Badge>
      )
    }
    if (priority === 'high') {
      return (
        <Badge className="bg-orange-100 text-orange-800 border-orange-300 text-[10px]">
          <AlertTriangle className="h-3 w-3" />
          Tinggi
        </Badge>
      )
    }
    return (
      <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-[10px]">
        <Clock className="h-3 w-3" />
        Perhatian
      </Badge>
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        aria-label="Pusat Notifikasi"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 mt-2 z-50 w-88 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">Notifikasi</h4>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Tandai Dibaca
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-2 bg-slate-50/70">
              <Button
                size="sm"
                variant={filter === 'all' ? 'default' : 'ghost'}
                onClick={() => setFilter('all')}
                className="h-7 text-xs px-2.5"
              >
                Semua ({notifications.length})
              </Button>
              <Button
                size="sm"
                variant={filter === 'unread' ? 'default' : 'ghost'}
                onClick={() => setFilter('unread')}
                className="h-7 text-xs px-2.5"
              >
                Belum Dibaca ({unreadCount})
              </Button>
            </div>

            <div className="max-h-88 overflow-y-auto divide-y divide-slate-100">
              {displayed.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Tidak ada pemberitahuan pada filter ini.
                </div>
              ) : (
                displayed.map((notif) => (
                  <div
                    key={notif.deduplication_key}
                    onClick={() => handleOpenNotification(notif)}
                    className={`p-3.5 cursor-pointer transition-colors hover:bg-slate-50 ${
                      !notif.is_read ? 'bg-blue-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      {getPriorityBadge(notif.priority)}
                      <span className="text-[10px] font-medium text-slate-400">
                        {notif.is_read ? 'Sudah dibaca' : 'Baru • Belum dibaca'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900">
                      {notif.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 leading-relaxed">
                      {notif.message}
                    </p>
                    <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-600">
                      Periksa & Tindak Lanjuti
                      <ExternalLink className="h-3 w-3" />
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
