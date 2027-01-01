/**
 * Parser File Import Data Karyawan (.xlsx, .csv, .tsv, atau Copy-Paste dari Excel)
 * Mendukung struktur kolom HR PT Besmindo Materi Sewatama beserta pemisah blok RIG & CREW
 * (CREW A, CREW B, CREW C, SUPPORT CREW, dll.) yang berada di tengah-tengah baris tabel.
 */

export const DEFAULT_RIG_CREWS = [
  'CREW A',
  'CREW B',
  'CREW C',
  'SUPPORT CREW',
]

// Daftar Jabatan standar berdasarkan struktur Excel HR PT Besmindo Materi Sewatama
export const EXCEL_STANDARD_POSITIONS = [
  'RIG SUPT',
  'TOOLPUSHER',
  'NIGHT TOOLPUSHER',
  'DRILLER',
  'ASST. DRILLER',
  'DERRICKMAN',
  'FLOORMAN',
  'ROUSTABOUT',
  'CHIEF MECHANIC',
  'MECHANIC',
  'ASST. MECHANIC',
  'CHIEF ELECTRICIAN',
  'ELECTRICIAN',
  'ASST. ELECTRICIAN',
  'WELDER',
  'HES OFFICER',
  'SAFETY OFFICER',
  'MEDIC',
  'PARAMEDIC',
  'CRANE OPERATOR',
  'HEAVY EQUIPMENT OPERATOR',
  'FORKLIFT OPERATOR',
  'PRIME MOVER DRIVER',
  'BUS DRIVER',
  'DRIVER',
  'RADIO OPERATOR',
  'MATERIALS MAN',
  'ADMIN RIG',
  'CAMP BOSS',
  'HELPER',
]

