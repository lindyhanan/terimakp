import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import {
  getTodayWibString,
  calculateDaysRemaining,
  calculateWaitingDays,
} from '../lib/formatters'
import {
  sanitizeIdentifier,
  deduplicateParsedEmployees,
  findMatchingExistingEmployee,
  findAllMatchingExistingEmployees,
  findDuplicateEmployeeGroups,
  normalizeKtpNumber,
} from '../lib/employeeImportParser'
import {
  handoverDocumentsIncludeKp,
} from '../lib/handoverDocuments'

const STORAGE_KEY = 'serah_terima_kp_sandbox_v1'

function shouldUseSupabaseLive() {
  return Boolean(isSupabaseConfigured && supabase)
}

function handoverItemIncludesKp(item) {
  if (!item) return true
  if (item.includes_kp === false) return false
  if (item.includes_kp === true) return true
  return handoverDocumentsIncludeKp(item.documents ?? ['KP'])
}

async function fetchAllSupabaseRows(buildQuery, pageSize = 500) {
  const allRows = []
  let from = 0
  while (true) {
    const to = from + pageSize - 1
    const res = await buildQuery().range(from, to)
    if (res.error) throw res.error
    const batch = res.data || []
    if (batch.length === 0) break
    allRows.push(...batch)
    if (batch.length < pageSize && batch.length !== 500 && batch.length !== 1000) {
      break
    }
    from += batch.length
  }
  return allRows
}

