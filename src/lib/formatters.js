/**
 * Format tanggal ke format bahasa Indonesia (contoh: 4 Nov 2026)
 */
export function formatDateId(dateInput, options = {}) {
  if (!dateInput) return '-'
  const date = typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
    ? new Date(`${dateInput}T00:00:00+07:00`)
    : new Date(dateInput)

  if (Number.isNaN(date.getTime())) return '-'

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
    ...options,
  }).format(date)
}

/**
 * Format tanggal dan waktu lengkap WIB (contoh: 04 Nov 2026, 14:30 WIB)
 */
export function formatDateTimeId(dateInput) {
  if (!dateInput) return '-'
  const date = new Date(dateInput)
  if (Number.isNaN(date.getTime())) return '-'

  const formatted = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date)

  return `${formatted} WIB`
}

/**
 * Dapatkan tanggal hari ini dalam zona waktu operasional Asia/Jakarta (YYYY-MM-DD)
 */
export function getTodayWibString() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const year = parts.find((p) => p.type === 'year')?.value
  const month = parts.find((p) => p.type === 'month')?.value
  const day = parts.find((p) => p.type === 'day')?.value
  return `${year}-${month}-${day}`
}

/**
 * Hitung sisa hari masa berlaku terhadap tanggal hari ini di WIB
 * Tanggal expired dianggap masih berlaku sampai akhir tanggal yang tertera
 */
export function calculateDaysRemaining(expiredAtString) {
  if (!expiredAtString) return null
  const todayWib = getTodayWibString()
  const todayMs = Date.parse(`${todayWib}T00:00:00+07:00`)
  const expiredMs = Date.parse(`${expiredAtString.slice(0, 10)}T00:00:00+07:00`)
  if (Number.isNaN(todayMs) || Number.isNaN(expiredMs)) return null
  return Math.round((expiredMs - todayMs) / (1000 * 60 * 60 * 24))
}

/**
 * Hitung lama menunggu penjemputan (hari) sejak KP tersedia di administrasi
 */
export function calculateWaitingDays(receivedAtString) {
  if (!receivedAtString) return null
  const todayWib = getTodayWibString()
  const receivedParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(receivedAtString))

  const todayMs = Date.parse(`${todayWib}T00:00:00+07:00`)
  const receivedMs = Date.parse(`${receivedParts}T00:00:00+07:00`)
  if (Number.isNaN(todayMs) || Number.isNaN(receivedMs)) return 0
  return Math.max(0, Math.round((todayMs - receivedMs) / (1000 * 60 * 60 * 24)))
}

/**
 * Evaluasi status masa berlaku berdasarkan sisa hari (real-time)
 */
export function getExpiryStatusMeta(expiredAtString, thresholds = { notice: 30, warning: 14, urgent: 7 }) {
  const days = calculateDaysRemaining(expiredAtString)
  if (days === null) {
    return {
      code: 'unknown',
      label: 'Tidak Diketahui',
      daysRemaining: null,
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    }
  }

  if (days < 0) {
    return {
      code: 'expired',
      label: 'Expired',
      daysRemaining: days,
      badgeClass: 'bg-red-600 text-white border-red-600 font-semibold',
    }
  }

  if (days === 0) {
    return {
      code: 'last_day',
      label: 'Expired Hari Ini',
      daysRemaining: 0,
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300 font-semibold',
    }
  }

  if (days <= thresholds.urgent) {
    return {
      code: 'urgent',
      label: 'Mendesak (1–7 Hari)',
      daysRemaining: days,
      badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    }
  }

  if (days <= thresholds.warning) {
    return {
      code: 'warning',
      label: 'Perlu Perhatian (8–14 Hari)',
      daysRemaining: days,
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    }
  }

  if (days <= thresholds.notice) {
    return {
      code: 'notice',
      label: 'Pengingat Awal (15–30 Hari)',
      daysRemaining: days,
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    }
  }

  return {
    code: 'active',
    label: 'Aktif',
    daysRemaining: days,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  }
}

/**
 * Evaluasi status penjemputan kartu (dipisahkan dari status masa berlaku)
 */
export function getPickupStatusMeta(card, thresholds = { warning: 3, overdue: 5 }) {
  if (card?.picked_up_at || card?.pickup_status === 'picked_up') {
    return {
      code: 'picked_up',
      label: 'Sudah Diserahkan',
      waitingDays: 0,
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    }
  }

  if (!card?.received_at) {
    return {
      code: 'not_received_yet',
      label: 'Belum Tersedia di Admin',
      waitingDays: null,
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    }
  }

  const waitingDays = calculateWaitingDays(card.received_at)

  if (waitingDays > thresholds.overdue) {
    return {
      code: 'overdue',
      label: `Terlambat Dijemput (${waitingDays} hr)`,
      waitingDays,
      badgeClass: 'bg-orange-100 text-orange-800 border-orange-300 font-medium',
    }
  }

  if (waitingDays >= thresholds.warning) {
    return {
      code: 'attention',
      label: `Menunggu (${waitingDays} hr)`,
      waitingDays,
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    }
  }

  return {
    code: 'waiting_pickup',
    label: 'Menunggu Penjemputan',
    waitingDays,
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  }
}