// Bersihkan NIK / Badge dari karakter kutip Excel atau nilai kosong seperti "-", "0", "N/A", "#N/A"
export function sanitizeIdentifier(rawVal) {
  const cleaned = String(rawVal ?? '')
    .trim()
    .replace(/^['`]+/, '')
    .trim()
    .toUpperCase()

  if (!cleaned || cleaned.length < 2) return null

  // Jika hanya berisi angka 0 atau strip (contoh: "000000", "---", "- -")
  if (/^[0\-\s./]+$/.test(cleaned)) return null

  const invalidPlaceholders = new Set([
    '-',
    '--',
    '---',
    '0',
    '00',
    '000',
    'N/A',
    'NA',
    '#N/A',
    '#REF!',
    '#VALUE!',
    '#NAME?',
    '#ERROR!',
    'NULL',
    'NONE',
    'NIHIL',
    'TIDAK ADA',
    'BELUM ADA',
    'BELUM',
    'MENYUSUL',
    'PROSES',
    'DALAM PROSES',
    'BARU',
    'HILANG',
    'KONTRAK',
    'PKWT',
    'PKWTT',
    'TETAP',
    'HARIAN',
    'AKTIF',
    'NONAKTIF',
    'ADA',
    'TIDAK',
  ])
  if (invalidPlaceholders.has(cleaned)) return null

  return cleaned
}

/**
 * Validasi Nomor KTP (NIK) sebagai identitas wajib karyawan: harus tepat 16 digit angka.
 * Mengembalikan NIK bersih (16 digit) atau null jika tidak valid.
 */
export function normalizeKtpNumber(rawVal) {
  const digits = String(rawVal ?? '')
    .replace(/^['`]+/, '')
    .replace(/[\s.-]/g, '')
    .trim()
  if (!/^\d{16}$/.test(digits)) return null
  if (/^0+$/.test(digits)) return null
  return digits
}

function normalizeComparableName(rawName) {
  return String(rawName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * Cek apakah dua baris merepresentasikan ORANG YANG SAMA.
 * Aturan Kritis:
 * - Dua baris dengan NAMA BERBEDA adalah 2 karyawan berbeda (jangan pernah digabung/ditimpa
 *   meskipun NIK atau Badge di Excel kebetulan sama akibat salah ketik / copy-paste di Excel).
 * - Dua baris dengan NAMA SAMA namun memiliki NIK valid yang BERBEDA (atau Tanggal Lahir berbeda)
 *   adalah 2 orang berbeda yang kebetulan bernama sama (homonim).
 */
export function isSameEmployeeRecord(rowA, rowB) {
  if (!rowA || !rowB) return false

  const nameA = normalizeComparableName(rowA.full_name)
  const nameB = normalizeComparableName(rowB.full_name)
  if (!nameA || !nameB) return false

  // Jika nama lengkap berbeda, pastikan TIDAK digabung sebagai orang yang sama
  if (nameA !== nameB) {
    return false
  }

  const nikA = sanitizeIdentifier(rowA.nik || rowA.employee_number)
  const nikB = sanitizeIdentifier(rowB.nik || rowB.employee_number)

  // Jika keduanya punya NIK dan NIK-nya berbeda, maka ini 2 orang berbeda dengan nama sama
  if (nikA && nikB && nikA !== nikB) {
    return false
  }

  const badgeA = sanitizeIdentifier(rowA.badge_number || rowA.hr_metadata?.badge)
  const badgeB = sanitizeIdentifier(rowB.badge_number || rowB.hr_metadata?.badge)
  if (badgeA && badgeB && badgeA !== badgeB) {
    return false
  }

  const dobA = String(rowA.hr_metadata?.tanggal_lahir || '').trim().toLowerCase()
  const dobB = String(rowB.hr_metadata?.tanggal_lahir || '').trim().toLowerCase()
  if (dobA && dobB && dobA !== '0' && dobB !== '0' && dobA !== dobB) {
    return false
  }

  const rekA = sanitizeIdentifier(rowA.hr_metadata?.nomor_rekening)
  const rekB = sanitizeIdentifier(rowB.hr_metadata?.nomor_rekening)
  if (rekA && rekB && rekA !== rekB && (!nikA || !nikB)) {
    return false
  }

  const kkA = sanitizeIdentifier(rowA.hr_metadata?.kk)
  const kkB = sanitizeIdentifier(rowB.hr_metadata?.kk)
  if (kkA && kkB && kkA !== kkB) {
    return false
  }

  const bpjsA = sanitizeIdentifier(rowA.hr_metadata?.no_bpjs)
  const bpjsB = sanitizeIdentifier(rowB.hr_metadata?.no_bpjs)
  if (bpjsA && bpjsB && bpjsA !== bpjsB) {
    return false
  }

  return true
}

/**
 * Cari apakah baris karyawan dari Excel sudah terdaftar di daftar karyawan sistem (dari import sebelumnya)
 * Mencocokkan secara presisi agar karyawan yang berbeda tidak pernah saling menimpa.
 */
export function findMatchingExistingEmployee(row, existingEmployees = []) {
  const rowName = normalizeComparableName(row?.full_name)
  const rowNik = sanitizeIdentifier(row?.nik || row?.employee_number)
  if (!rowName && !rowNik) return null

  // 1. Prioritas Utama: Nama sama DAN NIK sama
  if (rowName && rowNik) {
    const exactBoth = (existingEmployees || []).find((e) => {
      if (!e) return false
      const eName = normalizeComparableName(e.full_name)
      const eNik = sanitizeIdentifier(e.nik || e.employee_number)
      return eName === rowName && eNik === rowNik
    })
    if (exactBoth) return exactBoth
  }

  // 2. Prioritas Kedua: Cocokkan berdasarkan kriteria orang yang sama (Nama sama & identitas tidak bertentangan)
  for (const e of existingEmployees || []) {
    if (!e) continue
    if (isSameEmployeeRecord(row, e)) {
      return e
    }
  }

  return null
}

/**
 * Cari SELURUH record karyawan lama di database yang cocok dengan baris Excel terbaru
 * agar data lama untuk orang yang sama dapat diperbarui/dihapus bersih tanpa menghapus karyawan lain.
 */
export function findAllMatchingExistingEmployees(row, existingEmployees = []) {
  const rowName = normalizeComparableName(row?.full_name)
  const rowNik = sanitizeIdentifier(row?.nik || row?.employee_number)
  if (!rowName && !rowNik) return []

  const matchedMap = new Map()

  for (const e of existingEmployees || []) {
    if (!e || !e.id) continue
    if (isSameEmployeeRecord(row, e)) {
      matchedMap.set(e.id, e)
    }
  }

  return Array.from(matchedMap.values())
}

function getEmployeeKeepPriorityScore(emp) {
  let score = 0
  if (normalizeKtpNumber(emp?.nik || emp?.employee_number)) score += 1000
  if (emp?.is_active !== false) score += 500
  if (emp?.rig_id || emp?.rig?.id) score += 200
  const cards = Array.isArray(emp?.kp_cards) ? emp.kp_cards : []
  if (cards.some((c) => c.lifecycle_status === 'current')) score += 100
  if (cards.length > 0) score += 50
  if (sanitizeIdentifier(emp?.badge_number || emp?.hr_metadata?.badge)) score += 20
  if (emp?.position || emp?.hr_metadata?.jabatan) score += 10
  return score
}

/**
 * Kelompokkan baris karyawan yang terdeteksi duplikat (orang yang sama)
 * dan tentukan 1 record utama (keep) beserta daftar duplikatnya (duplicates).
 */
export function findDuplicateEmployeeGroups(employees = []) {
  const visited = new Set()
  const groups = []
  const list = (employees || []).filter((e) => e && e.id && !e._isSoftDeleted)

  for (let i = 0; i < list.length; i += 1) {
    const anchor = list[i]
    if (visited.has(anchor.id)) continue

    const cluster = [anchor]
    visited.add(anchor.id)

    for (let j = i + 1; j < list.length; j += 1) {
      const candidate = list[j]
      if (visited.has(candidate.id)) continue
      if (cluster.some((member) => isSameEmployeeRecord(member, candidate))) {
        cluster.push(candidate)
        visited.add(candidate.id)
      }
    }

    if (cluster.length > 1) {
      cluster.sort((a, b) => {
        const diff = getEmployeeKeepPriorityScore(b) - getEmployeeKeepPriorityScore(a)
        if (diff !== 0) return diff
        const timeA = new Date(a.updated_at || a.created_at || 0).getTime()
        const timeB = new Date(b.updated_at || b.created_at || 0).getTime()
        return timeB - timeA
      })
      groups.push({
        keep: cluster[0],
        duplicates: cluster.slice(1),
      })
    }
  }

  return groups
}

/**
 * Deduplikasi baris karyawan di dalam file Excel yang sama.
 * Hanya menggabungkan baris jika benar-benar orang yang sama yang tertulis ganda di file Excel.
 * Jika 2 orang berbeda (atau 2 orang bernama sama di Rig/Jabatan berbeda) muncul di Excel,
 * KEDUANYA TETAP DIIMPORT 100% tanpa ada yang hilang.
 */
export function deduplicateParsedEmployees(rows) {
  const uniqueList = []
  const usedIdentifiers = new Set()
  let duplicateInFileCount = 0

  for (const row of rows || []) {
    const cleanName = String(row.full_name || '')
      .trim()
      .replace(/\s+/g, ' ')
    if (cleanName.length < 2) continue

    const cleanNik = sanitizeIdentifier(row.nik || row.employee_number)
    const cleanBadge = sanitizeIdentifier(row.badge_number)

    // Di dalam file Excel yang sama, hanya anggap duplikat jika:
    // Nama persis sama, identitas (NIK/Tgl Lahir/No Rek) tidak berbeda, DAN
    // (memiliki NIK valid yang sama persis ATAU berada di Rig & Jabatan & Crew yang sama persis)
    const existing = uniqueList.find((e) => {
      if (
        !isSameEmployeeRecord(
          {
            ...row,
            full_name: cleanName,
            nik: cleanNik,
            badge_number: cleanBadge,
          },
          e
        )
      ) {
        return false
      }

      const eNik = sanitizeIdentifier(e.nik || e.employee_number)
      if (cleanNik && eNik && cleanNik === eNik) {
        return true
      }

      const eBadge = sanitizeIdentifier(e.badge_number || e.hr_metadata?.badge)
      if (cleanBadge && eBadge && cleanBadge === eBadge) {
        return true
      }

      const rowRigUpper = String(row.rig_code || '').trim().toUpperCase()
      const eRigUpper = String(e.rig_code || '').trim().toUpperCase()
      const rowPosUpper = String(row.position || '').trim().toUpperCase()
      const ePosUpper = String(e.position || '').trim().toUpperCase()
      const rowCrewUpper = String(row.crew || '').trim().toUpperCase()
      const eCrewUpper = String(e.crew || '').trim().toUpperCase()

      const hasIdentifyingContext = Boolean(rowRigUpper || rowPosUpper)
      return (
        !cleanNik &&
        !eNik &&
        hasIdentifyingContext &&
        rowRigUpper === eRigUpper &&
        rowPosUpper === ePosUpper &&
        rowCrewUpper === eCrewUpper
      )
    })

    if (existing) {
      // Baris karyawan yang sama persis berulang di dalam file Excel -> Gunakan data TERBARU (baris bawah)
      duplicateInFileCount += 1
      const latestNik = cleanNik || existing.nik
      const latestBadge = cleanBadge || existing.badge_number
      // Nomor KTP (NIK) adalah identitas utama; Badge hanya data pelengkap (opsional)
      let latestEmpNumber = latestNik || existing.employee_number || null

      if (
        latestEmpNumber &&
        latestEmpNumber !== existing.employee_number &&
        usedIdentifiers.has(latestEmpNumber)
      ) {
        latestEmpNumber = existing.employee_number || null
      }
      if (latestEmpNumber) {
        usedIdentifiers.add(latestEmpNumber)
      }

      existing.full_name = cleanName
      existing.nik = latestNik || latestEmpNumber
      existing.badge_number = latestBadge
      existing.employee_number = latestEmpNumber
      existing.position = row.position || existing.position
      existing.rig_code = row.rig_code || existing.rig_code
      existing.rig_name = row.rig_name || existing.rig_name
      existing.crew = row.crew || existing.crew
      existing.is_active = row.is_active ?? existing.is_active
      existing.hr_metadata = {
        ...(existing.hr_metadata || {}),
        ...(row.hr_metadata || {}),
        ...(latestNik ? { nik: latestNik } : {}),
        ...(row.position ? { jabatan: row.position } : {}),
      }
      continue
    }

    // Pastikan employee_number unik di level constraint DB (sedangkan nik tampilan tetap utuh)
    let safeEmployeeNumber = cleanNik || null
    if (safeEmployeeNumber && usedIdentifiers.has(safeEmployeeNumber)) {
      safeEmployeeNumber = null
    }
    if (safeEmployeeNumber) {
      usedIdentifiers.add(safeEmployeeNumber)
    }

    const displayNik = cleanNik || null

    const record = {
      ...row,
      full_name: cleanName,
      nik: displayNik,
      badge_number: cleanBadge,
      employee_number: safeEmployeeNumber,
      hr_metadata: {
        ...(row.hr_metadata || {}),
        ...(displayNik ? { nik: displayNik } : {}),
        ...(row.position ? { jabatan: row.position } : {}),
      },
    }

    uniqueList.push(record)
  }

  return {
    uniqueRows: uniqueList,
    duplicateInFileCount,
  }
}

// Normalisasi header: hilangkan spasi ganda/renggang ("N  A  M  A" -> "NAMA", "J A B A T A N" -> "JABATAN")
export function normalizeColumnHeader(rawHeader) {
  const raw = String(rawHeader || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')

  if (raw === '№' || raw === 'NO' || raw === 'NO.') return 'NO'

  const compactAlphaNum = raw.replace(/[^A-Z0-9]/g, '')
  const COMPACT_HEADER_MAP = {
    NAMADIBANK: 'NAMA DI BANK',
    NAMABANK: 'NAMA DI BANK',
    NAMAREKENING: 'NAMA DI BANK',
    NO: 'NO',
    NOMOR: 'NO',
    NOURUT: 'NO',
    NOMORURUT: 'NO',
    TGLMASUKKERJA: 'TGL MASUK KERJA',
    TANGGALMASUKKERJA: 'TGL MASUK KERJA',
    TGLMASUK: 'TGL MASUK KERJA',
    TANGGALMASUK: 'TGL MASUK KERJA',
    TMK: 'TGL MASUK KERJA',
    DOH: 'TGL MASUK KERJA',
    MULAIKERJA: 'TGL MASUK KERJA',
    BADGE: 'BADGE',
    NOBADGE: 'BADGE',
    NOMORBADGE: 'BADGE',
    IDBADGE: 'BADGE',
    BADGENO: 'BADGE',
    NIP: 'BADGE',
    NRP: 'BADGE',
    NPWP: 'NPWP',
    NONPWP: 'NPWP',
    NOMORNPWP: 'NPWP',
    NAMA: 'NAMA',
    NAMALENGKAP: 'NAMA',
    NAMAKARYAWAN: 'NAMA',
    NAMAPERSONIL: 'NAMA',
    NAMAPEKERJA: 'NAMA',
    NAMAPEGAWAI: 'NAMA',
    NAMAPEG: 'NAMA',
    NAMADRIVER: 'NAMA',
    NAMAPENGEMUDI: 'NAMA',
    NAMAANGGOTA: 'NAMA',
    NAMACREW: 'NAMA',
    NAMAPESERTA: 'NAMA',
    KARYAWAN: 'NAMA',
    PEGAWAI: 'NAMA',
    PEKERJA: 'NAMA',
    NAME: 'NAMA',
    EMPLOYEENAME: 'NAMA',
    FULLNAME: 'NAMA',
    JABATAN: 'JABATAN',
    POSISI: 'JABATAN',
    POSISIJABATAN: 'JABATAN',
    POSITION: 'JABATAN',
    JABATANPOSISI: 'JABATAN',
    JOBTITLE: 'JABATAN',
    DESIGNATION: 'JABATAN',
    NOMORREKENING: 'NOMOR REKENING',
    NOREKENING: 'NOMOR REKENING',
    NOREK: 'NOMOR REKENING',
    REKENING: 'NOMOR REKENING',
    STATUS: 'STATUS',
    STATUSKARYAWAN: 'STATUS',
    STATUSKEPEGAWAIAN: 'STATUS',
    STATUSKERJA: 'STATUS',
    AGAMA: 'AGAMA',
    RELIGION: 'AGAMA',
    TEMPATLAHIR: 'TEMPAT LAHIR',
    TMPTLAHIR: 'TEMPAT LAHIR',
    TANGGALLAHIR: 'TANGGAL LAHIR',
    TGLLAHIR: 'TANGGAL LAHIR',
    NIK: 'NIK',
    NOKTP: 'NIK',
    NOMORKTP: 'NIK',
    NIKKTP: 'NIK',
    NOKTPNIK: 'NIK',
    KTP: 'NIK',
    IDENTITAS: 'NIK',
    NOIDENTITAS: 'NIK',
    NOKARTUIDENTITAS: 'NIK',
    IDNUMBER: 'NIK',
    IDCARD: 'NIK',
    NOID: 'NIK',
    NOBPJS: 'NO BPJS',
    BPJSKESEHATAN: 'NO BPJS',
    NOBPJSKESEHATAN: 'NO BPJS',
    NOBPJSKETENAGAKERJAAN: 'NO BPJS KETENAGAKERJAAN',
    BPJSKETENAGAKERJAAN: 'NO BPJS KETENAGAKERJAAN',
    BPJSTK: 'NO BPJS KETENAGAKERJAAN',
    PENDIDIKAN: 'PENDIDIKAN',
    PENDIDIKANTERAKHIR: 'PENDIDIKAN',
    ALAMAT: 'ALAMAT',
    ALAMATLENGKAP: 'ALAMAT',
    TELEPHONE: 'TELEPHONE',
    TELEPON: 'TELEPHONE',
    NOTELP: 'TELEPHONE',
    NOTELEPON: 'TELEPHONE',
    TELP: 'TELEPHONE',
    NOHP: 'TELEPHONE',
    NOMORHP: 'TELEPHONE',
    HP: 'TELEPHONE',
    HANDPHONE: 'TELEPHONE',
    EMAIL: 'E-MAIL',
    ALAMATEMAIL: 'E-MAIL',
    KK: 'KK',
    NOKK: 'KK',
    NOMORKK: 'KK',
    GOLONGANDARAH: 'GOLONGAN DARAH',
    GOLDARAH: 'GOLONGAN DARAH',
    GOLDAR: 'GOLONGAN DARAH',
    RIG: 'RIG',
    KODERIG: 'RIG',
    NAMARIG: 'RIG',
    UNITRIG: 'RIG',
    CREW: 'CREW',
  }

  if (COMPACT_HEADER_MAP[compactAlphaNum]) {
    return COMPACT_HEADER_MAP[compactAlphaNum]
  }

  return raw
}

const HEADER_TO_FIELD_MAP = {
  'NAMA DI BANK': 'nama_di_bank',
  NO: 'no_urut',
  'TGL MASUK KERJA': 'tgl_masuk_kerja',
  'TANGGAL MASUK KERJA': 'tgl_masuk_kerja',
  BADGE: 'badge',
  'NO BADGE': 'badge',
  NPWP: 'npwp',
  NAMA: 'nama',
  'NAMA LENGKAP': 'nama',
  'NAMA KARYAWAN': 'nama',
  JABATAN: 'jabatan',
  POSISI: 'jabatan',
  'NOMOR REKENING': 'nomor_rekening',
  'NO REKENING': 'nomor_rekening',
  STATUS: 'status_kepegawaian',
  'STATUS KARYAWAN': 'status_kepegawaian',
  AGAMA: 'agama',
  'TEMPAT LAHIR': 'tempat_lahir',
  'TANGGAL LAHIR': 'tanggal_lahir',
  'TGL LAHIR': 'tanggal_lahir',
  NIK: 'nik',
  'NO KTP': 'nik',
  'NO BPJS': 'no_bpjs',
  'BPJS KESEHATAN': 'no_bpjs',
  'NO BPJS KETENAGAKERJAAN': 'no_bpjs_ketenagakerjaan',
  'BPJS KETENAGAKERJAAN': 'no_bpjs_ketenagakerjaan',
  PENDIDIKAN: 'pendidikan',
  ALAMAT: 'alamat',
  TELEPHONE: 'telephone',
  TELEPON: 'telephone',
  'NO HP': 'telephone',
  'E-MAIL': 'email',
  EMAIL: 'email',
  KK: 'kk',
  'NO KK': 'kk',
  'GOLONGAN DARAH': 'golongan_darah',
  'GOL DARAH': 'golongan_darah',
  RIG: 'rig_code',
  'KODE RIG': 'rig_code',
  'NAMA RIG': 'rig_code',
  CREW: 'crew',
}

// Pola deteksi nama Crew (contoh: "CREW A", "CREW B", "CREW C", "SUPPORT CREW", "RELIEF CREW")
const CREW_REGEX =
  /^(CREW\s*[A-Z0-9]+|SUPPORT\s*CREW|RELIEF\s*CREW|EXTRA\s*CREW|CREW\s*SUPPORT)$/i

// Pola deteksi kode/nama Rig (contoh: "BMS # 02", "BMS#02", "BMS 02", "RIG 01", "RIG-01", "RIG #02")
const RIG_CODE_REGEX =
  /^(BMS\s*[-#.]?\s*\d+[A-Z0-9-]*|RIG\s*[-#.]?\s*\d+[A-Z0-9-]*)$/i

const KNOWN_POSITION_SET = new Set([
  ...EXCEL_STANDARD_POSITIONS,
  'RIG SUPERINTENDENT',
  'TOOL PUSHER',
  'NIGHT TOOL PUSHER',
  'ASST DRILLER',
  'ASSISTANT DRILLER',
  'DERRICK MAN',
  'FLOOR MAN',
  'FLOORMEN',
  'ROUSTABOUTS',
  'ASST MECHANIC',
  'ASSISTANT MECHANIC',
  'ASST ELECTRICIAN',
  'ASSISTANT ELECTRICIAN',
  'HSE OFFICER',
  'SAFETY MAN',
  'OPR. CRANE',
  'OPR CRANE',
  'OPERATOR CRANE',
  'OPR. FORKLIFT',
  'OPR FORKLIFT',
  'OPERATOR FORKLIFT',
  'HEO',
  'OPERATOR HEO',
  'DRIVER BUS',
  'DRIVER LV',
  'DRIVER PM',
  'PM DRIVER',
  'RADIO OPR',
  'MATERIAL MAN',
  'RIG CLERK',
  'ADMIN',
  'CAMPBOSS',
  'COOK',
  'JURU MASAK',
  'LAUNDRY',
  'WATCHMAN',
  'SECURITY',
  'COMPANY MAN',
  'SUPERVISOR',
  'KOORDINATOR',
  'MANAGER',
  'STAFF',
  'HRD',
  'TEKNISI',
])

const NON_NAME_KEYWORDS = new Set([
  'NAMA',
  'NAMA DI BANK',
  'NAMA LENGKAP',
  'NAMA KARYAWAN',
  'NO',
  'NOMOR',
  'TGL MASUK KERJA',
  'TANGGAL MASUK KERJA',
  'BADGE',
  'NPWP',
  'JABATAN',
  'POSISI',
  'NOMOR REKENING',
  'STATUS',
  'AGAMA',
  'TEMPAT LAHIR',
  'TANGGAL LAHIR',
  'NIK',
  'NO KTP',
  'NO BPJS',
  'NO BPJS KETENAGAKERJAAN',
  'PENDIDIKAN',
  'ALAMAT',
  'TELEPHONE',
  'TELEPON',
  'E-MAIL',
  'EMAIL',
  'KK',
  'GOLONGAN DARAH',
  'RIG',
  'CREW',
  'PKWT',
  'PKWTT',
  'KONTRAK',
  'TETAP',
  'HARIAN',
  'AKTIF',
  'NONAKTIF',
  'NON AKTIF',
  'RESIGN',
  'BERHENTI',
  'ISLAM',
  'KRISTEN',
  'PROTESTAN',
  'KATOLIK',
  'KATHOLIK',
  'HINDU',
  'BUDHA',
  'BUDDHA',
  'KONGHUCU',
  'SD',
  'SMP',
  'SLTP',
  'SMA',
  'SMK',
  'STM',
  'SLTA',
  'D1',
  'D2',
  'D3',
  'D4',
  'S1',
  'S2',
  'S3',
  'LAKI-LAKI',
  'PEREMPUAN',
  'PRIA',
  'WANITA',
  'KAWIN',
  'BELUM KAWIN',
  'MENIKAH',
  'LAJANG',
  'TK',
  'K0',
  'K1',
  'K2',
  'K3',
  'K/0',
  'K/1',
  'K/2',
  'K/3',
  'A',
  'B',
  'AB',
  'O',
  'A+',
  'B+',
  'AB+',
  'O+',
  'TOTAL',
  'SUB TOTAL',
  'SUBTOTAL',
  'JUMLAH',
  'KETERANGAN',
  'CATATAN',
  'MENGETAHUI',
  'DISETUJUI',
  'DIBUAT OLEH',
  'PREPARED BY',
  'APPROVED BY',
])

export function isKnownPosition(rawVal) {
  const upper = String(rawVal ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
  if (!upper || upper.length < 3 || upper.length > 45) return false
  if (KNOWN_POSITION_SET.has(upper)) return true
  if (
    /\b(DRILLER|TOOLPUSHER|FLOORMAN|DERRICKMAN|ROUSTABOUT|MECHANIC|ELECTRICIAN|WELDER|OPERATOR|DRIVER|OFFICER|MEDIC|PARAMEDIC|RIG SUPT|CAMP BOSS|HELPER|MATERIALS MAN)\b/i.test(
      upper
    )
  ) {
    return true
  }
  return false
}

export function isLikelyPersonName(rawVal) {
  const cleaned = String(rawVal ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!cleaned || cleaned.length < 2 || cleaned.length > 75) return false

  const upper = cleaned.toUpperCase()
  if (
    NON_NAME_KEYWORDS.has(upper) ||
    upper.startsWith('TOTAL ') ||
    upper.startsWith('SUB TOTAL') ||
    upper.startsWith('JUMLAH ')
  ) {
    return false
  }

  if (normalizeRigIdentity(upper) || CREW_REGEX.test(upper)) {
    return false
  }

  if (isKnownPosition(upper)) {
    return false
  }

  // Harus mengandung minimal 2 huruf alfabet
  const letters = cleaned.match(/[A-Za-z]/g)
  if (!letters || letters.length < 2) {
    return false
  }

  // Nama orang tidak berupa deretan angka panjang seperti NIK/No Rek/HP (6+ digit) atau tanggal
  if (
    /^\d+$/.test(cleaned) ||
    /\d{6,}/.test(cleaned) ||
    /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(cleaned)
  ) {
    return false
  }

  // Jangan terima jika mengandung simbol email atau URL
  if (cleaned.includes('@') || cleaned.includes('http')) {
    return false
  }

  return true
}

/**
 * Standarisasi kode & nama Rig agar "BMS # 02", "BMS#02", "RIG BMS 02", dll. dikenali sebagai Rig yang sama
 */
export function normalizeRigIdentity(rawText) {
  const cleaned = String(rawText || '').trim().toUpperCase()
  if (!cleaned || cleaned === 'RIG' || cleaned === '0' || cleaned.length > 45) {
    return null
  }

  // 1. Cek pola BMS (misal: "BMS # 02", "BMS#02", "BMS-02", "RIG BMS # 02")
  const bmsMatch = cleaned.match(/\bBMS\s*[-#.]?\s*(\d+[A-Z0-9-]*)\b/i)
  if (bmsMatch) {
    const num = bmsMatch[1]
    return {
      rig_code: `BMS#${num}`,
      rig_name: `BMS # ${num}`,
    }
  }

  // 2. Cek pola RIG angka (misal: "RIG 01", "RIG-01", "RIG # 02")
  const rigMatch = cleaned.match(/\bRIG\s*[-#.]?\s*(\d+[A-Z0-9-]*)\b/i)
  if (rigMatch) {
    const num = rigMatch[1]
    return {
      rig_code: `RIG-${num}`,
      rig_name: `Rig ${num}`,
    }
  }

  // 3. Cek lokasi non-rig standar jika tertulis eksplisit sebagai kode unit (HO / WORKSHOP)
  if (
    cleaned === 'HO' ||
    cleaned === 'HEAD OFFICE' ||
    cleaned === 'OFFICE' ||
    cleaned === 'KANTOR PUSAT'
  ) {
    return {
      rig_code: 'HO',
      rig_name: 'Head Office',
    }
  }
  if (cleaned === 'WORKSHOP' || cleaned === 'YARD') {
    return {
      rig_code: 'WORKSHOP',
      rig_name: 'Workshop / Yard',
    }
  }

  if (RIG_CODE_REGEX.test(cleaned)) {
    const compact = cleaned.replace(/\s+/g, '')
    return {
      rig_code: compact,
      rig_name: cleaned,
    }
  }

  return null
}

/**
 * Cek apakah sebuah baris adalah baris Header Kolom (bisa muncul di atas atau berulang di tengah sheet)
 */
function isHeaderRow(row) {
  if (!Array.isArray(row)) return false
  const normalized = row.map((c) => normalizeColumnHeader(c))
  let matchCount = 0
  const keyHeaders = [
    'NO',
    'NAMA DI BANK',
    'TGL MASUK KERJA',
    'BADGE',
    'NPWP',
    'NAMA',
    'JABATAN',
    'NOMOR REKENING',
    'STATUS',
    'AGAMA',
    'TEMPAT LAHIR',
    'TANGGAL LAHIR',
    'NIK',
    'NO BPJS',
    'NO BPJS KETENAGAKERJAAN',
    'PENDIDIKAN',
    'ALAMAT',
    'TELEPHONE',
    'E-MAIL',
    'KK',
    'GOLONGAN DARAH',
    'RIG',
    'CREW',
  ]
  for (const h of keyHeaders) {
    if (normalized.includes(h)) matchCount += 1
  }
  // Wajib memiliki minimal 2 header yang dikenali DAN salah satunya adalah NAMA / JABATAN / NIK / NAMA DI BANK
  const hasCoreHeader =
    normalized.includes('NAMA') ||
    normalized.includes('JABATAN') ||
    normalized.includes('NIK') ||
    normalized.includes('NAMA DI BANK')
  return matchCount >= 2 && hasCoreHeader
}

/**
 * Cek apakah sebuah baris adalah Baris Pemisah / Sub-header RIG & CREW murni (BUKAN baris karyawan)
 * Contoh di Excel:
 *   [ "", "RIG", "CREW A" ]
 *   [ "BMS # 02", "BMS#02", "CREW B", ..., "0" ]
 *   [ "BMS # 02", "BMS#02", "CREW C", ..., "0" ]
 *   [ "BMS # 02", "BMS#02", "SUPPORT CREW", ..., "0" ]
 */
function detectSectionDividerRow(row) {
  if (!Array.isArray(row)) return null

  // Ambil nilai non-kosong yang bukan angka "0" atau "-"
  const nonEmptyCells = row
    .map((c, idx) => ({ text: String(c ?? '').trim(), idx }))
    .filter((item) => item.text !== '' && item.text !== '0' && item.text !== '-')

  if (nonEmptyCells.length === 0) return null

  let detectedCrew = null
  let detectedRig = null
  let hasGenericRigWord = false
  let genericRigColIdx = -1
  let otherMeaningfulCellCount = 0

  for (const cell of nonEmptyCells) {
    const upper = cell.text.toUpperCase().replace(/\s+/g, ' ')

    if (CREW_REGEX.test(upper)) {
      detectedCrew = upper
    } else if (upper === 'RIG' || upper === 'CREW') {
      hasGenericRigWord = true
      genericRigColIdx = cell.idx
    } else {
      const rigId = normalizeRigIdentity(upper)
      if (rigId) {
        detectedRig = rigId
      } else {
        // Jika terdapat nama orang atau jabatan atau NIK panjang di baris ini,
        // berarti baris ini adalah BARIS KARYAWAN (bukan sekadar baris pemisah section!)
        if (
          isLikelyPersonName(cell.text) ||
          isKnownPosition(cell.text) ||
          /^\d{10,20}$/.test(cell.text.replace(/\D/g, ''))
        ) {
          otherMeaningfulCellCount += 1
        }
      }
    }
  }

  // Baris pemisah murni hanya berisi kode Rig / Crew tanpa data karyawan
  if (
    otherMeaningfulCellCount === 0 &&
    (detectedCrew || detectedRig || hasGenericRigWord)
  ) {
    return {
      rig: detectedRig, // bisa null jika baris hanya bertuliskan "\tRIG\tCREW A"
      crew: detectedCrew,
      isPendingRig: Boolean(!detectedRig && (hasGenericRigWord || detectedCrew)),
      genericRigColIdx,
    }
  }

  return null
}

/**
 * Ekstrak metadata baris menggunakan columnFieldMap dengan offset pergeseran kolom (shift).
 * Mendukung kondisi ketika sebagian blok tabel di Excel bergeser ke kolom nomor lain (-5 s/d +5).
 */
function extractRowWithShift(row, columnFieldMap, shift = 0) {
  const hrMetadata = {}
  if (!columnFieldMap) return hrMetadata

  for (let mapIdx = 0; mapIdx < columnFieldMap.length; mapIdx += 1) {
    const fieldKey = columnFieldMap[mapIdx]
    if (!fieldKey) continue
    const targetColIdx = mapIdx + shift
    if (targetColIdx < 0 || targetColIdx >= row.length) continue
    const cleanVal = String(row[targetColIdx] ?? '').trim()
    if (!cleanVal || cleanVal === '0') continue
    // Jangan menimpa field yang sudah terisi dengan nilai valid pada kolom sebelumnya
    if (!hrMetadata[fieldKey]) {
      hrMetadata[fieldKey] = cleanVal
    }
  }

  return hrMetadata
}

/**
 * Jika sebuah baris di Excel bergeser kolomnya ("ada di kolom nomor yang lain") tanpa header baru,
 * cari pergeseran kolom (shift) terbaik atau pindai langsung posisi Nama, Jabatan, dan NIK pada baris tersebut.
 */
function resolveBestEmployeeMetadataForRow(row, columnFieldMap) {
  const baseMeta = extractRowWithShift(row, columnFieldMap, 0)

  const baseNameOk = isLikelyPersonName(baseMeta.nama)
  const basePosOk = isKnownPosition(baseMeta.jabatan)

  // Jika pada posisi kolom normal sudah ditemukan Nama yang valid (dan Jabatan bukan berada di kolom Nama), langsung gunakan
  if (baseNameOk && (basePosOk || !isKnownPosition(baseMeta.nama))) {
    return baseMeta
  }

  // Coba cek apakah baris ini bergeser ke kiri atau ke kanan (shift -1, +1, -2, +2, -3, +3, -4, +4, -5, +5)
  if (columnFieldMap) {
    const candidateShifts = [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5]
    let bestShiftedMeta = null
    let bestScore = -1

    for (const shift of candidateShifts) {
      const shiftedMeta = extractRowWithShift(row, columnFieldMap, shift)
      if (!isLikelyPersonName(shiftedMeta.nama)) continue

      let score = 2 // nama valid
      if (isKnownPosition(shiftedMeta.jabatan)) score += 4
      if (
        shiftedMeta.nik &&
        /^\d{10,20}$/.test(shiftedMeta.nik.replace(/\D/g, ''))
      ) {
        score += 3
      }
      if (
        shiftedMeta.no_urut &&
        /^\d{1,4}$/.test(shiftedMeta.no_urut.replace(/\D/g, ''))
      ) {
        score += 1
      }

      if (score > bestScore) {
        bestScore = score
        bestShiftedMeta = shiftedMeta
      }
    }

    if (bestShiftedMeta && bestScore >= 3) {
      return bestShiftedMeta
    }
  }

  // Fallback pemindaian langsung pada sel-sel baris jika tabel di bagian bawah tidak memiliki header standar:
  // Cari sel Jabatan (sesuai daftar Jabatan Excel), Nama Lengkap di sebelahnya, serta NIK 16 digit
  let scannedPosIdx = -1
  let scannedPosVal = ''
  let scannedNameIdx = -1
  let scannedNameVal = ''
  let scannedNikVal = ''

  for (let idx = 0; idx < row.length; idx += 1) {
    const val = String(row[idx] ?? '').trim()
    if (!val || val === '0' || val === '-') continue

    if (scannedPosIdx === -1 && isKnownPosition(val)) {
      scannedPosIdx = idx
      scannedPosVal = val
    }

    const digitsOnly = val.replace(/^['`]+/, '').trim()
    if (!scannedNikVal && /^\d{15,17}$/.test(digitsOnly)) {
      scannedNikVal = digitsOnly
    }
  }

  if (scannedPosIdx >= 0) {
    // Biasanya kolom NAMA berada tepat 1 kolom di kiri JABATAN (scannedPosIdx - 1)
    const neighborIndices = [
      scannedPosIdx - 1,
      scannedPosIdx + 1,
      scannedPosIdx - 2,
    ]
    for (const nIdx of neighborIndices) {
      if (nIdx >= 0 && nIdx < row.length && isLikelyPersonName(row[nIdx])) {
        scannedNameIdx = nIdx
        scannedNameVal = String(row[nIdx]).trim()
        break
      }
    }
  }

  // Jika belum ketemu nama di dekat jabatan, tetapi baseMeta.nama valid
  if (baseNameOk) {
    return {
      ...baseMeta,
      ...(scannedPosVal && !baseMeta.jabatan ? { jabatan: scannedPosVal } : {}),
      ...(scannedNikVal && !baseMeta.nik ? { nik: scannedNikVal } : {}),
    }
  }

  if (scannedNameIdx >= 0 && scannedNameVal) {
    return {
      ...baseMeta,
      nama: scannedNameVal,
      jabatan: scannedPosVal || baseMeta.jabatan || '',
      ...(scannedNikVal ? { nik: scannedNikVal } : {}),
    }
  }

  return baseMeta
}

/**
 * Mengubah array 2D (baris x kolom) dari Excel/CSV menjadi daftar objek karyawan siap import
 * Lengkap dengan pelacakan Rig & Crew dari baris pemisah di tengah tabel dan deteksi kolom bergeser.
 */
export function mapRawRowsToEmployees(
  gridRows,
  sheetName = '',
  initialColumnFieldMap = null
) {
  if (!Array.isArray(gridRows) || gridRows.length === 0) {
    return []
  }

  let columnFieldMap = Array.isArray(initialColumnFieldMap)
    ? [...initialColumnFieldMap]
    : null
  let lastHeaderRowIndex = -10
  const sheetRig = normalizeRigIdentity(sheetName)

  let currentRig = sheetRig
  let lastKnownRig = sheetRig
  let employeesSinceLastRigHeader = 0
  let currentCrew = null
  // Menyimpan indeks karyawan yang berada di bawah "RIG | CREW A" sebelum kode "BMS # 02" muncul di "CREW B"
  let pendingRigEmployeeIndices = []

  const results = []

  function applyBackfillRig(rigObj) {
    if (!rigObj || pendingRigEmployeeIndices.length === 0) return
    for (const empIdx of pendingRigEmployeeIndices) {
      if (results[empIdx]) {
        results[empIdx].rig_code = rigObj.rig_code
        results[empIdx].rig_name = rigObj.rig_name
        results[empIdx].hr_metadata.rig_code = rigObj.rig_code
        results[empIdx].hr_metadata.rig_name = rigObj.rig_name
      }
    }
    pendingRigEmployeeIndices = []
  }

  for (let r = 0; r < gridRows.length; r += 1) {
    const row = gridRows[r]
    if (!Array.isArray(row) || row.every((cell) => !String(cell ?? '').trim())) {
      continue
    }

    // 1. Cek apakah baris ini adalah Header Kolom
    if (isHeaderRow(row)) {
      const headerCells = row.map((c) => normalizeColumnHeader(c))
      const newMap = headerCells.map((h) => HEADER_TO_FIELD_MAP[h] || null)

      // Hanya gabungkan dengan header sebelumnya jika berada tepat di baris bawahnya (2-row merged header).
      // Jika muncul di bagian bawah tabel (r > lastHeaderRowIndex + 1) dan memiliki kolom inti (nama/nama_di_bank), perbarui peta kolom.
      const hasNewNameCol =
        newMap.includes('nama') || newMap.includes('nama_di_bank')
      if (!columnFieldMap || (r > lastHeaderRowIndex + 1 && hasNewNameCol)) {
        columnFieldMap = newMap
      } else {
        columnFieldMap = columnFieldMap.map(
          (prevField, idx) => newMap[idx] || prevField || null
        )
      }
      lastHeaderRowIndex = r

      // Pastikan jika kolom tepat setelah NAMA dan sebelum NOMOR REKENING belum terpetakan, itu adalah JABATAN
      const namaIdx = columnFieldMap.indexOf('nama')
      const rekIdx = columnFieldMap.indexOf('nomor_rekening')
      if (
        namaIdx >= 0 &&
        !columnFieldMap.includes('jabatan') &&
        rekIdx === namaIdx + 2 &&
        !columnFieldMap[namaIdx + 1]
      ) {
        columnFieldMap[namaIdx + 1] = 'jabatan'
      }
      continue
    }

    // 2. Cek apakah baris ini adalah Baris Pemisah RIG / CREW murni (misal: "BMS # 02 | BMS#02 | CREW B")
    const sectionDivider = detectSectionDividerRow(row)
    if (sectionDivider) {
      if (sectionDivider.crew) {
        currentCrew = sectionDivider.crew
      }

      if (sectionDivider.rig) {
        currentRig = sectionDivider.rig
        lastKnownRig = sectionDivider.rig
        employeesSinceLastRigHeader = 0
        // Jika sebelumnya ada blok CREW A yang hanya bertuliskan "RIG | CREW A",
        // isi kode Rig-nya dengan Rig yang baru ditemukan pada grup ini
        applyBackfillRig(sectionDivider.rig)
      } else if (sectionDivider.isPendingRig && sectionDivider.crew === 'CREW A') {
        // Hanya reset currentRig jika blok Rig sebelumnya sudah berisi karyawan
        if (employeesSinceLastRigHeader > 0) {
          currentRig = sheetRig || null
        }
      }
      continue
    }

    // 3. Ekstrak data karyawan pada baris ini (termasuk deteksi otomatis jika nomor kolom bergeser)
    const hrMetadata = resolveBestEmployeeMetadataForRow(row, columnFieldMap)
    let inlineDetectedRig = null
    let inlineDetectedCrew = null

    row.forEach((cellVal, colIdx) => {
      const cleanVal = String(cellVal ?? '').trim()
      if (!cleanVal || cleanVal === '0' || cleanVal === '-') return

      const upperVal = cleanVal.toUpperCase().replace(/\s+/g, ' ')
      if (CREW_REGEX.test(upperVal)) {
        inlineDetectedCrew = upperVal
      }

      const fieldKey = columnFieldMap ? columnFieldMap[colIdx] : null
      if (colIdx <= 3 || !fieldKey || fieldKey === 'rig_code') {
        const maybeRig = normalizeRigIdentity(cleanVal)
        if (maybeRig) {
          inlineDetectedRig = maybeRig
        }
      }
    })

    // Gunakan kolom NAMA terlebih dahulu; jika kosong atau tidak valid, gunakan nama_di_bank jika valid
    const candidateNama = hrMetadata.nama || ''
    const candidateBankNama = hrMetadata.nama_di_bank || ''
    const fullName = isLikelyPersonName(candidateNama)
      ? candidateNama
      : isLikelyPersonName(candidateBankNama)
        ? candidateBankNama
        : ''

    if (!fullName || fullName.length < 2) {
      continue
    }

    // Cek apakah pada baris karyawan ini juga terdapat info Rig atau Crew
    let rowRig = hrMetadata.rig_code
      ? normalizeRigIdentity(hrMetadata.rig_code) || {
          rig_code: hrMetadata.rig_code.toUpperCase(),
          rig_name: hrMetadata.rig_code,
        }
      : inlineDetectedRig || currentRig

    if (rowRig) {
      currentRig = rowRig
      lastKnownRig = rowRig
      applyBackfillRig(rowRig)
    }

    if (inlineDetectedCrew) {
      currentCrew = inlineDetectedCrew
    }

    let rowCrew = hrMetadata.crew
      ? hrMetadata.crew.toUpperCase()
      : inlineDetectedCrew || currentCrew

    const cleanNik = sanitizeIdentifier(hrMetadata.nik)
    const cleanBadge = sanitizeIdentifier(hrMetadata.badge)
    // NIK hanya diisi dari kolom No. KTP / NIK (Badge disimpan terpisah sebagai data opsional)
    const nik = cleanNik || ''
    const position = isKnownPosition(hrMetadata.jabatan)
      ? hrMetadata.jabatan.toUpperCase().replace(/\s+/g, ' ')
      : hrMetadata.jabatan || ''

    // Pastikan baris memiliki minimal satu konteks tabel karyawan (agar catatan kaki bebas di luar tabel tidak ikut masuk),
    // namun JANGAN membuang karyawan yang kolom JABATAN atau NIK-nya masih kosong di Excel!
    const hasAnyEmployeeContext = Boolean(
      position ||
        nik ||
        cleanBadge ||
        hrMetadata.no_urut ||
        hrMetadata.tgl_masuk_kerja ||
        hrMetadata.nomor_rekening ||
        hrMetadata.status_kepegawaian ||
        hrMetadata.agama ||
        hrMetadata.tempat_lahir ||
        hrMetadata.tanggal_lahir ||
        hrMetadata.telephone ||
        hrMetadata.alamat ||
        hrMetadata.pendidikan ||
        hrMetadata.no_bpjs ||
        hrMetadata.no_bpjs_ketenagakerjaan ||
        hrMetadata.npwp ||
        hrMetadata.kk ||
        hrMetadata.golongan_darah ||
        hrMetadata.nama_di_bank ||
        rowRig ||
        rowCrew
    )

    const hasMappedNameColumn = Boolean(
      columnFieldMap &&
        (columnFieldMap.includes('nama') ||
          columnFieldMap.includes('nama_di_bank'))
    )

    if (!hasAnyEmployeeContext && !hasMappedNameColumn) {
      continue
    }

    const statusRaw = (hrMetadata.status_kepegawaian || '').toUpperCase()
    const isActive =
      statusRaw === 'NONAKTIF' ||
      statusRaw === 'NON AKTIF' ||
      statusRaw === 'RESIGN' ||
      statusRaw === 'BERHENTI'
        ? false
        : true

    const empIndex = results.length
    if (!rowRig) {
      pendingRigEmployeeIndices.push(empIndex)
    } else {
      employeesSinceLastRigHeader += 1
    }

    results.push({
      full_name: fullName.replace(/\s+/g, ' ').trim(),
      nik: nik || null,
      employee_number: nik || null,
      badge_number: cleanBadge || null,
      position: position || null,
      rig_code: rowRig?.rig_code || null,
      rig_name: rowRig?.rig_name || null,
      crew: rowCrew || null,
      is_active: isActive,
      hr_metadata: {
        ...hrMetadata,
        ...(position ? { jabatan: position } : {}),
        ...(nik ? { nik } : {}),
        rig_code: rowRig?.rig_code || null,
        rig_name: rowRig?.rig_name || null,
        crew: rowCrew || null,
      },
    })
  }

  // Jika di akhir sheet masih ada baris karyawan tanpa Rig (pending), gunakan Rig terakhir yang terdeteksi di sheet tersebut
  if (pendingRigEmployeeIndices.length > 0 && lastKnownRig) {
    applyBackfillRig(lastKnownRig)
  }

  // Simpan referensi columnFieldMap terakhir untuk diteruskan ke sheet berikutnya jika file .xlsx multi-sheet
  results.lastColumnFieldMap = columnFieldMap

  return results
}

/**
 * Parser CSV / TSV (mendukung pemisah Tab, Titik Koma ';', atau Koma ',')
 */
export function parseDelimitedTextToGrid(text) {
  const cleanText = String(text || '').replace(/^\uFEFF/, '')
  if (!cleanText.trim()) return []

  const sampleLines = cleanText
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 10)
    .join('\n')

  let delimiter = ','
  const tabCount = (sampleLines.match(/\t/g) || []).length
  const semiCount = (sampleLines.match(/;/g) || []).length
  const commaCount = (sampleLines.match(/,/g) || []).length

  if (tabCount >= semiCount && tabCount >= commaCount && tabCount > 0) {
    delimiter = '\t'
  } else if (semiCount > commaCount) {
    delimiter = ';'
  }

  const rows = []
  let currentRow = []
  let currentVal = ''
  let inQuotes = false

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i]
    const nextCh = cleanText[i + 1]

    if (inQuotes) {
      if (ch === '"' && nextCh === '"') {
        currentVal += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentVal += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      currentRow.push(currentVal.trim())
      currentVal = ''
    } else if (ch === '\r' && nextCh === '\n') {
      currentRow.push(currentVal.trim())
      rows.push(currentRow)
      currentRow = []
      currentVal = ''
      i += 1
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentVal.trim())
      rows.push(currentRow)
      currentRow = []
      currentVal = ''
    } else {
      currentVal += ch
    }
  }

  if (currentVal.length > 0 || currentRow.length > 0) {
    currentRow.push(currentVal.trim())
    rows.push(currentRow)
  }

  return rows
}

/**
 * Parser Native File Excel (.xlsx) di Browser (Membaca semua worksheet + sharedStrings)
 */
async function extractZipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer)
  const view = new DataView(arrayBuffer)
  const entries = {}

  let eocdOffset = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset === -1) {
    throw new Error('File bukan format Excel (.xlsx) yang valid.')
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true)
  let cdOffset = view.getUint32(eocdOffset + 16, true)
  const decoder = new TextDecoder('utf-8')

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break

    const compressionMethod = view.getUint16(cdOffset + 10, true)
    const compressedSize = view.getUint32(cdOffset + 20, true)
    const fileNameLen = view.getUint16(cdOffset + 28, true)
    const extraLen = view.getUint16(cdOffset + 30, true)
    const commentLen = view.getUint16(cdOffset + 32, true)
    const localHeaderOffset = view.getUint32(cdOffset + 42, true)

    const fileName = decoder.decode(
      bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen)
    )

    const localFileNameLen = view.getUint16(localHeaderOffset + 26, true)
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true)
    const dataStart = localHeaderOffset + 30 + localFileNameLen + localExtraLen
    const compressedBytes = bytes.subarray(dataStart, dataStart + compressedSize)

    if (
      fileName === 'xl/sharedStrings.xml' ||
      fileName === 'xl/workbook.xml' ||
      fileName === 'xl/_rels/workbook.xml.rels' ||
      (fileName.startsWith('xl/worksheets/') && fileName.endsWith('.xml'))
    ) {
      if (compressionMethod === 0) {
        entries[fileName] = decoder.decode(compressedBytes)
      } else if (compressionMethod === 8) {
        const ds = new DecompressionStream('deflate-raw')
        const writer = ds.writable.getWriter()
        writer.write(compressedBytes)
        writer.close()
        const decompressedBuf = await new Response(ds.readable).arrayBuffer()
        entries[fileName] = decoder.decode(decompressedBuf)
      }
    }

    cdOffset += 46 + fileNameLen + extraLen + commentLen
  }

  return entries
}

function colLettersToIndex(letters) {
  let col = 0
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64)
  }
  return col - 1
}

function getXmlTags(parentEl, localName) {
  if (!parentEl) return []
  const direct = parentEl.getElementsByTagName(localName)
  if (direct && direct.length > 0) return direct
  if (typeof parentEl.getElementsByTagNameNS === 'function') {
    return parentEl.getElementsByTagNameNS('*', localName)
  }
  return direct
}

function parseSheetXmlToGrid(sheetXml, sharedStrings, domParser) {
  const sheetDoc = domParser.parseFromString(sheetXml, 'application/xml')
  const rowNodes = getXmlTags(sheetDoc, 'row')
  const grid = []

  for (let i = 0; i < rowNodes.length; i += 1) {
    const rowEl = rowNodes[i]
    const cNodes = getXmlTags(rowEl, 'c')
    const rowArr = []

    for (let j = 0; j < cNodes.length; j += 1) {
      const cEl = cNodes[j]
      const ref = cEl.getAttribute('r') || ''
      const colMatch = ref.match(/^[A-Z]+/)
      const colIdx = colMatch ? colLettersToIndex(colMatch[0]) : j

      const type = cEl.getAttribute('t')
      const vNode = getXmlTags(cEl, 'v')[0]
      const isNode = getXmlTags(cEl, 'is')[0]

      let cellValue = ''
      if (type === 's' && vNode) {
        const ssIdx = parseInt(vNode.textContent || '0', 10)
        cellValue = sharedStrings[ssIdx] ?? ''
      } else if (type === 'inlineStr' && isNode) {
        const tNodes = getXmlTags(isNode, 't')
        if (tNodes.length > 0) {
          for (let tIdx = 0; tIdx < tNodes.length; tIdx += 1) {
            cellValue += tNodes[tIdx].textContent || ''
          }
        } else {
          cellValue = isNode.textContent || ''
        }
      } else if (vNode) {
        cellValue = vNode.textContent || ''
      }

      rowArr[colIdx] = String(cellValue).trim()
    }

    for (let k = 0; k < rowArr.length; k += 1) {
      if (rowArr[k] === undefined) rowArr[k] = ''
    }
    grid.push(rowArr)
  }

  return grid
}

export async function parseEmployeeImportFile(file) {
  const fileName = (file?.name || '').toLowerCase()
  if (fileName.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer()
    const entries = await extractZipEntries(buffer)
    const domParser = new DOMParser()

    // 1. Baca sharedStrings.xml (abaikan phonetic ruby <rPh>)
    const sharedStrings = []
    if (entries['xl/sharedStrings.xml']) {
      const ssDoc = domParser.parseFromString(
        entries['xl/sharedStrings.xml'],
        'application/xml'
      )
      const siNodes = getXmlTags(ssDoc, 'si')
      for (let i = 0; i < siNodes.length; i += 1) {
        const tNodes = getXmlTags(siNodes[i], 't')
        let text = ''
        for (let j = 0; j < tNodes.length; j += 1) {
          const parentTag = (tNodes[j].parentNode?.localName || '').toLowerCase()
          if (parentTag === 'rph') continue
          text += tNodes[j].textContent || ''
        }
        sharedStrings.push(text)
      }
    }

    // 2. Petakan relasi rId -> target worksheet dari xl/_rels/workbook.xml.rels
    const relsMap = {}
    if (entries['xl/_rels/workbook.xml.rels']) {
      const relsDoc = domParser.parseFromString(
        entries['xl/_rels/workbook.xml.rels'],
        'application/xml'
      )
      const relNodes = getXmlTags(relsDoc, 'Relationship')
      for (let i = 0; i < relNodes.length; i += 1) {
        const id = relNodes[i].getAttribute('Id')
        let target = relNodes[i].getAttribute('Target') || ''
        target = target
          .replace(/^\/+/, '')
          .replace(/^(\.\.\/)+/, '')
          .replace(/^xl\//, '')
        if (target) {
          target = `xl/${target}`
        }
        if (id && target) {
          relsMap[id] = target
        }
      }
    }

    // 3. Baca urutan & nama sheet dari xl/workbook.xml
    const orderedSheets = []
    const visitedKeys = new Set()
    if (entries['xl/workbook.xml']) {
      const wbDoc = domParser.parseFromString(
        entries['xl/workbook.xml'],
        'application/xml'
      )
      const sheetNodes = getXmlTags(wbDoc, 'sheet')
      for (let i = 0; i < sheetNodes.length; i += 1) {
        const name = sheetNodes[i].getAttribute('name') || `Sheet${i + 1}`
        const rId =
          sheetNodes[i].getAttribute('r:id') ||
          sheetNodes[i].getAttributeNS(
            'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
            'id'
          )
        const targetKey =
          (rId && relsMap[rId]) || `xl/worksheets/sheet${i + 1}.xml`
        if (entries[targetKey] && !visitedKeys.has(targetKey)) {
          orderedSheets.push({ key: targetKey, name })
          visitedKeys.add(targetKey)
        }
      }
    }

    // Tambahkan worksheet lain yang belum masuk daftar
    const remainingKeys = Object.keys(entries)
      .filter(
        (k) =>
          k.startsWith('xl/worksheets/') &&
          k.endsWith('.xml') &&
          !visitedKeys.has(k)
      )
      .sort((a, b) => {
        const numA = parseInt((a.match(/(\d+)\.xml/) || [])[1] || '0', 10)
        const numB = parseInt((b.match(/(\d+)\.xml/) || [])[1] || '0', 10)
        return numA - numB
      })

    remainingKeys.forEach((key, idx) => {
      orderedSheets.push({ key, name: `Sheet${orderedSheets.length + idx + 1}` })
    })

    if (orderedSheets.length === 0) {
      throw new Error('Lembar kerja (worksheet) tidak ditemukan di dalam file Excel.')
    }

    let allEmployees = []
    let carriedColumnFieldMap = null
    orderedSheets.forEach(({ key, name }) => {
      const grid = parseSheetXmlToGrid(entries[key], sharedStrings, domParser)
      const sheetEmployees = mapRawRowsToEmployees(
        grid,
        name,
        carriedColumnFieldMap
      )
      if (sheetEmployees.lastColumnFieldMap) {
        carriedColumnFieldMap = sheetEmployees.lastColumnFieldMap
      }
      allEmployees = allEmployees.concat(sheetEmployees)
    })

    return allEmployees
  }

  const text = await file.text()
  const grid = parseDelimitedTextToGrid(text)
  return mapRawRowsToEmployees(grid)
}