function addDaysToDateStr(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00+07:00`)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function createInitialSandboxStore() {
  const today = getTodayWibString()
  return {
    isSandboxTestMode: true,
    profiles: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        full_name: '[UJI] Hendra Wijaya (Admin KP)',
        email: 'admin.kp@phr-sandbox.local',
        role: 'admin',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        full_name: '[UJI] Ir. Bambang Suryono (Supervisor/Mentor)',
        email: 'mentor.kp@phr-sandbox.local',
        role: 'supervisor',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        full_name: '[UJI]的系统 Administrator TI',
        email: 'sysadmin@phr-sandbox.local',
        role: 'system_admin',
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ],
    rigs: [
      {
        id: '10000000-0000-4000-8000-000000000001',
        rig_code: 'RIG-01',
        rig_name: 'Rig Duri Heavy 01',
        description: 'Wilayah Kerja Rokan - Area Duri Utara',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: '10000000-0000-4000-8000-000000000002',
        rig_code: 'RIG-02',
        rig_name: 'Rig Minas Hoist 02',
        description: 'Wilayah Kerja Rokan - Area Minas',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: '10000000-0000-4000-8000-000000000003',
        rig_code: 'RIG-03',
        rig_name: 'Rig Bangko Drilling 03',
        description: 'Wilayah Kerja Rokan - Area Bangko',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: '10000000-0000-4000-8000-000000000004',
        rig_code: 'RIG-04',
        rig_name: 'Rig Bekasap Workover 04',
        description: 'Wilayah Kerja Rokan - Area Bekasap',
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ],
    employees: [
      {
        id: '20000000-0000-4000-8000-000000000001',
        employee_number: '1471011205880001',
        nik: '1471011205880001',
        full_name: '[SIMULASI] Andi Pratama',
        position: 'Driller',
        rig_id: '10000000-0000-4000-8000-000000000003',
        is_active: true,
        hr_metadata: { jabatan: 'Driller', nik: '1471011205880001', badge: 'BMS-101' },
        created_at: new Date().toISOString(),
      },
      {
        id: '20000000-0000-4000-8000-000000000002',
        employee_number: '1471022408900002',
        nik: '1471022408900002',
        full_name: '[SIMULASI] Rahmat Hidayat',
        position: 'Derrickman',
        rig_id: '10000000-0000-4000-8000-000000000001',
        is_active: true,
        hr_metadata: { jabatan: 'Derrickman', nik: '1471022408900002', badge: 'BMS-102' },
        created_at: new Date().toISOString(),
      },
      {
        id: '20000000-0000-4000-8000-000000000003',
        employee_number: '1471031501920003',
        nik: '1471031501920003',
        full_name: '[SIMULASI] Dedi Kurniawan',
        position: 'Floorman',
        rig_id: '10000000-0000-4000-8000-000000000002',
        is_active: true,
        hr_metadata: { jabatan: 'Floorman', nik: '1471031501920003', badge: 'BMS-103' },
        created_at: new Date().toISOString(),
      },
      {
        id: '20000000-0000-4000-8000-000000000004',
        employee_number: '1471040911870004',
        nik: '1471040911870004',
        full_name: '[SIMULASI] Syahrul Gunawan',
        position: 'Motor Man',
        rig_id: '10000000-0000-4000-8000-000000000001',
        is_active: true,
        hr_metadata: { jabatan: 'Motor Man', nik: '1471040911870004', badge: 'BMS-104' },
        created_at: new Date().toISOString(),
      },
      {
        id: '20000000-0000-4000-8000-000000000005',
        employee_number: '1471051903850005',
        nik: '1471051903850005',
        full_name: '[SIMULASI] Eko Prasetyo',
        position: 'Toolpusher',
        rig_id: '10000000-0000-4000-8000-000000000004',
        is_active: true,
        hr_metadata: { jabatan: 'Toolpusher', nik: '1471051903850005', badge: 'BMS-105' },
        created_at: new Date().toISOString(),
      },
      {
        id: '20000000-0000-4000-8000-000000000006',
        employee_number: '1471062707930006',
        nik: '1471062707930006',
        full_name: '[SIMULASI] Zulkifli Hasan',
        position: 'Floorman',
        rig_id: '10000000-0000-4000-8000-000000000002',
        is_active: true,
        hr_metadata: { jabatan: 'Floorman', nik: '1471062707930006', badge: 'BMS-106' },
        created_at: new Date().toISOString(),
      },
    ],
    kp_cards: [
      {
        id: '30000000-0000-4000-8000-000000000001',
        card_code: 'KP-2026-00001',
        employee_id: '20000000-0000-4000-8000-000000000001',
        rig_id: '10000000-0000-4000-8000-000000000003',
        permit_number: 'PHR-KP-8801',
        issued_at: addDaysToDateStr(today, -368),
        expired_at: addDaysToDateStr(today, -3),
        received_at: new Date(Date.now() - 7 * 86400000).toISOString(),
        previous_card_id: null,
        lifecycle_status: 'current',
        pickup_status: 'waiting_pickup',
        picked_up_at: null,
        recipient_name: null,
        notes: '[DATA SIMULASI PENGUJIAN] Kartu telah melewati tanggal expired.',
        created_by: '00000000-0000-4000-8000-000000000001',
        created_at: new Date(Date.now() - 7 * 86400000).toISOString(),
      },
      {
        id: '30000000-0000-4000-8000-000000000002',
        card_code: 'KP-2026-00002',
        employee_id: '20000000-0000-4000-8000-000000000002',
        rig_id: '10000000-0000-4000-8000-000000000001',
        permit_number: 'PHR-KP-8802',
        issued_at: addDaysToDateStr(today, -365),
        expired_at: today,
        received_at: new Date(Date.now() - 2 * 86400000).toISOString(),
        previous_card_id: null,
        lifecycle_status: 'current',
        pickup_status: 'waiting_pickup',
        picked_up_at: null,
        recipient_name: null,
        notes: '[DATA SIMULASI PENGUJIAN] Hari terakhir masa berlaku KP.',
        created_by: '00000000-0000-4000-8000-000000000001',
        created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: '30000000-0000-4000-8000-000000000003',
        card_code: 'KP-2026-00003',
        employee_id: '20000000-0000-4000-8000-000000000003',
        rig_id: '10000000-0000-4000-8000-000000000002',
        permit_number: 'PHR-KP-8803',
        issued_at: addDaysToDateStr(today, -359),
        expired_at: addDaysToDateStr(today, 6),
        received_at: new Date(Date.now() - 6 * 86400000).toISOString(),
        previous_card_id: null,
        lifecycle_status: 'current',
        pickup_status: 'waiting_pickup',
        picked_up_at: null,
        recipient_name: null,
        notes: '[DATA SIMULASI PENGUJIAN] Mendesak expired dalam 6 hari & belum dijemput 6 hari.',
        created_by: '00000000-0000-4000-8000-000000000001',
        created_at: new Date(Date.now() - 6 * 86400000).toISOString(),
      },
      {
        id: '30000000-0000-4000-8000-000000000004',
        card_code: 'KP-2026-00004',
        employee_id: '20000000-0000-4000-8000-000000000004',
        rig_id: '10000000-0000-4000-8000-000000000001',
        permit_number: 'PHR-KP-8804',
        issued_at: addDaysToDateStr(today, -120),
        expired_at: addDaysToDateStr(today, 245),
        received_at: new Date(Date.now() - 1 * 86400000).toISOString(),
        previous_card_id: null,
        lifecycle_status: 'current',
        pickup_status: 'waiting_pickup',
        picked_up_at: null,
        recipient_name: null,
        notes: '[DATA SIMULASI PENGUJIAN] Kartu baru tersedia di meja admin, siap dijemput bus driver.',
        created_by: '00000000-0000-4000-8000-000000000001',
        created_at: new Date(Date.now() - 1 * 86400000).toISOString(),
      },
      {
        id: '30000000-0000-4000-8000-000000000005',
        card_code: 'KP-2026-00005',
        employee_id: '20000000-0000-4000-8000-000000000005',
        rig_id: '10000000-0000-4000-8000-000000000004',
        permit_number: 'PHR-KP-8805',
        issued_at: addDaysToDateStr(today, -90),
        expired_at: addDaysToDateStr(today, 275),
        received_at: new Date(Date.now() - 5 * 86400000).toISOString(),
        previous_card_id: null,
        lifecycle_status: 'current',
        pickup_status: 'picked_up',
        picked_up_at: new Date(Date.now() - 3 * 86400000).toISOString(),
        recipient_name: '[SIMULASI] Pak Rusli (Bus Driver Rig 04)',
        notes: '[DATA SIMULASI PENGUJIAN] Sudah diserahkan kepada bus driver.',
        created_by: '00000000-0000-4000-8000-000000000001',
        created_at: new Date(Date.now() - 5 * 86400000).toISOString(),
      },
    ],
    handover_transactions: [
      {
        id: '40000000-0000-4000-8000-000000000001',
        transaction_number: `STK/${today.replace(/-/g, '')}/0001`,
        client_request_id: '41000000-0000-4000-8000-000000000001',
        recipient_name: '[SIMULASI] Pak Rusli (Bus Driver Rig 04)',
        recipient_identifier: 'DRV-PHR-041',
        handed_over_by: '00000000-0000-4000-8000-000000000001',
        handed_over_by_name: '[UJI] Hendra Wijaya (Admin KP)',
        handed_over_at: new Date(Date.now() - 3 * 86400000).toISOString(),
        signature_storage_path: 'sandbox/signatures/sim-0001.png',
        signature_data_url: null,
        notes: '[SIMULASI] Penjemputan kartu Rig 04 terjadwal.',
        status: 'completed',
        cancellation_reason: null,
        cancelled_at: null,
        created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
    ],
    handover_items: [
      {
        id: '42000000-0000-4000-8000-000000000001',
        handover_id: '40000000-0000-4000-8000-000000000001',
        kp_card_id: '30000000-0000-4000-8000-000000000005',
        is_effective: true,
        created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
    ],
    kp_renewal_cases: [
      {
        id: '50000000-0000-4000-8000-000000000001',
        kp_card_id: '30000000-0000-4000-8000-000000000001',
        status: 'in_progress',
        started_at: new Date(Date.now() - 2 * 86400000).toISOString(),
        completed_at: null,
        replacement_card_id: null,
        notes: '[SIMULASI] Berkas pengajuan perpanjangan telah dikirim ke HSE PHR.',
        created_by: '00000000-0000-4000-8000-000000000001',
        created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
    notifications_read_map: {},
    app_settings: {
      operational_timezone: 'Asia/Jakarta',
      expiry_notice_days: 30,
      expiry_warning_days: 14,
      expiry_urgent_days: 7,
      pickup_warning_days: 3,
      pickup_overdue_days: 5,
      expired_handover_policy: 'block',
      organization_name: 'PT Pertamina Hulu Rokan (PHR) — WK Rokan',
    },
    audit_logs: [
      {
        id: '90000000-0000-4000-8000-000000000001',
        actor_id: '00000000-0000-4000-8000-000000000001',
        actor_name: '[UJI] Hendra Wijaya (Admin KP)',
        actor_role: 'admin',
        action: 'HANDOVER_COMPLETED',
        entity_name: 'handover_transactions',
        entity_id: '40000000-0000-4000-8000-000000000001',
        summary: `Menyelesaikan transaksi serah terima STK/${today.replace(/-/g, '')}/0001 kepada [SIMULASI] Pak Rusli`,
        old_data: null,
        new_data: {
          transaction_number: `STK/${today.replace(/-/g, '')}/0001`,
          recipient_name: '[SIMULASI] Pak Rusli (Bus Driver Rig 04)',
          cards_count: 1,
        },
        reason: null,
        created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
      {
        id: '90000000-0000-4000-8000-000000000002',
        actor_id: '00000000-0000-4000-8000-000000000001',
        actor_name: '[UJI] Hendra Wijaya (Admin KP)',
        actor_role: 'admin',
        action: 'RENEWAL_STARTED',
        entity_name: 'kp_renewal_cases',
        entity_id: '50000000-0000-4000-8000-000000000001',
        summary: 'Membuat tindak lanjut perpanjangan untuk KP PHR-KP-8801 ([SIMULASI] Andi Pratama)',
        old_data: { status: 'none' },
        new_data: { status: 'in_progress', permit_number: 'PHR-KP-8801' },
        reason: 'Kartu telah melewati tanggal expired',
        created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
  }
}

function loadSandboxStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      const initial = createInitialSandboxStore()
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial))
      return initial
    }
    const parsed = JSON.parse(raw)
    if (!parsed.handover_transactions) parsed.handover_transactions = []
    if (!parsed.handover_items) parsed.handover_items = []
    if (!parsed.kp_renewal_cases) parsed.kp_renewal_cases = []
    if (!parsed.notifications_read_map) parsed.notifications_read_map = {}
    if (!parsed.app_settings) {
      parsed.app_settings = createInitialSandboxStore().app_settings
    }
    if (!parsed.audit_logs) {
      parsed.audit_logs = createInitialSandboxStore().audit_logs
    }
    return parsed
  } catch {
    return createInitialSandboxStore()
  }
}

function appendSandboxAudit(store, entry) {
  if (!store.audit_logs) store.audit_logs = []
  store.audit_logs.unshift({
    id: crypto.randomUUID(),
    actor_id: entry.actor_id || '00000000-0000-4000-8000-000000000001',
    actor_name: entry.actor_name || 'Petugas Operasional',
    actor_role: entry.actor_role || 'admin',
    action: entry.action,
    entity_name: entry.entity_name,
    entity_id: entry.entity_id || null,
    summary: entry.summary,
    old_data: entry.old_data || null,
    new_data: entry.new_data || null,
    reason: entry.reason || null,
    created_at: new Date().toISOString(),
  })
}

function saveSandboxStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

export function resetSandboxData() {
  const initial = createInitialSandboxStore()
  saveSandboxStore(initial)
  return initial
}


// ============================================================
// RIGS REPOSITORY - MENGGUNAKAN RIG_NAME
// ============================================================

const DEFAULT_RIG_CREWS = [
  'CREW A',
  'CREW B',
  'CREW C',
  'SUPPORT CREW',
]

const RIG_CREWS_OVERLAY_KEY = 'serah_terima_kp_rig_crews_overlay_v1'

function loadRigCrewsOverlay() {
  try {
    const raw = localStorage.getItem(RIG_CREWS_OVERLAY_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveRigCrewsOverlay(overlay) {
  try {
    localStorage.setItem(RIG_CREWS_OVERLAY_KEY, JSON.stringify(overlay))
  } catch {
    // Abaikan jika localStorage penuh
  }
}

function normalizeCrewsArray(crewsInput) {
  const arr = Array.isArray(crewsInput)
    ? crewsInput
    : typeof crewsInput === 'string'
      ? crewsInput.split(',')
      : DEFAULT_RIG_CREWS

  const cleaned = Array.from(
    new Set(
      arr
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean)
    )
  )

  return cleaned.length > 0 ? cleaned : DEFAULT_RIG_CREWS
}

// Mengambil seluruh data rig
export async function fetchRigs() {
  const rigOverlay = loadRigCrewsOverlay()

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('rigs')
      .select('*, kp_cards(id, lifecycle_status)')
      .order('rig_name', { ascending: true })

    if (error) throw new Error(error.message)

    return (data || []).map((rig) => {
      const crews = normalizeCrewsArray(
        rig.crews || rigOverlay[rig.id]?.crews
      )

      return {
        ...rig,
        // Alias sementara untuk kompatibilitas kode lama.
        // Bukan kolom database.
        rig_code: rig.rig_name,
        crews,
        active_kp_count: (rig.kp_cards || []).filter(
          (card) => card.lifecycle_status === 'current'
        ).length,
      }
    })
  }

  const store = loadSandboxStore()

  return store.rigs
    .slice()
    .sort((a, b) =>
      (a.rig_name || '').localeCompare(b.rig_name || '')
    )
    .map((rig) => ({
      ...rig,
      rig_code: rig.rig_name,
      crews: normalizeCrewsArray(
        rig.crews || rigOverlay[rig.id]?.crews
      ),
      active_kp_count: store.kp_cards.filter(
        (card) =>
          card.rig_id === rig.id &&
          card.lifecycle_status === 'current'
      ).length,
    }))
}

// Menambahkan rig baru
export async function createRig(payload) {
  const normalizedName = String(payload.rig_name || '').trim()
  const description = payload.description?.trim() || null
  const crews = normalizeCrewsArray(payload.crews)

  if (!normalizedName || normalizedName.length < 2) {
    throw new Error('Nama Rig wajib diisi (minimal 2 karakter).')
  }

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('rigs')
      .insert({
        rig_name: normalizedName,
        description,
        crews,
        is_active: true,
      })
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        throw new Error(`Rig "${normalizedName}" sudah terdaftar.`)
      }
      throw new Error(error.message)
    }

    if (data?.id) {
      const overlay = loadRigCrewsOverlay()
      overlay[data.id] = { crews }
      saveRigCrewsOverlay(overlay)
    }

    return {
      ...data,
      rig_code: data.rig_name,
      crews,
    }
  }

  const store = loadSandboxStore()

  const exists = store.rigs.some(
    (rig) =>
      (rig.rig_name || '').toUpperCase() === normalizedName.toUpperCase()
  )

  if (exists) {
    throw new Error(`Rig "${normalizedName}" sudah terdaftar.`)
  }

  const newRig = {
    id: crypto.randomUUID(),
    rig_name: normalizedName,
    description,
    crews,
    is_active: true,
    created_at: new Date().toISOString(),
  }

  store.rigs.push(newRig)
  saveSandboxStore(store)

  return {
    ...newRig,
    rig_code: newRig.rig_name,
  }
}

// Memperbarui data rig
export async function updateRig(id, payload) {
  const normalizedName = String(payload.rig_name || '').trim()
  const description = payload.description?.trim() || null
  const crews = normalizeCrewsArray(payload.crews)

  if (!normalizedName || normalizedName.length < 2) {
    throw new Error('Nama Rig wajib diisi (minimal 2 karakter).')
  }

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('rigs')
      .update({
        rig_name: normalizedName,
        description,
        crews,
        is_active: payload.is_active ?? true,
      })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      if (error.code === '23505') {
        throw new Error(`Nama Rig "${normalizedName}" sudah digunakan.`)
      }
      throw new Error(error.message)
    }

    const overlay = loadRigCrewsOverlay()
    overlay[id] = { crews }
    saveRigCrewsOverlay(overlay)

    return {
      ...data,
      rig_code: data.rig_name,
      crews,
    }
  }

  const store = loadSandboxStore()
  const duplicate = store.rigs.some(
    (rig) =>
      rig.id !== id &&
      (rig.rig_name || '').toUpperCase() === normalizedName.toUpperCase()
  )

  if (duplicate) {
    throw new Error(`Nama Rig "${normalizedName}" sudah digunakan.`)
  }

  const index = store.rigs.findIndex((rig) => rig.id === id)

  if (index === -1) {
    throw new Error('Data Rig tidak ditemukan.')
  }

  store.rigs[index] = {
    ...store.rigs[index],
    rig_name: normalizedName,
    description,
    crews,
    is_active: payload.is_active ?? store.rigs[index].is_active,
    updated_at: new Date().toISOString(),
  }

  saveSandboxStore(store)

  return {
    ...store.rigs[index],
    rig_code: store.rigs[index].rig_name,
  }
}


// =============================================================================
// EMPLOYEES REPOSITORY (TERMASUK JABATAN, CREW, NIK & IMPORT DATA KARYAWAN)
// =============================================================================
const EMPLOYEE_HR_OVERLAY_KEY = 'serah_terima_kp_employee_hr_overlay_v1'
const DELETED_EMPLOYEES_KEY = 'serah_terima_kp_deleted_employees_v1'

function loadEmployeeHrOverlay() {
  try {
    const raw = localStorage.getItem(EMPLOYEE_HR_OVERLAY_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveEmployeeHrOverlay(overlay) {
  try {
    localStorage.setItem(EMPLOYEE_HR_OVERLAY_KEY, JSON.stringify(overlay))
  } catch {
    // ignore storage quota errors
  }
}

function loadDeletedEmployeeIds() {
  try {
    const raw = localStorage.getItem(DELETED_EMPLOYEES_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(arr) ? arr : [])
  } catch {
    return new Set()
  }
}

function saveDeletedEmployeeIds(idSet) {
  try {
    localStorage.setItem(
      DELETED_EMPLOYEES_KEY,
      JSON.stringify(Array.from(idSet))
    )
  } catch {
    // ignore storage quota errors
  }
}

function unmarkDeletedEmployeeIds(ids = []) {
  const deletedSet = loadDeletedEmployeeIds()
  let changed = false
  for (const id of ids) {
    if (id && deletedSet.has(id)) {
      deletedSet.delete(id)
      changed = true
    }
  }
  if (changed) {
    saveDeletedEmployeeIds(deletedSet)
  }
}

function enrichEmployeeWithHrOverlay(emp, overlayMap) {
  const nameKey = `name:${String(emp.full_name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()}`
  const rawNikKey = sanitizeIdentifier(emp.nik || emp.employee_number)
  const nikKey = rawNikKey ? `nik:${rawNikKey}` : null

  const overlay =
    overlayMap[emp.id] ||
    (nikKey ? overlayMap[nikKey] : null) ||
    overlayMap[nameKey] ||
    {}
  const hrMeta = {
    ...(overlay.hr_metadata || {}),
    ...(emp.hr_metadata || {}),
  }
  const badgeNumber =
    emp.badge_number ||
    overlay.badge_number ||
    hrMeta.badge ||
    ''
  const rawNik =
    emp.nik ||
    overlay.nik ||
    hrMeta.nik ||
    emp.employee_number ||
    ''
  // Pisahkan No. Badge (opsional) dari No. KTP / NIK (identitas wajib):
  // Jika nilai rawNik bukan angka KTP dan sama persis dengan kode Badge, kosongkan nik tampilan
  const nik =
    rawNik &&
    badgeNumber &&
    String(rawNik).toUpperCase() === String(badgeNumber).toUpperCase() &&
    !/^\d{10,20}$/.test(String(rawNik).replace(/\D/g, ''))
      ? ''
      : rawNik
  const position =
    emp.position ||
    overlay.position ||
    hrMeta.jabatan ||
    ''
  const crew =
    emp.crew ||
    overlay.crew ||
    hrMeta.crew ||
    ''

  const resolvedRig =
    emp.rig ||
    (hrMeta.rig_code
      ? {
          id: emp.rig_id || hrMeta.rig_code,
          rig_code: hrMeta.rig_code,
          rig_name: hrMeta.rig_name || hrMeta.rig_code,
        }
      : null)

  return {
    ...emp,
    rig: resolvedRig,
    nik: nik || null,
    employee_number: emp.employee_number || nik || null,
    position: position || null,
    crew: crew ? crew.toUpperCase() : null,
    badge_number: badgeNumber || null,
    hr_metadata: hrMeta,
  }
}

// Cache apakah tabel public.employees di Supabase sudah memiliki kolom tambahan (nik, badge_number, position, crew, hr_metadata)
let dbSupportsExtendedEmployeeCols = null

// Aturan wajib data karyawan: No. KTP (NIK) 16 digit sebagai identitas & Rig tidak boleh kosong. Badge opsional.
function assertEmployeeRequiredFields({ nik, rigId }) {
  if (!String(nik ?? '').trim()) {
    throw new Error('Nomor KTP (NIK) wajib diisi sebagai identitas karyawan.')
  }
  if (!normalizeKtpNumber(nik)) {
    throw new Error('Nomor KTP (NIK) harus terdiri dari 16 digit angka.')
  }
  if (!rigId) {
    throw new Error('Rig karyawan wajib dipilih.')
  }
}

export async function fetchEmployees(options = {}) {
  const includeDeleted = Boolean(options?.includeDeleted)
  const overlayMap = loadEmployeeHrOverlay()
  const deletedSet = loadDeletedEmployeeIds()

  if (shouldUseSupabaseLive()) {
    let data
    try {
      data = await fetchAllSupabaseRows(() =>
        supabase
          .from('employees')
          .select(
  '*, rig:rigs(id, rig_name), kp_cards(id, card_code, permit_number, expired_at, lifecycle_status, created_at)'
)
          .order('full_name', { ascending: true })
          .order('id', { ascending: true })
      )
    } catch (error) {
      throw new Error(error.message, { cause: error })
    }
    return (data || [])
      .filter((emp) => includeDeleted || !deletedSet.has(emp.id))
      .map((emp) => ({
        ...enrichEmployeeWithHrOverlay(emp, overlayMap),
        _isSoftDeleted: deletedSet.has(emp.id),
      }))
  }

  const store = loadSandboxStore()
  return store.employees
    .filter((emp) => includeDeleted || !deletedSet.has(emp.id))
    .slice()
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
    .map((emp) => ({
      ...enrichEmployeeWithHrOverlay(
        {
          ...emp,
          rig: store.rigs.find((r) => r.id === emp.rig_id) || null,
          kp_cards: store.kp_cards.filter((c) => c.employee_id === emp.id),
        },
        overlayMap
      ),
      _isSoftDeleted: deletedSet.has(emp.id),
    }))
}

export async function createEmployee(payload) {
  const fullName = payload.full_name?.trim().replace(/\s+/g, ' ')
  const nik = sanitizeIdentifier(payload.nik ?? payload.employee_number)
  const position =
    payload.position?.trim() || payload.hr_metadata?.jabatan?.trim() || null
  const crew =
    (payload.crew || payload.hr_metadata?.crew || '')
      .toString()
      .trim()
      .toUpperCase() || null
  const badgeNumber = sanitizeIdentifier(
    payload.badge_number ?? payload.hr_metadata?.badge
  )
  const rigId = payload.rig_id || null
  const isActive = payload.is_active ?? true
  const allowDuplicateFallback = Boolean(
    payload.allowDuplicateIdentifierFallback
  )
  const dbEmpNumber =
    payload.employee_number !== undefined
      ? sanitizeIdentifier(payload.employee_number)
      : nik || null

  const hrMetadata = {
    ...(payload.hr_metadata || {}),
    ...(nik ? { nik } : {}),
    ...(position ? { jabatan: position } : {}),
    ...(crew ? { crew } : {}),
    ...(badgeNumber ? { badge: badgeNumber } : {}),
  }

  if (!fullName || fullName.length < 2) {
    throw new Error('Nama lengkap karyawan wajib diisi (minimal 2 karakter).')
  }

  // Validasi wajib untuk input manual: No. KTP (NIK) 16 digit & Rig karyawan
  if (payload.enforceRequiredFields) {
    assertEmployeeRequiredFields({ nik: payload.nik, rigId })
  }

  if (shouldUseSupabaseLive()) {
    async function attemptSupabaseInsert(empNumVal, rigIdVal) {
      if (dbSupportsExtendedEmployeeCols !== false) {
        const extRes = await supabase
          .from('employees')
          .insert({
            full_name: fullName,
            employee_number: empNumVal,
            nik,
            badge_number: badgeNumber,
            position,
            crew,
            hr_metadata: hrMetadata,
            rig_id: rigIdVal,
            is_active: isActive,
          })
          .select()
          .single()

        if (
          extRes.error &&
          (extRes.error.code === 'PGRST204' ||
            extRes.error.message?.includes('column'))
        ) {
          dbSupportsExtendedEmployeeCols = false
        } else {
          if (!extRes.error) {
            dbSupportsExtendedEmployeeCols = true
          }
          return extRes
        }
      }

      return supabase
        .from('employees')
        .insert({
          full_name: fullName,
          employee_number: empNumVal,
          rig_id: rigIdVal,
          is_active: isActive,
        })
        .select()
        .single()
    }

    let { data, error } = await attemptSupabaseInsert(dbEmpNumber, rigId)

    // Jika bentrok unique constraint employee_number (23505) saat import, simpan dengan employee_number = null
    // (sedangkan NIK tampilan tetap utuh di hr_metadata dan overlay)
    if (error && error.code === '23505' && allowDuplicateFallback) {
      const retryNoNum = await attemptSupabaseInsert(null, rigId)
      data = retryNoNum.data
      error = retryNoNum.error
    }

    // Jika rig_id tidak valid di tabel rigs (23503), coba simpan dengan rig_id = null
    if (error && error.code === '23503' && rigId) {
      const retryNoRig = await attemptSupabaseInsert(
        allowDuplicateFallback ? null : dbEmpNumber,
        null
      )
      data = retryNoRig.data
      error = retryNoRig.error
    }

    if (error) {
      if (error.code === '23505') {
        throw new Error(
          `NIK / Nomor identitas "${nik || badgeNumber}" sudah terdaftar.`
        )
      }
      throw new Error(error.message)
    }

    if (data?.id) {
      if (dbSupportsExtendedEmployeeCols !== true && !payload.skipOverlaySave) {
        const overlay = loadEmployeeHrOverlay()
        overlay[data.id] = {
          nik,
          position,
          crew,
          badge_number: badgeNumber,
          hr_metadata: hrMetadata,
        }
        saveEmployeeHrOverlay(overlay)
      }
      unmarkDeletedEmployeeIds([data.id])
    }

    return enrichEmployeeWithHrOverlay(data, loadEmployeeHrOverlay())
  }

  const store = loadSandboxStore()
  if (nik && !allowDuplicateFallback) {
    const dup = store.employees.some(
      (e) =>
        sanitizeIdentifier(e.nik) === nik ||
        sanitizeIdentifier(e.employee_number) === nik
    )
    if (dup) {
      throw new Error(`NIK karyawan "${nik}" sudah terdaftar.`)
    }
  }

  const newEmp = {
    id: crypto.randomUUID(),
    full_name: fullName,
    nik,
    employee_number: dbEmpNumber,
    badge_number: badgeNumber,
    position,
    crew,
    rig_id: rigId,
    is_active: isActive,
    hr_metadata: hrMetadata,
    created_at: new Date().toISOString(),
  }
  store.employees.push(newEmp)
  saveSandboxStore(store)
  return newEmp
}

export async function updateEmployee(id, payload) {
  const fullName = payload.full_name?.trim().replace(/\s+/g, ' ')
  const nik = sanitizeIdentifier(payload.nik ?? payload.employee_number)
  const position =
    payload.position?.trim() || payload.hr_metadata?.jabatan?.trim() || null
  const crew = payload.crew
    ? payload.crew.toString().trim().toUpperCase()
    : null
  const badgeNumber = sanitizeIdentifier(
    payload.badge_number ?? payload.hr_metadata?.badge
  )
  const rigId = payload.rig_id || null
  const isActive = payload.is_active ?? true
  const allowDuplicateFallback = Boolean(
    payload.allowDuplicateIdentifierFallback
  )
  const replaceFullMetadata = Boolean(payload.replaceFullMetadata)
  const dbEmpNumber =
    payload.employee_number !== undefined
      ? sanitizeIdentifier(payload.employee_number)
      : nik || null

  const hrMetadata = {
    ...(payload.hr_metadata || {}),
    ...(nik ? { nik } : {}),
    ...(position ? { jabatan: position } : {}),
    ...(crew ? { crew } : {}),
    ...(badgeNumber ? { badge: badgeNumber } : {}),
  }

  if (!fullName || fullName.length < 2) {
    throw new Error('Nama lengkap karyawan wajib diisi.')
  }

  // Validasi wajib untuk input manual: No. KTP (NIK) 16 digit & Rig karyawan
  if (payload.enforceRequiredFields) {
    assertEmployeeRequiredFields({ nik: payload.nik, rigId })
  }

  if (shouldUseSupabaseLive()) {
    async function attemptSupabaseUpdate(empNumVal, rigIdVal) {
      if (dbSupportsExtendedEmployeeCols !== false) {
        const extRes = await supabase
          .from('employees')
          .update({
            full_name: fullName,
            employee_number: empNumVal,
            nik,
            badge_number: badgeNumber,
            position,
            crew,
            hr_metadata: hrMetadata,
            rig_id: rigIdVal,
            is_active: isActive,
          })
          .eq('id', id)
          .select()
          .single()

        if (
          extRes.error &&
          (extRes.error.code === 'PGRST204' ||
            extRes.error.message?.includes('column'))
        ) {
          dbSupportsExtendedEmployeeCols = false
        } else {
          if (!extRes.error) {
            dbSupportsExtendedEmployeeCols = true
          }
          return extRes
        }
      }

      return supabase
        .from('employees')
        .update({
          full_name: fullName,
          employee_number: empNumVal,
          rig_id: rigIdVal,
          is_active: isActive,
        })
        .eq('id', id)
        .select()
        .single()
    }

    let { data, error } = await attemptSupabaseUpdate(dbEmpNumber, rigId)

    if (error && error.code === '23505' && allowDuplicateFallback) {
      const retryNoNum = await attemptSupabaseUpdate(null, rigId)
      data = retryNoNum.data
      error = retryNoNum.error
    }

    if (error && error.code === '23503' && rigId) {
      const retryNoRig = await attemptSupabaseUpdate(
        allowDuplicateFallback ? null : dbEmpNumber,
        null
      )
      data = retryNoRig.data
      error = retryNoRig.error
    }

    if (error) {
      if (error.code === '23505') {
        throw new Error(`NIK / Nomor identitas "${nik}" sudah digunakan.`)
      }
      throw new Error(error.message)
    }

    const overlay = loadEmployeeHrOverlay()
    if (dbSupportsExtendedEmployeeCols !== true && !payload.skipOverlaySave) {
      const mergedOverlayMeta = replaceFullMetadata
        ? { ...hrMetadata }
        : {
            ...(overlay[id]?.hr_metadata || {}),
            ...hrMetadata,
          }
      if (!badgeNumber && payload.badge_number !== undefined) {
        delete mergedOverlayMeta.badge
      }

      overlay[id] = {
        ...(replaceFullMetadata ? {} : overlay[id] || {}),
        nik,
        position,
        crew,
        badge_number: badgeNumber,
        hr_metadata: mergedOverlayMeta,
      }
      saveEmployeeHrOverlay(overlay)
    }
    unmarkDeletedEmployeeIds([id])

    return enrichEmployeeWithHrOverlay(data, overlay)
  }

  const store = loadSandboxStore()
  if (nik && !allowDuplicateFallback) {
    const dup = store.employees.some(
      (e) =>
        e.id !== id &&
        (sanitizeIdentifier(e.nik) === nik ||
          sanitizeIdentifier(e.employee_number) === nik)
    )
    if (dup) {
      throw new Error(`NIK karyawan "${nik}" sudah digunakan.`)
    }
  }

  const idx = store.employees.findIndex((e) => e.id === id)
  if (idx === -1) throw new Error('Data karyawan tidak ditemukan.')

  store.employees[idx] = {
    ...store.employees[idx],
    full_name: fullName,
    nik,
    employee_number:
      dbEmpNumber ??
      sanitizeIdentifier(store.employees[idx].employee_number),
    badge_number:
      payload.badge_number !== undefined
        ? badgeNumber
        : sanitizeIdentifier(store.employees[idx].badge_number),
    position,
    crew,
    rig_id: rigId,
    is_active: isActive,
    hr_metadata: replaceFullMetadata
      ? hrMetadata
      : {
          ...(store.employees[idx].hr_metadata || {}),
          ...hrMetadata,
        },
    updated_at: new Date().toISOString(),
  }
  saveSandboxStore(store)
  unmarkDeletedEmployeeIds([id])
  return store.employees[idx]
}

async function reassignEmployeeCardsClientSide(keepEmployeeId, deleteIds) {
  if (!keepEmployeeId || !Array.isArray(deleteIds) || deleteIds.length === 0) {
    return 0
  }

  const { data: cards } = await supabase
    .from('kp_cards')
    .select('id, employee_id, lifecycle_status, updated_at, created_at')
    .in('employee_id', [keepEmployeeId, ...deleteIds])

  const allCards = cards || []
  const deleteCards = allCards.filter((c) => deleteIds.includes(c.employee_id))
  if (deleteCards.length === 0) return 0

  const keepHasCurrent = allCards.some(
    (c) => c.employee_id === keepEmployeeId && c.lifecycle_status === 'current'
  )

  const deleteCurrentCards = deleteCards
    .filter((c) => c.lifecycle_status === 'current')
    .sort(
      (a, b) =>
        new Date(b.updated_at || b.created_at || 0).getTime() -
        new Date(a.updated_at || a.created_at || 0).getTime()
    )

  const cardIdsToArchive = keepHasCurrent
    ? deleteCurrentCards.map((c) => c.id)
    : deleteCurrentCards.slice(1).map((c) => c.id)

  if (cardIdsToArchive.length > 0) {
    await supabase
      .from('kp_cards')
      .update({
        lifecycle_status: 'archived',
        archived_at: new Date().toISOString(),
        archive_reason: 'Digabungkan otomatis karena data karyawan duplikat',
      })
      .in('id', cardIdsToArchive)
  }

  const { data: movedRows } = await supabase
    .from('kp_cards')
    .update({ employee_id: keepEmployeeId })
    .in('employee_id', deleteIds)
    .select('id')

  return (movedRows || []).length
}

export async function deleteEmployeesBatch(ids = [], options = {}) {
  const keepEmployeeId = options?.keepEmployeeId || null
  const targetIds = Array.from(
    new Set(
      (ids || []).filter((id) => Boolean(id) && id !== keepEmployeeId)
    )
  )
  if (targetIds.length === 0) {
    return { deletedCount: 0, reassignedCardsCount: 0 }
  }

  const overlay = loadEmployeeHrOverlay()
  const deletedSet = loadDeletedEmployeeIds()

  if (shouldUseSupabaseLive()) {
    let totalPhysicalDeleted = 0
    let totalReassignedCards = 0
    const chunkSize = 80

    for (let i = 0; i < targetIds.length; i += chunkSize) {
      const chunk = targetIds.slice(i, i + chunkSize)

      // 1. Prioritaskan RPC atomik (migrasi 009) untuk memindahkan KP & hapus fisik langsung di DB
      const rpcRes = await supabase.rpc('reassign_and_delete_employees', {
        p_keep_id: keepEmployeeId,
        p_delete_ids: chunk,
      })

      if (!rpcRes.error && rpcRes.data) {
        totalPhysicalDeleted += Number(rpcRes.data.deleted_count || 0)
        totalReassignedCards += Number(rpcRes.data.reassigned_cards_count || 0)

        const skippedCount = Number(rpcRes.data.skipped_with_cards_count || 0)
        if (skippedCount > 0 && !keepEmployeeId) {
          // Baris yang masih memiliki riwayat KP saat hapus manual (tanpa target penggabungan)
          const { data: stillExisting } = await supabase
            .from('employees')
            .select('id')
            .in('id', chunk)
          const remainingIds = (stillExisting || []).map((r) => r.id)
          if (remainingIds.length > 0) {
            await supabase
              .from('employees')
              .update({
                employee_number: null,
                is_active: false,
              })
              .in('id', remainingIds)
            remainingIds.forEach((id) => deletedSet.add(id))
          }
          const remainingSet = new Set(remainingIds)
          chunk.forEach((id) => {
            if (!remainingSet.has(id)) deletedSet.delete(id)
          })
        } else {
          chunk.forEach((id) => deletedSet.delete(id))
        }
        continue
      }

      // 2. Fallback sisi klien jika migrasi 009 belum dijalankan di Supabase
      if (keepEmployeeId) {
        totalReassignedCards += await reassignEmployeeCardsClientSide(
          keepEmployeeId,
          chunk
        )
      }

      const { data: deletedRows, error } = await supabase
        .from('employees')
        .delete()
        .in('id', chunk)
        .select('id')

      const hardDeletedIds = new Set((deletedRows || []).map((r) => r.id))
      totalPhysicalDeleted += hardDeletedIds.size
      hardDeletedIds.forEach((id) => deletedSet.delete(id))

      const remainingIds = chunk.filter((id) => !hardDeletedIds.has(id))
      if (error || remainingIds.length > 0) {
        const fallbackIds = remainingIds.length > 0 ? remainingIds : chunk
        await supabase
          .from('employees')
          .update({
            employee_number: null,
            is_active: false,
          })
          .in('id', fallbackIds)

        fallbackIds.forEach((id) => deletedSet.add(id))
      }
    }

    targetIds.forEach((id) => {
      delete overlay[id]
    })
    saveEmployeeHrOverlay(overlay)
    saveDeletedEmployeeIds(deletedSet)

    return {
      deletedCount: totalPhysicalDeleted || targetIds.length,
      physicalDeletedCount: totalPhysicalDeleted,
      reassignedCardsCount: totalReassignedCards,
    }
  }

  const store = loadSandboxStore()
  const idSet = new Set(targetIds)
  let reassignedCardsCount = 0

  if (keepEmployeeId) {
    let keepHasCurrent = store.kp_cards.some(
      (c) => c.employee_id === keepEmployeeId && c.lifecycle_status === 'current'
    )
    store.kp_cards = store.kp_cards.map((card) => {
      if (!idSet.has(card.employee_id)) return card
      reassignedCardsCount += 1
      if (card.lifecycle_status === 'current') {
        if (keepHasCurrent) {
          return {
            ...card,
            employee_id: keepEmployeeId,
            lifecycle_status: 'archived',
            archived_at: card.archived_at || new Date().toISOString(),
            archive_reason:
              card.archive_reason ||
              'Digabungkan otomatis karena data karyawan duplikat',
          }
        }
        keepHasCurrent = true
      }
      return {
        ...card,
        employee_id: keepEmployeeId,
        updated_at: new Date().toISOString(),
      }
    })
  }

  store.employees = store.employees.filter((e) => !idSet.has(e.id))
  saveSandboxStore(store)

  targetIds.forEach((id) => {
    delete overlay[id]
    deletedSet.delete(id)
  })
  saveEmployeeHrOverlay(overlay)
  saveDeletedEmployeeIds(deletedSet)

  return {
    deletedCount: targetIds.length,
    physicalDeletedCount: targetIds.length,
    reassignedCardsCount,
  }
}

export async function deleteEmployee(id) {
  if (!id) throw new Error('ID karyawan tidak valid.')
  return deleteEmployeesBatch([id])
}

export async function assignRigToEmployeesBatch(ids = [], rigId, crew = null) {
  const targetIds = Array.from(new Set((ids || []).filter(Boolean)))
  if (targetIds.length === 0) {
    throw new Error('Pilih minimal 1 karyawan.')
  }
  if (!rigId) {
    throw new Error('Rig karyawan wajib dipilih (tidak boleh kosong).')
  }
  const existingEmployees = await fetchEmployees()
  let updatedCount = 0

  for (const id of targetIds) {
    const emp = existingEmployees.find((e) => e.id === id)
    if (!emp) continue
    await updateEmployee(id, {
      full_name: emp.full_name,
      nik: emp.nik || emp.employee_number,
      badge_number: emp.badge_number,
      position: emp.position,
      rig_id: rigId || null,
      crew: crew !== null ? crew : emp.crew,
      is_active: emp.is_active,
      hr_metadata: emp.hr_metadata || {},
    })
    updatedCount += 1
  }

  return { updatedCount }
}

export async function importEmployeesBatch(
  importedRows,
  defaultRigId = null,
  options = {}
) {
  if (!Array.isArray(importedRows) || importedRows.length === 0) {
    throw new Error('Tidak ada baris data karyawan yang valid untuk diimport.')
  }

  // Default: 'replace_newest' -> Jika data karyawan tertimpa, pilih yang terbaru dan data yang lama dihapus
  const onDuplicate = options.onDuplicate || 'replace_newest' // 'replace_newest' | 'replace_all' | 'skip'
  const onProgress =
    typeof options.onProgress === 'function' ? options.onProgress : null
  const { uniqueRows, duplicateInFileCount } =
    deduplicateParsedEmployees(importedRows)
  const totalRows = uniqueRows.length

  if (onProgress) {
    onProgress({
      percent: 0,
      processed: 0,
      total: totalRows,
      currentName: 'Menyiapkan data...',
      insertedCount: 0,
      updatedCount: 0,
      deletedOldCount: 0,
      skippedCount: 0,
      failedCount: 0,
    })
  }

  const allDbEmployees = await fetchEmployees({ includeDeleted: true })
  let unclaimedOldEmployees = allDbEmployees.filter((e) => !e._isSoftDeleted)
  let softDeletedPool = allDbEmployees.filter((e) => Boolean(e._isSoftDeleted))
  const rigs = await fetchRigs()

  let insertedCount = 0
  let updatedCount = 0
  let deletedOldCount = 0
  let skippedCount = 0
  let failedCount = 0
  const failedRows = []
  let createdRigsCount = 0

  // Jika mode 'replace_all': hapus dulu seluruh karyawan lama yang belum memiliki riwayat KP
  if (onDuplicate === 'replace_all' && unclaimedOldEmployees.length > 0) {
    const removableOld = unclaimedOldEmployees.filter(
      (e) => !(e.kp_cards && e.kp_cards.length > 0)
    )
    const removableOldIds = removableOld.map((e) => e.id)
    if (removableOldIds.length > 0) {
      await deleteEmployeesBatch(removableOldIds)
      deletedOldCount += removableOldIds.length
      const removedSet = new Set(removableOldIds)
      unclaimedOldEmployees = unclaimedOldEmployees.filter(
        (e) => !removedSet.has(e.id)
      )
      softDeletedPool = softDeletedPool.concat(removableOld)
    }
  }

  // 1. Pre-resolve Rig sekali per kode Rig unik (menghindari query berulang pada ribuan baris)
  const rigCacheByCompactCode = new Map()
  for (const r of rigs) {
    const compact = String(r.rig_code || '')
      .toUpperCase()
      .replace(/\s+/g, '')
    if (compact) rigCacheByCompactCode.set(compact, r)
  }

  const rigOverlay = loadRigCrewsOverlay()
  let rigOverlayDirty = false
  const fallbackDefaultRigId =
    defaultRigId || rigs.find((r) => r.is_active)?.id || rigs[0]?.id || null

  async function resolveRigForImportRow(row, crew) {
    if (row.rig_code) {
      const codeUpper = row.rig_code.trim().toUpperCase()
      const compactUpper = codeUpper.replace(/\s+/g, '')
      let matchedRig =
        rigCacheByCompactCode.get(compactUpper) ||
        rigs.find(
          (r) =>
            r.rig_code.toUpperCase().replace(/\s+/g, '') === compactUpper ||
            r.rig_name.toUpperCase().replace(/\s+/g, '') === compactUpper ||
            r.rig_name.toUpperCase().includes(codeUpper)
        )

      if (!matchedRig) {
        try {
          matchedRig = await createRig({
            rig_code: compactUpper,
            rig_name: row.rig_name || codeUpper,
            description: 'Rig otomatis terdaftar dari Import Data Karyawan',
            crews: crew
              ? Array.from(new Set([...DEFAULT_RIG_CREWS, crew]))
              : DEFAULT_RIG_CREWS,
          })
          rigs.push(matchedRig)
          rigCacheByCompactCode.set(compactUpper, matchedRig)
          createdRigsCount += 1
        } catch {
          // Abaikan jika gagal membuat rig otomatis
        }
      } else {
        rigCacheByCompactCode.set(compactUpper, matchedRig)
        if (crew && !(matchedRig.crews || []).includes(crew)) {
          const nextCrews = Array.from(
            new Set([...(matchedRig.crews || DEFAULT_RIG_CREWS), crew])
          )
          matchedRig.crews = nextCrews
          rigOverlay[matchedRig.id] = { crews: nextCrews }
          rigOverlayDirty = true
        }
      }

      if (matchedRig) return matchedRig.id
    }
    return fallbackDefaultRigId
  }

  // 2. Kelompokkan baris menjadi skip / update / insert
  const usedDbEmpNumbers = new Set(
    allDbEmployees
      .map((e) => sanitizeIdentifier(e.employee_number))
      .filter(Boolean)
  )

  const updateTasks = []
  const insertTasks = []
  let skippedInvalidCount = 0

  for (let rowIdx = 0; rowIdx < totalRows; rowIdx += 1) {
    const row = uniqueRows[rowIdx]
    const fullName = row.full_name?.trim().replace(/\s+/g, ' ')
    if (!fullName || fullName.length < 2) {
      skippedInvalidCount += 1
      continue
    }

    const nik = sanitizeIdentifier(row.nik || row.employee_number)
    const badgeNumber = sanitizeIdentifier(row.badge_number)
    const rawEmpNum = sanitizeIdentifier(row.employee_number)
    const crew = row.crew ? String(row.crew).trim().toUpperCase() : null
    const resolvedRigId = await resolveRigForImportRow(row, crew)
    const hrMetadata = {
      ...(row.hr_metadata || {}),
      ...(nik ? { nik } : {}),
      ...(row.position ? { jabatan: row.position } : {}),
      ...(crew ? { crew } : {}),
      ...(badgeNumber ? { badge: badgeNumber } : {}),
    }

    const matchedOldList = findAllMatchingExistingEmployees(
      {
        ...row,
        full_name: fullName,
        nik,
        badge_number: badgeNumber,
      },
      unclaimedOldEmployees
    )

    if (matchedOldList.length > 0) {
      const matchedIdsSet = new Set(matchedOldList.map((e) => e.id))
      unclaimedOldEmployees = unclaimedOldEmployees.filter(
        (e) => !matchedIdsSet.has(e.id)
      )

      if (onDuplicate === 'skip') {
        skippedCount += 1
        continue
      }

      const primaryOld =
        matchedOldList.find(
          (e) => Array.isArray(e.kp_cards) && e.kp_cards.length > 0
        ) || matchedOldList[0]

      const extraOldIds = matchedOldList
        .filter((e) => e.id !== primaryOld.id)
        .map((e) => e.id)

      updateTasks.push({
        targetId: primaryOld.id,
        extraOldIds,
        isReactivated: false,
        payload: {
          full_name: fullName,
          nik,
          employee_number: rawEmpNum,
          badge_number: badgeNumber,
          position: row.position || null,
          crew,
          rig_id: resolvedRigId,
          is_active: row.is_active ?? true,
          hr_metadata: hrMetadata,
          replaceFullMetadata: true,
          allowDuplicateIdentifierFallback: true,
          skipOverlaySave: true,
        },
      })
    } else {
      const reusableSoftDeleted = findMatchingExistingEmployee(
        {
          ...row,
          full_name: fullName,
          nik,
          badge_number: badgeNumber,
        },
        softDeletedPool
      )

      if (reusableSoftDeleted) {
        softDeletedPool = softDeletedPool.filter(
          (e) => e.id !== reusableSoftDeleted.id
        )
        updateTasks.push({
          targetId: reusableSoftDeleted.id,
          extraOldIds: [],
          isReactivated: true,
          payload: {
            full_name: fullName,
            nik,
            employee_number: rawEmpNum,
            badge_number: badgeNumber,
            position: row.position || null,
            crew,
            rig_id: resolvedRigId,
            is_active: row.is_active ?? true,
            hr_metadata: hrMetadata,
            replaceFullMetadata: true,
            allowDuplicateIdentifierFallback: true,
            skipOverlaySave: true,
          },
        })
      } else {
        let safeEmpNumber = rawEmpNum
        if (safeEmpNumber && usedDbEmpNumbers.has(safeEmpNumber)) {
          safeEmpNumber = null
        }
        if (safeEmpNumber) {
          usedDbEmpNumbers.add(safeEmpNumber)
        }

        insertTasks.push({
          full_name: fullName,
          nik,
          employee_number: safeEmpNumber,
          badge_number: badgeNumber,
          position: row.position || null,
          crew,
          rig_id: resolvedRigId,
          is_active: row.is_active ?? true,
          hr_metadata: hrMetadata,
          allowDuplicateIdentifierFallback: true,
          skipOverlaySave: true,
        })
      }
    }
  }

  if (rigOverlayDirty) {
    saveRigCrewsOverlay(rigOverlay)
  }

  let processedCount = skippedCount + skippedInvalidCount

  function reportProgress(currentName) {
    if (!onProgress) return
    onProgress({
      percent:
        totalRows > 0
          ? Math.min(100, Math.round((processedCount / totalRows) * 100))
          : 100,
      processed: processedCount,
      total: totalRows,
      currentName: currentName || '-',
      insertedCount,
      updatedCount,
      deletedOldCount,
      skippedCount,
      failedCount,
    })
  }

  reportProgress('Memproses pembaruan & penambahan data...')

  // 3. Jalankan Update & Hapus Duplikat dalam batch paralel kecil
  const updateBatchSize = 10
  for (let i = 0; i < updateTasks.length; i += updateBatchSize) {
    const batch = updateTasks.slice(i, i + updateBatchSize)
    await Promise.all(
      batch.map(async (task) => {
        try {
          if (task.extraOldIds.length > 0) {
            const delRes = await deleteEmployeesBatch(task.extraOldIds, {
              keepEmployeeId: task.targetId,
            })
            deletedOldCount += delRes.deletedCount || task.extraOldIds.length
          }
          await updateEmployee(task.targetId, task.payload)
          if (task.isReactivated) {
            insertedCount += 1
          } else {
            deletedOldCount += 1
            updatedCount += 1
          }
        } catch (err) {
          failedCount += 1
          failedRows.push({
            full_name: task.payload.full_name,
            error: err?.message || 'Gagal memperbarui data karyawan',
          })
        } finally {
          processedCount += 1
        }
      })
    )
    const lastTask = batch[batch.length - 1]
    reportProgress(lastTask?.payload?.full_name)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  // 4. Jalankan Bulk Insert dalam chunk 50 baris sekaligus (super cepat & aman untuk 1.500+ data)
  const insertChunkSize = 50
  if (shouldUseSupabaseLive()) {
    const overlay = loadEmployeeHrOverlay()
    let overlayNeedsSave = false

    for (let i = 0; i < insertTasks.length; i += insertChunkSize) {
      const chunk = insertTasks.slice(i, i + insertChunkSize)
      let bulkSuccessRows = null

      if (dbSupportsExtendedEmployeeCols !== false) {
        const extRows = chunk.map((item) => ({
          full_name: item.full_name,
          employee_number: item.employee_number,
          nik: item.nik,
          badge_number: item.badge_number,
          position: item.position,
          crew: item.crew,
          hr_metadata: item.hr_metadata,
          rig_id: item.rig_id,
          is_active: item.is_active,
        }))
        const extRes = await supabase
          .from('employees')
          .insert(extRows)
          .select('id, full_name')

        if (
          extRes.error &&
          (extRes.error.code === 'PGRST204' ||
            extRes.error.message?.includes('column'))
        ) {
          dbSupportsExtendedEmployeeCols = false
        } else if (!extRes.error && Array.isArray(extRes.data)) {
          dbSupportsExtendedEmployeeCols = true
          bulkSuccessRows = extRes.data
        }
      }

      if (!bulkSuccessRows && dbSupportsExtendedEmployeeCols === false) {
        const basicRows = chunk.map((item) => ({
          full_name: item.full_name,
          employee_number: item.employee_number,
          rig_id: item.rig_id,
          is_active: item.is_active,
        }))
        const basicRes = await supabase
          .from('employees')
          .insert(basicRows)
          .select('id, full_name')

        if (!basicRes.error && Array.isArray(basicRes.data)) {
          bulkSuccessRows = basicRes.data
          basicRes.data.forEach((createdRow, idx) => {
            const srcItem = chunk[idx]
            if (createdRow?.id && srcItem) {
              overlay[createdRow.id] = {
                nik: srcItem.nik,
                position: srcItem.position,
                crew: srcItem.crew,
                badge_number: srcItem.badge_number,
                hr_metadata: srcItem.hr_metadata,
              }
              overlayNeedsSave = true
            }
          })
        }
      }

      if (bulkSuccessRows) {
        unmarkDeletedEmployeeIds(bulkSuccessRows.map((r) => r.id))
        insertedCount += bulkSuccessRows.length
        processedCount += chunk.length
      } else {
        // Fallback per item di dalam chunk jika ada 1 baris bentrok constraint
        for (const item of chunk) {
          try {
            await createEmployee(item)
            insertedCount += 1
          } catch (itemErr) {
            failedCount += 1
            failedRows.push({
              full_name: item.full_name,
              error: itemErr?.message || 'Baris gagal disimpan',
            })
          } finally {
            processedCount += 1
          }
        }
      }

      const lastItem = chunk[chunk.length - 1]
      reportProgress(lastItem?.full_name)
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    if (overlayNeedsSave) {
      saveEmployeeHrOverlay(overlay)
    }
  } else if (insertTasks.length > 0) {
    const store = loadSandboxStore()
    const nowIso = new Date().toISOString()
    for (const item of insertTasks) {
      store.employees.push({
        id: crypto.randomUUID(),
        full_name: item.full_name,
        nik: item.nik,
        employee_number: item.employee_number,
        badge_number: item.badge_number,
        position: item.position,
        crew: item.crew,
        rig_id: item.rig_id,
        is_active: item.is_active,
        hr_metadata: item.hr_metadata,
        created_at: nowIso,
      })
      insertedCount += 1
      processedCount += 1
    }
    saveSandboxStore(store)
    reportProgress(insertTasks[insertTasks.length - 1]?.full_name)
  }

  // Bersihkan baris nonaktif/soft-delete lama yang tidak punya riwayat KP agar database bersih
  const removableOrphanIds = softDeletedPool
    .filter((e) => !(e.kp_cards && e.kp_cards.length > 0))
    .map((e) => e.id)

  if (removableOrphanIds.length > 0) {
    const cleanRes = await deleteEmployeesBatch(removableOrphanIds)
    deletedOldCount += cleanRes.physicalDeletedCount || 0
  }

  const totalSuccess = insertedCount + updatedCount + skippedCount
  const percentImported =
    totalRows > 0 ? Math.round((totalSuccess / totalRows) * 100) : 100

  reportProgress('Selesai')

  return {
    insertedCount,
    updatedCount,
    deletedOldCount,
    skippedCount,
    duplicateInFileCount,
    failedCount,
    failedRows,
    createdRigsCount,
    totalRows,
    totalProcessed: totalSuccess,
    percentImported,
  }
}

export async function cleanupDuplicateEmployees() {
  let rpcDeletedDuplicates = 0
  let rpcDeletedOrphans = 0
  let rpcReassignedCards = 0

  if (shouldUseSupabaseLive()) {
    const rpcRes = await supabase.rpc('cleanup_duplicate_employees')
    if (!rpcRes.error && rpcRes.data) {
      rpcDeletedDuplicates = Number(rpcRes.data.removed_duplicates || 0)
      rpcDeletedOrphans = Number(rpcRes.data.removed_inactive_orphans || 0)
      rpcReassignedCards = Number(rpcRes.data.reassigned_cards || 0)
    }
  }

  // Pengecekan lanjutan sisi aplikasi untuk duplikat & baris hantu nonaktif yang tersisa
  const allEmployees = await fetchEmployees({ includeDeleted: true })
  const activeList = allEmployees.filter((e) => !e._isSoftDeleted)
  const groups = findDuplicateEmployeeGroups(activeList)

  let clientDeletedDuplicates = 0
  let clientReassignedCards = 0

  for (const grp of groups) {
    const dupIds = grp.duplicates.map((d) => d.id)
    if (dupIds.length === 0) continue
    const delRes = await deleteEmployeesBatch(dupIds, {
      keepEmployeeId: grp.keep.id,
    })
    clientDeletedDuplicates += delRes.physicalDeletedCount ?? dupIds.length
    clientReassignedCards += delRes.reassignedCardsCount || 0
  }

  const orphanIds = allEmployees
    .filter(
      (e) =>
        (e._isSoftDeleted || (e.is_active === false && !e.employee_number)) &&
        !(e.kp_cards && e.kp_cards.length > 0)
    )
    .map((e) => e.id)

  let clientDeletedOrphans = 0
  if (orphanIds.length > 0) {
    const orphanRes = await deleteEmployeesBatch(orphanIds)
    clientDeletedOrphans = orphanRes.physicalDeletedCount || 0
  }

  return {
    duplicateGroupsCount: groups.length,
    deletedDuplicatesCount: rpcDeletedDuplicates + clientDeletedDuplicates,
    deletedOrphansCount: rpcDeletedOrphans + clientDeletedOrphans,
    reassignedCardsCount: rpcReassignedCards + clientReassignedCards,
  }
}

// =============================================================================
// KP CARDS REPOSITORY
// =============================================================================
export async function fetchKpCards() {
  const overlayMap = loadEmployeeHrOverlay()
  const fallbackTxs = loadLocalHandoverFallback()

  if (shouldUseSupabaseLive()) {
    let data
    try {
      data = await fetchAllSupabaseRows(() =>
        supabase
          .from('kp_cards')
          .select(
            '*, employee:employees(*), rig:rigs(id, rig_code:rig_name, rig_name), creator:profiles!kp_cards_created_by_fkey(id, full_name), handover_items(*, handover:handover_transactions(id, transaction_number, recipient_name, recipient_identifier, handed_over_at, pickup_date, book_entries, status))'
          )
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
      )
    } catch (error) {
      if (/book_entries|pickup_date/.test(error.message || '')) {
        throw new Error('Jalankan migrasi supabase/migrations/011_handover_book.sql terlebih dahulu di SQL Editor Supabase.', {
          cause: error,
        })
      }
      // Fallback jika tabel handover_items / handover_transactions belum dimigrasi di Supabase
      if (
        error.code === 'PGRST200' ||
        error.message?.includes('handover_items') ||
        error.message?.includes('relationship')
      ) {
        try {
          data = await fetchAllSupabaseRows(() =>
            supabase
              .from('kp_cards')
              .select(
                '*, employee:employees(*), rig:rigs(id, rig_code:rig_name, rig_name), creator:profiles!kp_cards_created_by_fkey(id, full_name)'
              )
              .order('created_at', { ascending: false })
              .order('id', { ascending: false })
          )
        } catch (basicErr) {
          throw new Error(basicErr.message, { cause: basicErr })
        }
      } else {
        throw new Error(error.message, { cause: error })
      }
    }
    return (data || []).map((card) => {
      const effectiveItem = (card.handover_items || []).find(
        (it) =>
          it.is_effective &&
          it.handover?.status === 'completed' &&
          handoverItemIncludesKp(it)
      )
      const fallbackActiveTx = !effectiveItem
        ? fallbackTxs.find(
            (tx) =>
              tx.status === 'completed' &&
              (tx.items || []).some(
                (it) =>
                  it.is_effective !== false &&
                  it.kp_card_id === card.id &&
                  handoverItemIncludesKp(it)
              )
          )
        : null

      return {
        ...card,
        employee: card.employee
          ? enrichEmployeeWithHrOverlay(card.employee, overlayMap)
          : null,
        pickup_status:
          effectiveItem || fallbackActiveTx
            ? 'picked_up'
            : card.received_at
            ? 'waiting_pickup'
            : 'not_received_yet',
        pickup_date: effectiveItem?.handover?.pickup_date || null,
        book_entry: effectiveItem?.handover?.book_entries?.find(row => row.kp_card_id === card.id),
        picked_up_at:
          effectiveItem?.handover?.handed_over_at ||
          fallbackActiveTx?.handed_over_at ||
          null,
        recipient_name:
          effectiveItem?.handover?.recipient_name ||
          fallbackActiveTx?.recipient_name ||
          null,
        recipient_identifier:
          effectiveItem?.handover?.recipient_identifier ||
          fallbackActiveTx?.recipient_identifier ||
          null,
        transaction_number:
          effectiveItem?.handover?.transaction_number ||
          fallbackActiveTx?.transaction_number ||
          null,
        handover_id:
          effectiveItem?.handover?.id || fallbackActiveTx?.id || null,
      }
    })
  }

  const store = loadSandboxStore()
  return store.kp_cards
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((card) => {
      const effectiveItem = store.handover_items.find(
        (it) =>
          it.kp_card_id === card.id &&
          it.is_effective &&
          handoverItemIncludesKp(it)
      )
      const effectiveTx = effectiveItem
        ? store.handover_transactions.find(
            (tx) => tx.id === effectiveItem.handover_id && tx.status === 'completed'
          )
        : null
      const isPickedUp = Boolean(effectiveTx || card.pickup_status === 'picked_up' || card.picked_up_at)
      const rawEmp = store.employees.find((e) => e.id === card.employee_id) || null

      return {
        ...card,
        pickup_status: isPickedUp
          ? 'picked_up'
          : card.received_at
          ? 'waiting_pickup'
          : 'not_received_yet',
        pickup_date: effectiveTx?.pickup_date || null,
        book_entry: effectiveTx?.book_entries?.find(row => row.kp_card_id === card.id),
        picked_up_at: effectiveTx?.handed_over_at || card.picked_up_at || null,
        recipient_name: effectiveTx?.recipient_name || card.recipient_name || null,
        transaction_number: effectiveTx?.transaction_number || card.transaction_number || null,
        handover_id: effectiveTx?.id || card.handover_id || null,
        employee: rawEmp ? enrichEmployeeWithHrOverlay(rawEmp, overlayMap) : null,
        rig: store.rigs.find((r) => r.id === card.rig_id) || null,
        creator: store.profiles.find((p) => p.id === card.created_by) || {
          full_name: 'Petugas Administrasi',
        },
      }
    })
}

export async function createKpCard(payload, actorId) {
  const employeeId = payload.employee_id
  const rigId = payload.rig_id
  const docType = ['KP', 'Badge', 'SWP', 'LOP'].includes(payload.document_type)
    ? payload.document_type
    : 'KP'
  const permitNumber = payload.permit_number?.trim()
  const issuedAt = payload.issued_at || null
  const expiredAt = payload.expired_at
  const receivedAt = payload.received_at
    ? new Date(payload.received_at).toISOString()
    : new Date().toISOString()
  const notes = payload.notes?.trim() || null

  if (!employeeId) throw new Error('Karyawan wajib dipilih.')
  if (!rigId) throw new Error('Rig asal wajib dipilih.')
  if (!permitNumber || permitNumber.length < 2) {
    throw new Error(`Nomor ${docType === 'KP' ? 'Kartu' : docType} wajib diisi.`)
  }
  if (!expiredAt) throw new Error(`Tanggal Expired ${docType} wajib diisi.`)
  if (issuedAt && expiredAt < issuedAt) {
    throw new Error('Tanggal Expired tidak boleh lebih awal dari Tanggal Terbit.')
  }

  if (shouldUseSupabaseLive()) {
    let { data, error } = await supabase
      .from('kp_cards')
      .insert({
        employee_id: employeeId,
        rig_id: rigId,
        document_type: docType,
        permit_number: permitNumber,
        issued_at: issuedAt,
        expired_at: expiredAt,
        received_at: receivedAt,
        lifecycle_status: 'current',
        notes,
        created_by: actorId,
      })
      .select()
      .single()

    if (
      error &&
      (error.code === 'PGRST204' || error.message?.includes('document_type'))
    ) {
      const retry = await supabase
        .from('kp_cards')
        .insert({
          employee_id: employeeId,
          rig_id: rigId,
          permit_number: permitNumber,
          issued_at: issuedAt,
          expired_at: expiredAt,
          received_at: receivedAt,
          lifecycle_status: 'current',
          notes,
          created_by: actorId,
        })
        .select()
        .single()
      data = retry.data
      error = retry.error
    }

    if (error) {
      if (error.message?.includes('uq_kp_cards_one_current_per_employee')) {
        throw new Error(
          `Karyawan ini masih memiliki dokumen ${docType} berstatus Aktif. Jika menambahkan jenis dokumen berbeda, jalankan migrasi supabase/migrations/012_multi_document_per_employee.sql di SQL Editor Supabase.`
        )
      }
      if (error.message?.includes('uq_kp_cards_active_permit')) {
        throw new Error(
          `Nomor "${permitNumber}" sedang aktif pada dokumen lain. Pastikan tidak terjadi pencatatan ganda.`
        )
      }
      throw new Error(error.message)
    }
    return data
  }

  const store = loadSandboxStore()

  // Cek duplikat dokumen aktif dengan jenis yang sama untuk karyawan yang sama
  const existingEmpCard = store.kp_cards.find(
    (c) =>
      c.employee_id === employeeId &&
      (c.document_type || 'KP') === docType &&
      c.lifecycle_status === 'current'
  )
  if (existingEmpCard) {
    throw new Error(
      `Karyawan ini sudah memiliki dokumen ${docType} aktif (${existingEmpCard.permit_number}).`
    )
  }

  // Cek duplikat nomor permit aktif
  const existingPermit = store.kp_cards.find(
    (c) =>
      c.lifecycle_status === 'current' &&
      c.permit_number.toUpperCase() === permitNumber.toUpperCase()
  )
  if (existingPermit) {
    throw new Error(
      `Nomor Permit "${permitNumber}" sudah terdaftar sebagai kartu aktif.`
    )
  }

  const nextNum = store.kp_cards.length + 1
  const newCard = {
    id: crypto.randomUUID(),
    card_code: `KP-2026-${String(nextNum).padStart(5, '0')}`,
    employee_id: employeeId,
    rig_id: rigId,
    permit_number: permitNumber,
    issued_at: issuedAt,
    expired_at: expiredAt,
    received_at: receivedAt,
    previous_card_id: null,
    lifecycle_status: 'current',
    pickup_status: 'waiting_pickup',
    picked_up_at: null,
    recipient_name: null,
    notes,
    created_by: actorId || '00000000-0000-4000-8000-000000000001',
    created_at: new Date().toISOString(),
  }

  store.kp_cards.unshift(newCard)
  appendSandboxAudit(store, {
    actor_id: actorId,
    action: 'KP_CREATED',
    entity_name: 'kp_cards',
    entity_id: newCard.id,
    summary: `Menambahkan Kartu Pengemudi baru: ${newCard.permit_number}`,
    new_data: { permit_number: newCard.permit_number, expired_at: newCard.expired_at },
  })

  saveSandboxStore(store)
  return newCard
}

export async function updateKpCard(id, payload) {
  const permitNumber = payload.permit_number?.trim()
  if (!permitNumber || permitNumber.length < 2) {
    throw new Error('Nomor Permit KP wajib diisi.')
  }
  if (!payload.expired_at) {
    throw new Error('Tanggal Expired KP wajib diisi.')
  }
  if (payload.issued_at && payload.expired_at < payload.issued_at) {
    throw new Error('Tanggal Expired tidak boleh lebih awal dari Tanggal Terbit.')
  }

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('kp_cards')
      .update({
        employee_id: payload.employee_id,
        rig_id: payload.rig_id,
        permit_number: permitNumber,
        issued_at: payload.issued_at || null,
        expired_at: payload.expired_at,
        notes: payload.notes?.trim() || null,
      })
      .eq('id', id)
      .select()
      .single()

    if (error) throw new Error(error.message)
    return data
  }

  const store = loadSandboxStore()
  const idx = store.kp_cards.findIndex((c) => c.id === id)
  if (idx === -1) throw new Error('Data Kartu Pengemudi tidak ditemukan.')

  const duplicatePermit = store.kp_cards.find(
    (c) =>
      c.id !== id &&
      c.lifecycle_status === 'current' &&
      c.permit_number.toUpperCase() === permitNumber.toUpperCase()
  )
  if (duplicatePermit) {
    throw new Error(`Nomor Permit "${permitNumber}" sudah dipakai oleh kartu aktif lain.`)
  }

  const oldSnapshot = { ...store.kp_cards[idx] }
  store.kp_cards[idx] = {
    ...store.kp_cards[idx],
    employee_id: payload.employee_id,
    rig_id: payload.rig_id,
    permit_number: permitNumber,
    issued_at: payload.issued_at || null,
    expired_at: payload.expired_at,
    notes: payload.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  }
  appendSandboxAudit(store, {
    action: 'KP_UPDATED',
    entity_name: 'kp_cards',
    entity_id: id,
    summary: `Memperbarui data Kartu Pengemudi: ${permitNumber}`,
    old_data: { permit_number: oldSnapshot.permit_number, expired_at: oldSnapshot.expired_at },
    new_data: { permit_number: permitNumber, expired_at: payload.expired_at },
  })
  saveSandboxStore(store)
  return store.kp_cards[idx]
}

export async function archiveKpCard(id, archiveReason) {
  const reason = archiveReason?.trim()
  if (!reason || reason.length < 5) {
    throw new Error('Alasan pengarsipan wajib diisi (minimal 5 karakter).')
  }

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('kp_cards')
      .update({
        lifecycle_status: 'archived',
        archived_at: new Date().toISOString(),
        archive_reason: reason,
      })
      .eq('id', id)
      .select()
      .single()

    if (error) throw new Error(error.message)
    return data
  }

  const store = loadSandboxStore()
  const idx = store.kp_cards.findIndex((c) => c.id === id)
  if (idx === -1) throw new Error('Kartu tidak ditemukan.')

  store.kp_cards[idx] = {
    ...store.kp_cards[idx],
    lifecycle_status: 'archived',
    archived_at: new Date().toISOString(),
    archive_reason: reason,
  }
  appendSandboxAudit(store, {
    action: 'KP_ARCHIVED',
    entity_name: 'kp_cards',
    entity_id: id,
    summary: `Mengarsipkan Kartu Pengemudi: ${store.kp_cards[idx].permit_number}`,
    reason,
  })
  saveSandboxStore(store)
  return store.kp_cards[idx]
}

// =============================================================================
// PROFILES & USER ACCESS REPOSITORY
// =============================================================================
export async function fetchProfiles() {
  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw new Error(error.message)
    return (data || []).map((row) => {
      const cleanUser = String(row.username || row.email || '')
        .split('@')[0]
        .trim()
        .toLowerCase()
      return {
        ...row,
        username: cleanUser || 'user',
        email: cleanUser || 'user',
      }
    })
  }

  const store = loadSandboxStore()
  return store.profiles
}

export async function updateUserAccess(targetUserId, newRole, isActive) {
  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase.rpc('admin_update_user_access', {
      p_target_user_id: targetUserId,
      p_new_role: newRole,
      p_is_active: isActive,
    })
    if (!error) return data

    // Fallback langsung jika fungsi RPC belum diperbarui
    const { data: fallbackData, error: fallbackError } = await supabase
      .from('profiles')
      .update({
        role: newRole,
        is_active: isActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUserId)
      .select('*')
      .maybeSingle()

    if (fallbackError) throw new Error(error.message || fallbackError.message)
    return fallbackData
  }

  const store = loadSandboxStore()
  const idx = store.profiles.findIndex((p) => p.id === targetUserId)
  if (idx === -1) throw new Error('Profil pengguna tidak ditemukan.')

  const oldProfile = { ...store.profiles[idx] }
  store.profiles[idx] = {
    ...store.profiles[idx],
    role: newRole,
    is_active: isActive,
    updated_at: new Date().toISOString(),
  }
  appendSandboxAudit(store, {
    actor_role: 'system_admin',
    action: 'USER_ACCESS_CHANGED',
    entity_name: 'profiles',
    entity_id: targetUserId,
    summary: `Mengubah hak akses ${oldProfile.full_name} menjadi role ${newRole} (${isActive ? 'Aktif' : 'Nonaktif'})`,
    old_data: { role: oldProfile.role, is_active: oldProfile.is_active },
    new_data: { role: newRole, is_active: isActive },
  })
  saveSandboxStore(store)
  return store.profiles[idx]
}

export async function updateUserProfileDetails(
  targetUserId,
  { fullName, username, role = 'admin', isActive = true }
) {
  const cleanName = String(fullName || '').trim()
  const cleanUsername = String(username || '')
    .split('@')[0]
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')

  if (!cleanName || cleanName.length < 2) {
    throw new Error('Nama lengkap wajib diisi (minimal 2 karakter).')
  }
  if (!cleanUsername || cleanUsername.length < 3) {
    throw new Error('Username wajib diisi (minimal 3 karakter).')
  }

  if (shouldUseSupabaseLive()) {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'admin_manage_user_profile',
      {
        p_target_user_id: targetUserId,
        p_full_name: cleanName,
        p_username: cleanUsername,
        p_new_role: role,
        p_is_active: isActive,
      }
    )
    if (!rpcErr && rpcData) return rpcData

    const { data, error } = await supabase
      .from('profiles')
      .update({
        full_name: cleanName,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUserId)
      .select('*')
      .maybeSingle()

    if (error) throw new Error(rpcErr?.message || error.message)
    return data
  }

  const store = loadSandboxStore()
  const idx = store.profiles.findIndex((p) => p.id === targetUserId)
  if (idx === -1) throw new Error('Profil pengguna tidak ditemukan.')
  store.profiles[idx] = {
    ...store.profiles[idx],
    full_name: cleanName,
    username: cleanUsername,
    email: cleanUsername,
    role,
    is_active: isActive,
    updated_at: new Date().toISOString(),
  }
  saveSandboxStore(store)
  return store.profiles[idx]
}

export async function deleteUserProfile(targetUserId) {
  if (shouldUseSupabaseLive()) {
    const { error: rpcErr } = await supabase.rpc('admin_delete_user_profile', {
      p_target_user_id: targetUserId,
    })
    if (!rpcErr) return true

    const { error } = await supabase
      .from('profiles')
      .delete()
      .eq('id', targetUserId)
    if (error) throw new Error(rpcErr?.message || error.message)
    return true
  }

  const store = loadSandboxStore()
  store.profiles = (store.profiles || []).filter((p) => p.id !== targetUserId)
  saveSandboxStore(store)
  return true
}

// =============================================================================
// HANDOVER TRANSACTIONS REPOSITORY (INDIVIDU & MASSAL + FOTO PENYERAHAN KP)
// =============================================================================
const HANDOVER_PHOTO_CACHE_KEY = 'serah_terima_kp_handover_photos_v1'
const HANDOVER_LOCAL_FALLBACK_KEY = 'serah_terima_kp_handover_tx_fallback_v1'

function loadLocalHandoverFallback() {
  try {
    const raw = localStorage.getItem(HANDOVER_LOCAL_FALLBACK_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveLocalHandoverFallback(list) {
  try {
    localStorage.setItem(
      HANDOVER_LOCAL_FALLBACK_KEY,
      JSON.stringify(Array.isArray(list) ? list : [])
    )
  } catch {
    // ignore storage quota errors
  }
}

function loadHandoverPhotoCache() {
  try {
    const raw = localStorage.getItem(HANDOVER_PHOTO_CACHE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function bookItems(tx, legacyItems) {
  if (!Array.isArray(tx.book_entries)) return legacyItems
  return tx.book_entries.map(entry => ({
    ...entry,
    is_effective: tx.status === 'completed',
    rig_code: entry.bms,
    rig_name: entry.bms,
  }))
}

export async function fetchHandoverTransactions() {
  const overlayMap = loadEmployeeHrOverlay()
  const photoCache = loadHandoverPhotoCache()
  const fallbackTxs = loadLocalHandoverFallback().map((tx) => {
    const resolvedPhoto =
      tx.photo_url ||
      tx.signature_data_url ||
      photoCache[tx.signature_storage_path] ||
      null
    return {
      ...tx,
      photo_url: resolvedPhoto,
      signature_data_url: resolvedPhoto,
    }
  })

  if (shouldUseSupabaseLive()) {
    const rows = await fetchAllSupabaseRows(() => supabase
      .from('handover_transactions')
      .select(
        '*, officer:profiles!handover_transactions_handed_over_by_fkey(id, full_name), items:handover_items(*, card:kp_cards(id, card_code, permit_number, expired_at, employee:employees(*), rig:rigs(rig_code:rig_name, rig_name)))'
      )
      .order('created_at', { ascending: false })
      .order('id', { ascending: false }))
    const storagePaths = Array.from(
      new Set(
        rows
          .map((tx) => tx.signature_storage_path)
          .filter((p) => Boolean(p && !p.startsWith('sandbox/')))
      )
    )

    const signedUrlMap = {}
    if (storagePaths.length > 0) {
      try {
        const { data: signedList } = await supabase.storage
          .from('handover-signatures')
          .createSignedUrls(storagePaths, 3600)
        for (const entry of signedList || []) {
          if (entry?.path && entry?.signedUrl) {
            signedUrlMap[entry.path] = entry.signedUrl
          }
        }
      } catch {
        // Gunakan cache foto lokal jika gagal memuat signed URL
      }
    }

    const mappedDbRows = rows.map((tx) => {
      const resolvedPhotoUrl =
        signedUrlMap[tx.signature_storage_path] ||
        photoCache[tx.signature_storage_path] ||
        tx.signature_data_url ||
        null

      return {
        ...tx,
        photo_url: resolvedPhotoUrl,
        signature_data_url: resolvedPhotoUrl,
        handed_over_by_name: tx.officer?.full_name || 'Admin KP',
        items: bookItems(tx, (tx.items || []).map((it) => {
          const enrichedEmp = it.card?.employee
            ? enrichEmployeeWithHrOverlay(it.card.employee, overlayMap)
            : null
          return {
            id: it.id,
            documents: it.documents,
            includes_kp: it.includes_kp,
            kp_card_id: it.kp_card_id,
            is_effective: it.is_effective,
            card_code: it.card?.card_code,
            permit_number: it.card?.permit_number,
            expired_at: it.card?.expired_at,
            employee_name: enrichedEmp?.full_name || it.card?.employee?.full_name,
            employee_nik: enrichedEmp?.nik || null,
            employee_badge: enrichedEmp?.badge_number || null,
            rig_code: it.card?.rig?.rig_code,
            rig_name: it.card?.rig?.rig_name,
          }
        })),
      }
    })

    const dbIds = new Set(mappedDbRows.map((r) => r.id))
    return [
      ...mappedDbRows,
      ...fallbackTxs.filter((ft) => !dbIds.has(ft.id)),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  }

  const store = loadSandboxStore()
  return store.handover_transactions
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((tx) => {
      const txItems = store.handover_items
        .filter((it) => it.handover_id === tx.id)
        .map((it) => {
          const card = store.kp_cards.find((c) => c.id === it.kp_card_id)
          const rawEmp = store.employees.find((e) => e.id === card?.employee_id)
          const emp = rawEmp ? enrichEmployeeWithHrOverlay(rawEmp, overlayMap) : null
          const rig = store.rigs.find((r) => r.id === card?.rig_id)
          return {
            ...it,
            card_code: card?.card_code || '-',
            permit_number: card?.permit_number || '-',
            expired_at: card?.expired_at || null,
            employee_name: emp?.full_name || '-',
            employee_nik: emp?.nik || null,
            employee_badge: emp?.badge_number || null,
            rig_code: rig?.rig_code || '-',
            rig_name: rig?.rig_name || '-',
          }
        })
      const resolvedPhotoUrl =
        tx.photo_url ||
        tx.signature_data_url ||
        photoCache[tx.signature_storage_path] ||
        null
      return {
        ...tx,
        photo_url: resolvedPhotoUrl,
        signature_data_url: resolvedPhotoUrl,
        items: bookItems(tx, txItems),
      }
    })
}

export const BOOK_DOCUMENTS = ['Badge', 'SWP', 'LOP', 'KP']

function validBookDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value
}

export async function completeHandoverTransaction({
  clientRequestId, selectedItems, pickupDate = getTodayWibString(),
  recipientName, recipientKtp, recipientBadge, photoDataUrl, notes, actorProfile,
}) {
  const cleanRecipient = recipientName?.trim()
  const ktp = String(recipientKtp || '').trim()
  const badge = String(recipientBadge || '').trim()
  if (!cleanRecipient) throw new Error('Nama bus driver wajib diisi.')
  if (ktp && !/^\d{16}$/.test(ktp)) throw new Error('KTP harus 16 digit atau kosong.')
  const formattedRecipientIdentifier = [
    ktp && 'KTP: ' + ktp, badge && 'Badge: ' + badge
  ].filter(Boolean).join(' | ') || 'Tidak tercatat'
  if (!validBookDate(pickupDate) || pickupDate > getTodayWibString())
    throw new Error('Periksa tanggal pengambilan.')
  if (!/^data:image\/(jpeg|png|webp);base64,/i.test(photoDataUrl || ''))
    throw new Error('Lampirkan foto bus driver (JPG, PNG, atau WebP).')
  if (!selectedItems?.length) throw new Error('Pilih karyawan terlebih dahulu.')
  const employees = new Set()
  const entries = selectedItems.map(item => {
    const docs = BOOK_DOCUMENTS.filter(d => item.documents?.includes(d))
    const hasKp = docs.includes('KP')
    const name = item.employeeName
    if (!item.employeeId || employees.has(item.employeeId))
      throw new Error('Karyawan tidak ditemukan atau dipilih dua kali.')
    employees.add(item.employeeId)
    if (!item.bms?.trim()) throw new Error('Lengkapi BMS untuk ' + name)
    if (!docs.length || !Array.isArray(item.documents) || docs.length !== item.documents.length)
      throw new Error('Pilih dokumen untuk ' + name)
    if (!docs.includes(item.expiryDocument) || (docs.includes('Badge') && item.expiryDocument !== 'Badge')
        || !validBookDate(item.expiredAt))
      throw new Error('Periksa tanggal kedaluwarsa untuk ' + name)
    if (hasKp && !item.kpCardId) throw new Error('KP belum tersedia untuk ' + name)
    return {
      employee_id: item.employeeId, employee_name: name, bms: item.bms.trim(),
      documents: docs, expiry_document: item.expiryDocument, expired_at: item.expiredAt,
      includes_kp: hasKp, kp_card_id: hasKp ? item.kpCardId : null,
      permit_number: hasKp ? item.permitNumber : null
    }
  })
  const uniqueCardIds = entries.filter(e => e.includes_kp).map(e => e.kp_card_id)
  const resolvedPhotoDataUrl = photoDataUrl
  if (shouldUseSupabaseLive()) {
    const reqId = clientRequestId || crypto.randomUUID()
    const blob = await (await fetch(photoDataUrl)).blob()
    const storagePath = actorProfile.id + '/' + reqId + '/' + crypto.randomUUID() + '.' + blob.type.split('/')[1]
    const bucket = supabase.storage.from('handover-signatures')
    const {error: uploadError} = await bucket.upload(storagePath, blob, {contentType: blob.type, upsert:false})
    if (uploadError) throw new Error('Foto gagal diunggah. ' + uploadError.message)
    const {data, error} = await supabase.rpc('save_handover_book', {
      p_client_request_id: reqId, p_entries: entries, p_pickup_date: pickupDate,
      p_recipient_name: cleanRecipient, p_recipient_identifier: formattedRecipientIdentifier,
      p_signature_path: storagePath, p_notes: notes?.trim() || null,
    })
    // Jangan hapus bukti bila koneksi putus dan hasil commit belum diketahui.
    if ((error && /^[A-Z0-9]{5}$/.test(error.code || '')) ||
        (data?.photo_path && data.photo_path !== storagePath)) {
      try { await bucket.remove([storagePath]) } catch { /* pembersihan best effort */ }
    }
    if (error || !data?.id) throw new Error(error?.message || 'Transaksi belum terkonfirmasi. Coba lagi.')
    return data
  }

  // Eksekusi Atomik di Mode Pengujian Lokal (Sandbox)
  const store = loadSandboxStore()
  const reqId = clientRequestId || crypto.randomUUID()

  // 1. Cek Idempotency
  const existingTx = store.handover_transactions.find(
    (t) => t.client_request_id === reqId
  )
  if (existingTx) return existingTx

  const todayWib = getTodayWibString()

  // 2. Validasi seluruh kartu sebelum menyimpan apa pun (All-or-Nothing)
  for (const cardId of uniqueCardIds) {
    const card = store.kp_cards.find((c) => c.id === cardId)
    const row = entries.find(e => e.kp_card_id === cardId)
    if (!card || row.employee_id !== card.employee_id || !card.received_at ||
        (row.expiry_document === 'KP' && row.expired_at !== card.expired_at)) {
      throw new Error('KP belum tersedia atau datanya berubah. Muat ulang halaman.')
    }
    const emp = store.employees.find((e) => e.id === card.employee_id)
    if (card.lifecycle_status !== 'current') {
      throw new Error(
        `Kartu ${card.permit_number} (${emp?.full_name || ''}) tidak berstatus aktif.`
      )
    }
    if (card.pickup_status === 'picked_up' || card.picked_up_at || store.handover_items.some(
      it => it.kp_card_id === cardId && it.is_effective && handoverItemIncludesKp(it)
    )) {
      throw new Error(
        `Kartu ${card.permit_number} milik ${emp?.full_name || ''} sudah diserahkan sebelumnya. Tidak boleh ada dua penyerahan aktif untuk kartu yang sama.`
      )
    }
    if (card.expired_at < todayWib) {
      throw new Error(
        `Kartu ${card.permit_number} milik ${emp?.full_name || ''} telah EXPIRED (${card.expired_at}). Sesuai aturan keselamatan, kartu expired ditahan dan tidak dapat diserahkan.`
      )
    }
  }

  // 3. Simpan Transaksi Selesai & Perbarui Status Kartu Secara Atomik
  const seqNum = store.handover_transactions.length + 1
  const txNumber = `STK/${todayWib.replace(/-/g, '')}/${String(seqNum).padStart(4, '0')}`
  const nowIso = new Date().toISOString()

  const newTx = {
    id: crypto.randomUUID(),
    transaction_number: txNumber,
    pickup_date: pickupDate,
    book_entries: entries,
    client_request_id: reqId,
    recipient_name: cleanRecipient,
    recipient_identifier: formattedRecipientIdentifier,
    handed_over_by: actorProfile?.id || '00000000-0000-4000-8000-000000000001',
    handed_over_by_name: actorProfile?.full_name || 'Admin KP',
    handed_over_at: nowIso,
    signature_storage_path: `sandbox/handover-photos/${reqId}.png`,
    photo_url: resolvedPhotoDataUrl,
    signature_data_url: resolvedPhotoDataUrl,
    notes: notes?.trim() || null,
    status: 'completed',
    cancellation_reason: null,
    cancelled_at: null,
    created_at: nowIso,
  }

  store.handover_transactions.unshift(newTx)

  for (const cardId of uniqueCardIds) {
    store.handover_items.push({
      id: crypto.randomUUID(),
      handover_id: newTx.id,
      documents: entries.find(e => e.kp_card_id === cardId).documents,
      includes_kp: true,
      kp_card_id: cardId,
      is_effective: true,
      created_at: nowIso,
    })

    const cardIdx = store.kp_cards.findIndex((c) => c.id === cardId)
    if (cardIdx !== -1) {
      store.kp_cards[cardIdx] = {
        ...store.kp_cards[cardIdx],
        pickup_status: 'picked_up',
        picked_up_at: nowIso,
        recipient_name: cleanRecipient,
        updated_at: nowIso,
      }
    }
  }

  appendSandboxAudit(store, {
    actor_id: actorProfile?.id,
    actor_name: actorProfile?.full_name || 'Admin KP',
    actor_role: actorProfile?.role || 'admin',
    action: 'HANDOVER_COMPLETED',
    entity_name: 'handover_transactions',
    entity_id: newTx.id,
    summary: `Mencatat dokumen ${entries.length} karyawan kepada ${cleanRecipient}`,
    new_data: {
      recipient_name: cleanRecipient,
      cards_count: uniqueCardIds.length,
    },
  })

  saveSandboxStore(store)
  return newTx
}

export async function cancelHandoverTransaction(handoverId, reason) {
  const cleanReason = reason?.trim()
  if (!cleanReason || cleanReason.length < 5) {
    throw new Error('Alasan pembatalan transaksi wajib diisi (minimal 5 karakter).')
  }

  // Cek apakah transaksi berada di fallback lokal terlebih dahulu
  const fallbackList = loadLocalHandoverFallback()
  const fbIdx = fallbackList.findIndex((t) => t.id === handoverId)
  if (fbIdx !== -1) {
    fallbackList[fbIdx] = {
      ...fallbackList[fbIdx],
      status: 'cancelled',
      cancellation_reason: cleanReason,
      cancelled_at: new Date().toISOString(),
      items: (fallbackList[fbIdx].items || []).map((it) => ({
        ...it,
        is_effective: false,
      })),
    }
    saveLocalHandoverFallback(fallbackList)
    return fallbackList[fbIdx]
  }

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase.rpc('cancel_handover', {
      p_handover_id: handoverId,
      p_reason: cleanReason,
    })
    if (error) throw new Error(error.message)
    return data
  }

  const store = loadSandboxStore()
  const txIdx = store.handover_transactions.findIndex((t) => t.id === handoverId)
  if (txIdx === -1) throw new Error('Transaksi tidak ditemukan.')
  if (store.handover_transactions[txIdx].status === 'cancelled') {
    throw new Error('Transaksi ini sudah dibatalkan sebelumnya.')
  }

  const nowIso = new Date().toISOString()
  store.handover_transactions[txIdx] = {
    ...store.handover_transactions[txIdx],
    status: 'cancelled',
    cancellation_reason: cleanReason,
    cancelled_at: nowIso,
  }

  // Nonaktifkan item dan kembalikan kartu ke daftar Menunggu Penjemputan
  store.handover_items = store.handover_items.map((item) => {
    if (item.handover_id === handoverId) {
      const cardIdx = store.kp_cards.findIndex((c) => c.id === item.kp_card_id)
      if (cardIdx !== -1) {
        store.kp_cards[cardIdx] = {
          ...store.kp_cards[cardIdx],
          pickup_status: 'waiting_pickup',
          picked_up_at: null,
          recipient_name: null,
        }
      }
      return { ...item, is_effective: false }
    }
    return item
  })

  appendSandboxAudit(store, {
    action: 'HANDOVER_CANCELLED',
    entity_name: 'handover_transactions',
    entity_id: handoverId,
    summary: `Membatalkan serah terima kepada ${store.handover_transactions[txIdx].recipient_name}`,
    reason: cleanReason,
  })

  saveSandboxStore(store)
  return store.handover_transactions[txIdx]
}

// =============================================================================
// KP RENEWAL & REPLACEMENT REPOSITORY (PERPANJANGAN & PENGGANTIAN KARTU)
// =============================================================================
export async function fetchRenewalCases() {
  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('kp_renewal_cases')
      .select(
        '*, card:kp_cards!kp_renewal_cases_kp_card_id_fkey(id, card_code, permit_number, expired_at, lifecycle_status, employee:employees(full_name), rig:rigs(rig_code:rig_name, rig_name)), replacement:kp_cards!kp_renewal_cases_replacement_card_id_fkey(id, card_code, permit_number, expired_at)'
      )
      .order('created_at', { ascending: false })

    if (error) throw new Error(error.message)
    return data || []
  }

  const store = loadSandboxStore()
  return store.kp_renewal_cases
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map((rc) => {
      const card = store.kp_cards.find((c) => c.id === rc.kp_card_id)
      const emp = store.employees.find((e) => e.id === card?.employee_id)
      const rig = store.rigs.find((r) => r.id === card?.rig_id)
      const replacement = store.kp_cards.find((c) => c.id === rc.replacement_card_id)
      return {
        ...rc,
        card: card
          ? {
              ...card,
              employee: emp || null,
              rig: rig || null,
            }
          : null,
        replacement: replacement || null,
      }
    })
}

export async function upsertRenewalCase({ kpCardId, status, notes, actorId }) {
  if (!kpCardId) throw new Error('Kartu KP wajib dipilih.')
  if (!notes || notes.trim().length < 3) {
    throw new Error('Catatan tindak lanjut perpanjangan wajib diisi.')
  }

  if (shouldUseSupabaseLive()) {
    const { data: existing } = await supabase
      .from('kp_renewal_cases')
      .select('id')
      .eq('kp_card_id', kpCardId)
      .in('status', ['open', 'in_progress', 'waiting_replacement'])
      .maybeSingle()

    if (existing) {
      const { data, error } = await supabase
        .from('kp_renewal_cases')
        .update({ status, notes: notes.trim() })
        .eq('id', existing.id)
        .select()
        .single()
      if (error) throw new Error(error.message)
      return data
    }

    const { data, error } = await supabase
      .from('kp_renewal_cases')
      .insert({
        kp_card_id: kpCardId,
        status: status || 'in_progress',
        notes: notes.trim(),
        created_by: actorId,
      })
      .select()
      .single()
    if (error) throw new Error(error.message)
    return data
  }

  const store = loadSandboxStore()
  const existingIdx = store.kp_renewal_cases.findIndex(
    (rc) =>
      rc.kp_card_id === kpCardId &&
      ['open', 'in_progress', 'waiting_replacement'].includes(rc.status)
  )

  if (existingIdx !== -1) {
    store.kp_renewal_cases[existingIdx] = {
      ...store.kp_renewal_cases[existingIdx],
      status,
      notes: notes.trim(),
      updated_at: new Date().toISOString(),
    }
    saveSandboxStore(store)
    return store.kp_renewal_cases[existingIdx]
  }

  const newCase = {
    id: crypto.randomUUID(),
    kp_card_id: kpCardId,
    status: status || 'in_progress',
    started_at: new Date().toISOString(),
    completed_at: null,
    replacement_card_id: null,
    notes: notes.trim(),
    created_by: actorId || '00000000-0000-4000-8000-000000000001',
    created_at: new Date().toISOString(),
  }
  store.kp_renewal_cases.unshift(newCase)
  saveSandboxStore(store)
  return newCase
}

export async function issueReplacementKpCard({
  oldCardId,
  permitNumber,
  issuedAt,
  expiredAt,
  receivedAt,
  notes,
  actorId,
}) {
  if (!oldCardId) throw new Error('Referensi kartu lama wajib ada.')
  if (!permitNumber || permitNumber.trim().length < 2) {
    throw new Error('Nomor Permit kartu baru wajib diisi.')
  }
  if (!expiredAt) throw new Error('Tanggal Expired kartu baru wajib diisi.')

  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase.rpc('issue_replacement_card', {
      p_old_card_id: oldCardId,
      p_permit_number: permitNumber.trim(),
      p_issued_at: issuedAt || null,
      p_expired_at: expiredAt,
      p_received_at: receivedAt
        ? new Date(receivedAt).toISOString()
        : new Date().toISOString(),
      p_notes: notes?.trim() || null,
    })
    if (error) throw new Error(error.message)
    return data
  }

  const store = loadSandboxStore()
  const oldIdx = store.kp_cards.findIndex((c) => c.id === oldCardId)
  if (oldIdx === -1) throw new Error('Kartu lama tidak ditemukan.')
  const oldCard = store.kp_cards[oldIdx]

  if (oldCard.lifecycle_status !== 'current') {
    throw new Error('Kartu ini sudah digantikan atau diarsipkan sebelumnya.')
  }

  const nowIso = new Date().toISOString()

  // 1. Tandai kartu lama sebagai replaced tanpa mengubah tanggal expired historisnya
  store.kp_cards[oldIdx] = {
    ...oldCard,
    lifecycle_status: 'replaced',
    replaced_at: nowIso,
    updated_at: nowIso,
  }

  // 2. Buat record kartu baru yang merujuk ke previous_card_id = oldCard.id
  // Nomor permit BOLEH sama dengan kartu lama sesuai aturan bisnis PHR
  const nextNum = store.kp_cards.length + 1
  const newCard = {
    id: crypto.randomUUID(),
    card_code: `KP-2026-${String(nextNum).padStart(5, '0')}`,
    employee_id: oldCard.employee_id,
    rig_id: oldCard.rig_id,
    permit_number: permitNumber.trim(),
    issued_at: issuedAt || getTodayWibString(),
    expired_at: expiredAt,
    received_at: receivedAt ? new Date(receivedAt).toISOString() : nowIso,
    previous_card_id: oldCard.id,
    lifecycle_status: 'current',
    pickup_status: 'waiting_pickup',
    picked_up_at: null,
    recipient_name: null,
    notes:
      notes?.trim() ||
      `Kartu perpanjangan menggantikan permit ${oldCard.permit_number}.`,
    created_by: actorId || '00000000-0000-4000-8000-000000000001',
    created_at: nowIso,
  }

  store.kp_cards.unshift(newCard)

  // 3. Tandai kasus perpanjangan selesai dan hubungkan dengan replacement_card_id
  const caseIdx = store.kp_renewal_cases.findIndex(
    (rc) =>
      rc.kp_card_id === oldCard.id &&
      ['open', 'in_progress', 'waiting_replacement'].includes(rc.status)
  )
  if (caseIdx !== -1) {
    store.kp_renewal_cases[caseIdx] = {
      ...store.kp_renewal_cases[caseIdx],
      status: 'completed',
      completed_at: nowIso,
      replacement_card_id: newCard.id,
      updated_at: nowIso,
    }
  } else {
    store.kp_renewal_cases.unshift({
      id: crypto.randomUUID(),
      kp_card_id: oldCard.id,
      status: 'completed',
      started_at: nowIso,
      completed_at: nowIso,
      replacement_card_id: newCard.id,
      notes: `Perpanjangan langsung selesai ke permit ${newCard.permit_number}`,
      created_by: actorId || '00000000-0000-4000-8000-000000000001',
      created_at: nowIso,
    })
  }

  appendSandboxAudit(store, {
    actor_id: actorId,
    action: 'KP_REPLACED',
    entity_name: 'kp_cards',
    entity_id: newCard.id,
    summary: `Menerbitkan kartu pengganti (${newCard.permit_number}) menggantikan permit lama (${oldCard.permit_number})`,
    old_data: { old_permit_number: oldCard.permit_number, old_expired_at: oldCard.expired_at },
    new_data: { new_permit_number: newCard.permit_number, new_expired_at: newCard.expired_at },
  })

  saveSandboxStore(store)
  return newCard
}

// =============================================================================
// NOTIFICATIONS ENGINE (TANPA DUPLIKASI & MEMISAHKAN IS_READ DARI MASALAH AKTUAL)
// =============================================================================
export async function fetchActiveNotifications() {
  const cards = await fetchKpCards()
  const store = loadSandboxStore()
  const readMap = store.notifications_read_map || {}

  const notifications = []

  for (const card of cards) {
    // Jika kartu sudah digantikan atau diarsipkan, masalah pada kartu lama telah resolved
    const isResolvedCard = card.lifecycle_status !== 'current'
    const empName = card.employee?.full_name || 'Karyawan'
    const rigCode = card.rig?.rig_code || 'Rig'
    const daysRemaining = calculateDaysRemaining(card.expired_at)

    if (daysRemaining !== null && daysRemaining <= 30) {
      let type = 'expiry_30'
      let priority = 'low'
      let title = `Pengingat 30 Hari: KP ${empName}`
      let message = `KP milik ${empName} (${card.permit_number}) dari ${rigCode} akan expired dalam ${daysRemaining} hari.`

      if (daysRemaining < 0) {
        type = 'expired'
        priority = 'critical'
        title = `PERINGATAN EXPIRED: KP ${empName}`
        message = `Peringatan! KP milik ${empName} dari ${rigCode} telah expired (${Math.abs(
          daysRemaining
        )} hari lalu). Silakan lakukan pemeriksaan atau tindak lanjut perpanjangan.`
      } else if (daysRemaining === 0) {
        type = 'expiry_today'
        priority = 'high'
        title = `Expired Hari Ini: KP ${empName}`
        message = `Perhatian! KP milik ${empName} dari ${rigCode} berakhir masa berlakunya hari ini.`
      } else if (daysRemaining <= 7) {
        type = 'expiry_7'
        priority = 'high'
        title = `Mendesak (${daysRemaining} Hari): KP ${empName}`
        message = `KP milik ${empName} (${card.permit_number}) dari ${rigCode} akan expired dalam ${daysRemaining} hari.`
      } else if (daysRemaining <= 14) {
        type = 'expiry_14'
        priority = 'medium'
        title = `Perlu Perhatian (${daysRemaining} Hari): KP ${empName}`
        message = `KP milik ${empName} (${card.permit_number}) dari ${rigCode} akan expired dalam ${daysRemaining} hari.`
      }

      const dedupKey = `expiry:${card.id}:${card.expired_at}`
      if (!isResolvedCard) {
        notifications.push({
          id: dedupKey,
          deduplication_key: dedupKey,
          kp_card_id: card.id,
          permit_number: card.permit_number,
          notification_type: type,
          priority,
          title,
          message,
          is_read: Boolean(readMap[dedupKey]),
          resolved_at: null,
          created_at: card.created_at,
        })
      }
    }

    // Cek kartu terlalu lama belum dijemput (> 5 hari)
    if (
      !isResolvedCard &&
      card.pickup_status !== 'picked_up' &&
      card.received_at
    ) {
      const waitingDays = calculateWaitingDays(card.received_at)
      if (waitingDays > 5) {
        const dedupKey = `pickup_overdue:${card.id}`
        notifications.push({
          id: dedupKey,
          deduplication_key: dedupKey,
          kp_card_id: card.id,
          permit_number: card.permit_number,
          notification_type: 'pickup_overdue',
          priority: 'medium',
          title: `KP Belum Dijemput (${waitingDays} Hari)`,
          message: `KP milik ${empName} (${card.permit_number}) dari ${rigCode} telah tersedia selama ${waitingDays} hari di administrasi namun belum dijemput.`,
          is_read: Boolean(readMap[dedupKey]),
          resolved_at: null,
          created_at: card.received_at,
        })
      }
    }
  }

  const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 }
  return notifications.sort(
    (a, b) => (priorityOrder[a.priority] ?? 9) - (priorityOrder[b.priority] ?? 9)
  )
}

export function markNotificationAsRead(dedupKey) {
  const store = loadSandboxStore()
  store.notifications_read_map = {
    ...(store.notifications_read_map || {}),
    [dedupKey]: new Date().toISOString(),
  }
  saveSandboxStore(store)
}

export function markAllNotificationsAsRead(dedupKeys = []) {
  const store = loadSandboxStore()
  const nextMap = { ...(store.notifications_read_map || {}) }
  const nowIso = new Date().toISOString()
  for (const key of dedupKeys) {
    nextMap[key] = nowIso
  }
  store.notifications_read_map = nextMap
  saveSandboxStore(store)
}

// =============================================================================
// AUDIT TRAIL REPOSITORY (APPEND-ONLY & IMMUTABLE)
// =============================================================================
export async function fetchAuditLogs() {
  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw new Error(error.message)
    return data || []
  }

  const store = loadSandboxStore()
  return (store.audit_logs || []).slice().sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  )
}

export function recordManualAuditEvent(entry) {
  const store = loadSandboxStore()
  appendSandboxAudit(store, entry)
  saveSandboxStore(store)
}

// =============================================================================
// APP SETTINGS & BACKUP / RECOVERY REPOSITORY (PRD 3)
// =============================================================================
export async function fetchAppSettings() {
  if (shouldUseSupabaseLive()) {
    const { data, error } = await supabase.from('app_settings').select('*')
    if (error) throw new Error(error.message)
    const map = {}
    for (const row of data || []) {
      map[row.setting_key] = row.setting_value
    }
    return map
  }

  const store = loadSandboxStore()
  return store.app_settings || createInitialSandboxStore().app_settings
}

export async function saveAppSettings(newSettings, actorProfile) {
  const notice = Number(newSettings.expiry_notice_days)
  const warning = Number(newSettings.expiry_warning_days)
  const urgent = Number(newSettings.expiry_urgent_days)
  const pickupWarn = Number(newSettings.pickup_warning_days)
  const pickupOverdue = Number(newSettings.pickup_overdue_days)

  if (
    Number.isNaN(notice) ||
    Number.isNaN(warning) ||
    Number.isNaN(urgent) ||
    !(urgent >= 1 && urgent < warning && warning < notice)
  ) {
    throw new Error(
      'Batas hari peringatan expired harus berurutan: Mendesak < Perlu Perhatian < Pengingat Awal (contoh: 7 < 14 < 30).'
    )
  }

  if (
    Number.isNaN(pickupWarn) ||
    Number.isNaN(pickupOverdue) ||
    !(pickupWarn >= 1 && pickupWarn < pickupOverdue)
  ) {
    throw new Error(
      'Batas hari penjemputan harus berurutan: Perlu Perhatian < Terlambat Dijemput (contoh: 3 < 5).'
    )
  }

  if (shouldUseSupabaseLive()) {
    const entries = Object.entries(newSettings)
    for (const [key, val] of entries) {
      const { error } = await supabase.rpc('update_app_setting', {
        p_setting_key: key,
        p_setting_value: val,
      })
      if (error) throw new Error(error.message)
    }
    return newSettings
  }

  const store = loadSandboxStore()
  const oldSettings = { ...(store.app_settings || {}) }
  store.app_settings = {
    ...oldSettings,
    ...newSettings,
    expiry_notice_days: notice,
    expiry_warning_days: warning,
    expiry_urgent_days: urgent,
    pickup_warning_days: pickupWarn,
    pickup_overdue_days: pickupOverdue,
  }

  appendSandboxAudit(store, {
    actor_id: actorProfile?.id,
    actor_name: actorProfile?.full_name || 'System Administrator',
    actor_role: actorProfile?.role || 'system_admin',
    action: 'SETTING_UPDATED',
    entity_name: 'app_settings',
    summary: 'Memperbarui parameter konfigurasi operasional & batas notifikasi',
    old_data: oldSettings,
    new_data: store.app_settings,
  })

  saveSandboxStore(store)
  return store.app_settings
}

export function exportFullDatabaseBackupJson() {
  const store = loadSandboxStore()
  const payload = {
    backup_version: '1.0',
    application: 'Serah Terima KP — PHR',
    exported_at: new Date().toISOString(),
    data: store,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute(
    'download',
    `Backup_SerahTerimaKP_${new Date().toISOString().slice(0, 10)}.json`
  )
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function restoreFullDatabaseBackupJson(jsonText, actorProfile) {
  let parsed
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error('File backup tidak valid (bukan format JSON yang benar).')
  }

  const data = parsed?.data || parsed
  if (!Array.isArray(data?.rigs) || !Array.isArray(data?.employees) || !Array.isArray(data?.kp_cards)) {
    throw new Error(
      'Struktur file backup tidak lengkap. Pastikan file berasal dari fitur Backup Serah Terima KP.'
    )
  }

  appendSandboxAudit(data, {
    actor_id: actorProfile?.id,
    actor_name: actorProfile?.full_name || 'System Administrator',
    actor_role: actorProfile?.role || 'system_admin',
    action: 'BACKUP_RESTORED',
    entity_name: 'system_backup',
    summary: `Memulihkan data sistem dari file backup (${data.kp_cards.length} KP, ${
      (data.handover_transactions || []).length
    } transaksi)`,
  })

  saveSandboxStore(data)
  return data
}


