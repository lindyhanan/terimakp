import { useEffect, useMemo, useState } from 'react'
import {
  Users,
  Plus,
  Search,
  Edit2,
  Eye,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Upload,
} from 'lucide-react'
import {
  fetchEmployees,
  fetchRigs,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  deleteEmployeesBatch,
  cleanupDuplicateEmployees,
  assignRigToEmployeesBatch,
  importEmployeesBatch,
} from '../../api/kpRepository'
import {
  DEFAULT_RIG_CREWS,
  EXCEL_STANDARD_POSITIONS,
  parseEmployeeImportFile,
  parseDelimitedTextToGrid,
  mapRawRowsToEmployees,
  deduplicateParsedEmployees,
  findMatchingExistingEmployee,
  findDuplicateEmployeeGroups,
  normalizeKtpNumber,
} from '../../lib/employeeImportParser'
import { useAuth } from '../../context/AuthContext'
import { formatDateId, getExpiryStatusMeta } from '../../lib/formatters'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Input, Label, Select, Textarea } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Badge, Modal } from '../../components/ui/Modal'

export function EmployeesPage() {
  const { isOperationalUser } = useAuth()
  const canManageEmployees = isOperationalUser !== false

  const [employees, setEmployees] = useState([])
  const [rigs, setRigs] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [rigFilter, setRigFilter] = useState('all')
  const [crewFilter, setCrewFilter] = useState('all')
  const [positionFilter, setPositionFilter] = useState('all')
  const [feedback, setFeedback] = useState(null)

  // Pilihan Checkbox untuk Hapus Terpilih / Atur Rig Massal
  const [selectedIds, setSelectedIds] = useState([])

  // Modal Konfirmasi Hapus (Satu-satu, Terpilih, atau Keseluruhan)
  const [deleteConfirmModal, setDeleteConfirmModal] = useState({
    open: false,
    mode: 'single', // 'single' | 'selected' | 'all'
    targetEmp: null,
  })
  const [deleting, setDeleting] = useState(false)

  // Modal Atur Rig & Crew Massal (untuk karyawan yang belum ada Rig-nya)
  const [bulkRigModalOpen, setBulkRigModalOpen] = useState(false)
  const [bulkRigForm, setBulkRigForm] = useState({
    rig_id: '',
    crew: 'CREW A',
  })
  const [savingBulkRig, setSavingBulkRig] = useState(false)

  // Modal Tambah / Edit Karyawan
  const [modalOpen, setModalOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState(null)
  const [detailEmp, setDetailEmp] = useState(null)
  const [formData, setFormData] = useState({
    nik: '',
    badge_number: '',
    full_name: '',
    position: '',
    rig_id: '',
    crew: 'CREW A',
    is_active: true,
  })
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  // Modal Import Data Karyawan (Excel .xlsx / .csv / Copy-Paste Excel)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importDefaultRigId, setImportDefaultRigId] = useState('')
  const [importOnDuplicate, setImportOnDuplicate] = useState('replace_newest') // 'replace_newest' | 'replace_all' | 'skip'
  const [importPasteText, setImportPasteText] = useState('')
  const [importPreviewRows, setImportPreviewRows] = useState([])
  const [importDuplicateInFileCount, setImportDuplicateInFileCount] = useState(0)
  const [importFileName, setImportFileName] = useState('')
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState(null)

  async function loadAll() {
    setLoading(true)
    try {
      const [empData, rigData] = await Promise.all([
        fetchEmployees(),
        fetchRigs(),
      ])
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
    Promise.all([fetchEmployees(), fetchRigs()])
      .then(([empData, rigData]) => {
        if (!ignore) {
          setEmployees(empData)
          setRigs(rigData)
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

  // Daftar Crew yang tersedia berdasarkan Rig yang sedang dipilih pada filter
  const availableCrewOptions = useMemo(() => {
    const crewSet = new Set(DEFAULT_RIG_CREWS)
    if (rigFilter !== 'all') {
      const selectedRig = rigs.find((r) => r.id === rigFilter)
      ;(selectedRig?.crews || DEFAULT_RIG_CREWS).forEach((c) => crewSet.add(c))
    } else {
      rigs.forEach((r) => {
        ;(r.crews || []).forEach((c) => crewSet.add(c))
      })
    }
    employees.forEach((e) => {
      const empCrew = e.crew || e.hr_metadata?.crew
      if (empCrew && (rigFilter === 'all' || e.rig_id === rigFilter)) {
        crewSet.add(empCrew.toUpperCase())
      }
    })
    return Array.from(crewSet)
  }, [rigs, employees, rigFilter])

  // Daftar Jabatan yang tersedia berdasarkan data hasil import Excel + daftar Jabatan standar Excel HR
  const availablePositionOptions = useMemo(() => {
    const posMap = new Map()
    // 1. Masukkan seluruh Jabatan yang ada pada data karyawan hasil import Excel terlebih dahulu
    employees.forEach((e) => {
      const rawPos = (e.position || e.hr_metadata?.jabatan || '').trim()
      if (rawPos && rawPos !== '-') {
        const key = rawPos.toUpperCase()
        if (!posMap.has(key)) {
          posMap.set(key, { label: rawPos.toUpperCase(), count: 0 })
        }
        posMap.get(key).count += 1
      }
    })
    // 2. Tambahkan Jabatan standar Excel HR jika belum ada di dalam map
    EXCEL_STANDARD_POSITIONS.forEach((stdPos) => {
      const key = stdPos.toUpperCase()
      if (!posMap.has(key)) {
        posMap.set(key, { label: stdPos, count: 0 })
      }
    })
    return Array.from(posMap.values())
  }, [employees])

  // Daftar Crew untuk Rig yang dipilih di Modal Form Tambah/Edit Karyawan
  const formRigCrews = useMemo(() => {
    const selectedRig = rigs.find((r) => r.id === formData.rig_id)
    return selectedRig?.crews?.length ? selectedRig.crews : DEFAULT_RIG_CREWS
  }, [rigs, formData.rig_id])

  // Jumlah karyawan yang belum memiliki Rig
  const unassignedRigEmployees = useMemo(
    () => employees.filter((e) => !e.rig && !e.rig_id),
    [employees]
  )

  // Deteksi duplikat karyawan yang ada di daftar
  const duplicateSummary = useMemo(() => {
    const groups = findDuplicateEmployeeGroups(employees)
    const duplicateCount = groups.reduce(
      (sum, grp) => sum + grp.duplicates.length,
      0
    )
    return {
      groupCount: groups.length,
      duplicateCount,
    }
  }, [employees])

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return employees.filter((emp) => {
      if (rigFilter === 'no_rig') {
        if (emp.rig || emp.rig_id) return false
      } else if (rigFilter !== 'all' && emp.rig_id !== rigFilter) {
        return false
      }
      const empCrew = (emp.crew || emp.hr_metadata?.crew || '').toUpperCase()
      if (crewFilter !== 'all' && empCrew !== crewFilter) return false

      const empPositionUpper = (
        emp.position ||
        emp.hr_metadata?.jabatan ||
        ''
      )
        .trim()
        .toUpperCase()
      if (positionFilter === 'no_position') {
        if (empPositionUpper && empPositionUpper !== '-') return false
      } else if (
        positionFilter !== 'all' &&
        empPositionUpper !== positionFilter
      ) {
        return false
      }

      if (!q) return true
      const nik = (emp.nik || emp.employee_number || '').toLowerCase()
      const badge = (
        emp.badge_number ||
        emp.hr_metadata?.badge ||
        ''
      ).toLowerCase()
      const jabatan = empPositionUpper.toLowerCase()
      return (
        emp.full_name.toLowerCase().includes(q) ||
        nik.includes(q) ||
        badge.includes(q) ||
        jabatan.includes(q) ||
        empCrew.toLowerCase().includes(q) ||
        (emp.rig?.rig_code || '').toLowerCase().includes(q)
      )
    })
  }, [employees, search, rigFilter, crewFilter, positionFilter])

  const allFilteredSelected =
    filteredEmployees.length > 0 &&
    filteredEmployees.every((e) => selectedIds.includes(e.id))

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      const filteredIdSet = new Set(filteredEmployees.map((e) => e.id))
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)))
    } else {
      const nextSet = new Set(selectedIds)
      filteredEmployees.forEach((e) => nextSet.add(e.id))
      setSelectedIds(Array.from(nextSet))
    }
  }

  function toggleSelectOne(empId) {
    setSelectedIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    )
  }

  function openSingleDeleteModal(emp) {
    setDeleteConfirmModal({
      open: true,
      mode: 'single',
      targetEmp: emp,
    })
  }

  function openSelectedDeleteModal() {
    if (selectedIds.length === 0) return
    setDeleteConfirmModal({
      open: true,
      mode: 'selected',
      targetEmp: null,
    })
  }

  function openAllDeleteModal() {
    if (employees.length === 0) return
    setDeleteConfirmModal({
      open: true,
      mode: 'all',
      targetEmp: null,
    })
  }

  function openDuplicatesDeleteModal() {
    setDeleteConfirmModal({
      open: true,
      mode: 'duplicates',
      targetEmp: null,
    })
  }

  async function handleConfirmDelete() {
    setDeleting(true)
    try {
      if (deleteConfirmModal.mode === 'single' && deleteConfirmModal.targetEmp) {
        const empName = deleteConfirmModal.targetEmp.full_name
        await deleteEmployee(deleteConfirmModal.targetEmp.id)
        setSelectedIds((prev) =>
          prev.filter((id) => id !== deleteConfirmModal.targetEmp.id)
        )
        setFeedback({
          type: 'success',
          message: `Karyawan "${empName}" berhasil dihapus.`,
        })
      } else if (deleteConfirmModal.mode === 'selected') {
        const res = await deleteEmployeesBatch(selectedIds)
        setSelectedIds([])
        setFeedback({
          type: 'success',
          message: `${res.deletedCount} data karyawan terpilih berhasil dihapus.`,
        })
      } else if (deleteConfirmModal.mode === 'all') {
        const allIds = employees.map((e) => e.id)
        const res = await deleteEmployeesBatch(allIds)
        setSelectedIds([])
        setFeedback({
          type: 'success',
          message: `Seluruh data karyawan (${res.deletedCount} karyawan) berhasil dihapus.`,
        })
      } else if (deleteConfirmModal.mode === 'duplicates') {
        const res = await cleanupDuplicateEmployees()
        setSelectedIds([])
        const totalCleaned =
          (res.deletedDuplicatesCount || 0) + (res.deletedOrphansCount || 0)
        setFeedback({
          type: 'success',
          message:
            totalCleaned > 0
              ? `${totalCleaned} data duplikat/tertimpa berhasil dihapus dari database.`
              : 'Data karyawan sudah bersih (tidak ada duplikat).',
        })
      }
      setDeleteConfirmModal({ open: false, mode: 'single', targetEmp: null })
      await loadAll()
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Gagal menghapus data karyawan.',
      })
    } finally {
      setDeleting(false)
    }
  }

  function openBulkRigModal(targetIds = null) {
    if (Array.isArray(targetIds) && targetIds.length > 0) {
      setSelectedIds(targetIds)
    }
    const defaultRig = rigs.find((r) => r.is_active)
    setBulkRigForm({
      rig_id: defaultRig?.id || '',
      crew: defaultRig?.crews?.[0] || 'CREW A',
    })
    setBulkRigModalOpen(true)
  }

  async function handleSaveBulkRig(e) {
    e.preventDefault()
    if (!bulkRigForm.rig_id || selectedIds.length === 0) return
    setSavingBulkRig(true)
    try {
      const res = await assignRigToEmployeesBatch(
        selectedIds,
        bulkRigForm.rig_id,
        bulkRigForm.crew || null
      )
      setBulkRigModalOpen(false)
      setSelectedIds([])
      setFeedback({
        type: 'success',
        message: `Rig & Crew untuk ${res.updatedCount} karyawan berhasil diperbarui.`,
      })
      await loadAll()
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Gagal mengatur Rig karyawan.',
      })
    } finally {
      setSavingBulkRig(false)
    }
  }

  function openCreateModal() {
    setEditingEmp(null)
    const defaultRig = rigs.find((r) => r.is_active)
    setFormData({
      nik: '',
      badge_number: '',
      full_name: '',
      position: '',
      rig_id: defaultRig?.id || '',
      crew: defaultRig?.crews?.[0] || 'CREW A',
      is_active: true,
    })
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(emp) {
    setEditingEmp(emp)
    const rawCandidateNik = String(
      emp.nik || emp.hr_metadata?.nik || emp.employee_number || ''
    )
      .replace(/^['`]+/, '')
      .replace(/[\s.-]/g, '')
      .trim()
    const cleanNumericNik = /^\d+$/.test(rawCandidateNik)
      ? rawCandidateNik.slice(0, 16)
      : ''
    const existingBadge =
      emp.badge_number ||
      emp.hr_metadata?.badge ||
      (!cleanNumericNik && rawCandidateNik ? rawCandidateNik : '')
    const matchedRigByCode =
      !emp.rig_id && emp.rig?.rig_code
        ? rigs.find(
            (r) =>
              r.rig_code.toUpperCase() ===
              String(emp.rig.rig_code).toUpperCase()
          )?.id || ''
        : ''

    setFormData({
      nik: cleanNumericNik,
      badge_number: existingBadge,
      full_name: emp.full_name,
      position: emp.position || emp.hr_metadata?.jabatan || '',
      rig_id: emp.rig_id || matchedRigByCode || '',
      crew: emp.crew || emp.hr_metadata?.crew || 'CREW A',
      is_active: emp.is_active,
    })
    setFormError('')
    setModalOpen(true)
  }

  // Analisis deteksi duplikat terhadap database saat ini untuk pratinjau sebelum import
  const importAnalysis = useMemo(() => {
    const claimedExistingIds = new Set()
    const rows = importPreviewRows.map((row) => {
      const availableExisting = employees.filter(
        (e) => !claimedExistingIds.has(e.id)
      )
      const match = findMatchingExistingEmployee(row, availableExisting) || null
      if (match?.id) {
        claimedExistingIds.add(match.id)
      }
      return {
        ...row,
        existingMatch: match,
      }
    })
    const existingCount = rows.filter((r) => Boolean(r.existingMatch)).length
    const newCount = rows.length - existingCount
    // Rig wajib & No. KTP (NIK) wajib: hitung baris yang belum lengkap untuk peringatan
    const missingRigCount = rows.filter((r) => !r.rig_code).length
    const missingKtpRows = rows.filter((r) => !normalizeKtpNumber(r.nik))
    return {
      rows,
      newCount,
      existingCount,
      missingRigCount,
      missingKtpCount: missingKtpRows.length,
    }
  }, [importPreviewRows, employees])

  function openImportModal() {
    setImportFileName('')
    setImportPasteText('')
    setImportPreviewRows([])
    setImportDuplicateInFileCount(0)
    setImportError('')
    setImportDefaultRigId('')
    setImportOnDuplicate('replace_newest')
    setImportProgress(null)
    setImportModalOpen(true)
  }

  async function handleImportFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setImportError('')
    setImportFileName(file.name)
    try {
      const parsed = await parseEmployeeImportFile(file)
      const { uniqueRows, duplicateInFileCount } =
        deduplicateParsedEmployees(parsed)
      if (uniqueRows.length === 0) {
        setImportError(
          'Tidak ditemukan baris karyawan. Pastikan file memiliki kolom NAMA, JABATAN, atau NIK.'
        )
      }
      setImportPreviewRows(uniqueRows)
      setImportDuplicateInFileCount(duplicateInFileCount)
    } catch (err) {
      setImportError(err.message || 'Gagal membaca file import.')
      setImportPreviewRows([])
      setImportDuplicateInFileCount(0)
    }
  }

  function handlePasteTextChange(val) {
    setImportPasteText(val)
    setImportError('')
    if (!val.trim()) {
      setImportPreviewRows([])
      setImportDuplicateInFileCount(0)
      return
    }
    const grid = parseDelimitedTextToGrid(val)
    const parsed = mapRawRowsToEmployees(grid)
    const { uniqueRows, duplicateInFileCount } =
      deduplicateParsedEmployees(parsed)
    setImportPreviewRows(uniqueRows)
    setImportDuplicateInFileCount(duplicateInFileCount)
  }

  async function handleConfirmImport(e) {
    e.preventDefault()
    if (importPreviewRows.length === 0) {
      setImportError('Pilih file Excel/CSV atau tempel data karyawan terlebih dahulu.')
      return
    }
    if (importAnalysis.missingRigCount > 0 && !importDefaultRigId) {
      setImportError(
        `Rig karyawan wajib diisi. Terdapat ${importAnalysis.missingRigCount} karyawan tanpa kode Rig di file — silakan pilih "Rig Default" untuk karyawan tersebut.`
      )
      return
    }
    setImportError('')
    setImporting(true)
    setImportProgress({
      percent: 0,
      processed: 0,
      total: importPreviewRows.length,
      currentName: 'Menyiapkan data...',
      insertedCount: 0,
      updatedCount: 0,
      deletedOldCount: 0,
      skippedCount: 0,
      failedCount: 0,
    })
    try {
      const result = await importEmployeesBatch(
        importPreviewRows,
        importDefaultRigId || null,
        {
          onDuplicate: importOnDuplicate,
          onProgress: (prog) => setImportProgress(prog),
        }
      )
      const rigNote =
        result.createdRigsCount > 0
          ? `, ${result.createdRigsCount} Rig baru ditambahkan`
          : ''
      const failNote =
        result.failedCount > 0 ? `, ${result.failedCount} gagal` : ''
      const pct = result.percentImported ?? 100
      await new Promise((resolve) => setTimeout(resolve, 350))
      setFeedback({
        type: 'success',
        message: `Import selesai ${pct}% (${result.totalProcessed}/${result.totalRows}): ${result.insertedCount} baru, ${result.updatedCount} diperbarui${rigNote}${failNote}.`,
      })
      setImportModalOpen(false)
      setImportProgress(null)
      await loadAll()
    } catch (err) {
      setImportError(err.message || 'Gagal mengimport data karyawan.')
    } finally {
      setImporting(false)
    }
  }

  async function handleSave(e) {
    e.preventDefault()
    setFormError('')

    // Validasi wajib: No. KTP (NIK) 16 digit & Rig. Badge opsional.
    const cleanKtp = normalizeKtpNumber(formData.nik)
    if (!String(formData.nik || '').trim()) {
      setFormError('Nomor KTP (NIK) wajib diisi sebagai identitas karyawan.')
      return
    }
    if (!cleanKtp) {
      setFormError('Nomor KTP (NIK) harus terdiri dari 16 digit angka.')
      return
    }
    if (!formData.rig_id) {
      setFormError('Rig karyawan wajib dipilih.')
      return
    }

    setSaving(true)
    const payload = {
      ...formData,
      nik: cleanKtp,
      employee_number: cleanKtp,
      badge_number: formData.badge_number?.trim() || null,
      enforceRequiredFields: true,
    }
    try {
      if (editingEmp) {
        const restMeta = { ...(editingEmp.hr_metadata || {}) }
        delete restMeta.badge
        await updateEmployee(editingEmp.id, {
          ...payload,
          hr_metadata: {
            ...restMeta,
            ...(payload.badge_number ? { badge: payload.badge_number } : {}),
          },
          replaceFullMetadata: true,
        })
        setFeedback({
          type: 'success',
          message: `Data karyawan ${formData.full_name} berhasil diperbarui.`,
        })
      } else {
        await createEmployee(payload)
        setFeedback({
          type: 'success',
          message: `Karyawan ${formData.full_name} berhasil ditambahkan.`,
        })
      }
      setModalOpen(false)
      await loadAll()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Data Karyawan</h2>
        </div>
        {canManageEmployees && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openBulkRigModal(selectedIds)}
                >
                  <Edit2 className="h-4 w-4 text-blue-600" />
                  Atur Rig Terpilih ({selectedIds.length})
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={openSelectedDeleteModal}
                >
                  <Trash2 className="h-4 w-4" />
                  Hapus Terpilih ({selectedIds.length})
                </Button>
              </>
            )}
            {employees.length > 0 && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className={
                    duplicateSummary.duplicateCount > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }
                  onClick={openDuplicatesDeleteModal}
                >
                  <Trash2
                    className={`h-4 w-4 ${
                      duplicateSummary.duplicateCount > 0
                        ? 'text-amber-700'
                        : 'text-slate-500'
                    }`}
                  />
                  Hapus Duplikat
                  {duplicateSummary.duplicateCount > 0
                    ? ` (${duplicateSummary.duplicateCount})`
                    : ''}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-200 text-red-600 hover:bg-red-50"
                  onClick={openAllDeleteModal}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                  Hapus Semua ({employees.length})
                </Button>
              </>
            )}
            <Button size="sm" variant="outline" onClick={openImportModal}>
              <Upload className="h-4 w-4 text-blue-600" />
              Import Data Karyawan
            </Button>
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Tambah Karyawan
            </Button>
          </div>
        )}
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

      {/* Peringatan Karyawan Tanpa Rig */}
      {unassignedRigEmployees.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
            <span className="font-medium">
              {unassignedRigEmployees.length} karyawan belum memiliki Rig.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setRigFilter(rigFilter === 'no_rig' ? 'all' : 'no_rig')
              }
            >
              {rigFilter === 'no_rig' ? 'Semua Karyawan' : 'Filter Tanpa Rig'}
            </Button>
            <Button
              size="sm"
              onClick={() =>
                openBulkRigModal(unassignedRigEmployees.map((e) => e.id))
              }
            >
              Atur Rig ({unassignedRigEmployees.length})
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardHeader className="pb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <Input
                placeholder="Cari No. KTP, badge, nama, jabatan..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select
              value={rigFilter}
              onChange={(e) => {
                setRigFilter(e.target.value)
                setCrewFilter('all')
              }}
            >
              <option value="all">Semua Rig ({employees.length})</option>
              {unassignedRigEmployees.length > 0 && (
                <option value="no_rig">
                  Belum Ada Rig ({unassignedRigEmployees.length})
                </option>
              )}
              {rigs.map((rig) => (
                <option key={rig.id} value={rig.id}>
                  {rig.rig_code} — {rig.rig_name}
                </option>
              ))}
            </Select>
            <Select
              value={crewFilter}
              onChange={(e) => setCrewFilter(e.target.value)}
            >
              <option value="all">Semua Crew</option>
              {availableCrewOptions.map((crewName) => (
                <option key={crewName} value={crewName}>
                  {crewName}
                </option>
              ))}
            </Select>
            <Select
              value={positionFilter}
              onChange={(e) => setPositionFilter(e.target.value)}
            >
              <option value="all">Semua Jabatan</option>
              {availablePositionOptions.map((pos) => (
                <option key={pos.label} value={pos.label}>
                  {pos.label}
                  {pos.count > 0 ? ` (${pos.count})` : ''}
                </option>
              ))}
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Memuat data karyawan...
            </div>
          ) : filteredEmployees.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Users className="mx-auto h-8 w-8 text-slate-300" />
              <p className="text-xs text-slate-500">
                Tidak ada karyawan yang sesuai filter.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              {/* Tabel hanya menampilkan: Checkbox, NIK, Nama, Rig (beserta Crew), Jabatan, Status KP, Status Karyawan (+ Aksi Edit / Hapus / Detail) */}
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold">
                    <th className="py-3 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        title="Pilih semua karyawan yang tampil"
                      />
                    </th>
                    <th className="py-3 px-4">No. KTP (NIK)</th>
                    <th className="py-3 px-4">No. Badge</th>
                    <th className="py-3 px-4">Nama</th>
                    <th className="py-3 px-4">Rig</th>
                    <th className="py-3 px-4">Jabatan</th>
                    <th className="py-3 px-4">Status Dokumen</th>
                    <th className="py-3 px-4">Status Karyawan</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.map((emp) => {
                    const currentCards = (emp.kp_cards || []).filter(
                      (c) => c.lifecycle_status === 'current'
                    )
                    const currentCard = currentCards[0] || null
                    const currentDocTypes = Array.from(
                      new Set(
                        currentCards.map((c) => {
                          if (c.document_type) return c.document_type
                          const m = String(c.notes || '').match(
                            /^\[(KP|Badge|SWP|LOP)\]/i
                          )
                          return m ? m[1] : 'KP'
                        })
                      )
                    )
                    const expiryMeta = currentCard
                      ? getExpiryStatusMeta(currentCard.expired_at)
                      : null
                    const rawNikVal = emp.nik || emp.employee_number || ''
                    const validKtp = normalizeKtpNumber(rawNikVal)
                    const badgeDisplay =
                      emp.badge_number || emp.hr_metadata?.badge || '-'
                    const jabatanDisplay =
                      emp.position || emp.hr_metadata?.jabatan || '-'
                    const crewDisplay =
                      emp.crew || emp.hr_metadata?.crew || null
                    const isChecked = selectedIds.includes(emp.id)

                    return (
                      <tr
                        key={emp.id}
                        className={`hover:bg-slate-50/80 ${
                          isChecked ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectOne(emp.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700 tabular-nums">
                          {validKtp ? (
                            validKtp
                          ) : (
                            <button
                              type="button"
                              onClick={() => openEditModal(emp)}
                              className="text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer"
                              title="Klik untuk melengkapi Nomor KTP (16 digit)"
                            >
                              {rawNikVal ? `${rawNikVal} (Edit KTP)` : 'Wajib Isi No. KTP'}
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 tabular-nums">
                          {badgeDisplay}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {emp.full_name}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {emp.rig ? (
                              <span className="font-semibold text-blue-700">
                                {emp.rig.rig_code}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditModal(emp)}
                                className="text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer"
                                title="Klik untuk memilih Rig karyawan ini (wajib)"
                              >
                                Wajib Pilih Rig
                              </button>
                            )}
                            {crewDisplay && (
                              <Badge className="bg-slate-100 text-slate-700 border-slate-200 text-[10px]">
                                {crewDisplay}
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">
                          {jabatanDisplay}
                        </td>
                        <td className="py-3 px-4">
                          {currentCard ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-slate-800">
                                {currentDocTypes.join(' + ')}
                              </span>
                              <Badge className={expiryMeta.badgeClass}>
                                {expiryMeta.label}
                              </Badge>
                            </div>
                          ) : (
                            <span className="text-slate-400">Belum Ada Dokumen</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {emp.is_active ? (
                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                              Aktif
                            </Badge>
                          ) : (
                            <Badge className="bg-slate-100 text-slate-600 border-slate-200">
                              Nonaktif
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(emp)}
                            title="Edit data karyawan"
                          >
                            <Edit2 className="h-3.5 w-3.5 text-blue-600" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="border-red-200 text-red-600 hover:bg-red-50"
                            onClick={() => openSingleDeleteModal(emp)}
                            title="Hapus karyawan ini"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                            Hapus
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDetailEmp(emp)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detail
                          </Button>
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

      {/* Modal Tambah / Edit Karyawan */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingEmp ? 'Edit Data Karyawan' : 'Tambah Karyawan Baru'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="emp_nik" required>
                Nomor KTP (NIK)
              </Label>
              <Input
                id="emp_nik"
                inputMode="numeric"
                maxLength={16}
                placeholder="16 digit, contoh: 1471011205880001"
                value={formData.nik}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    nik: e.target.value.replace(/\D/g, '').slice(0, 16),
                  })
                }
                required
                pattern="\d{16}"
                title="Nomor KTP (NIK) wajib 16 digit angka"
              />
              <p
                className={`mt-1 text-[11px] ${
                  formData.nik && formData.nik.length !== 16
                    ? 'text-red-600'
                    : 'text-slate-500'
                }`}
              >
                {(formData.nik || '').length}/16 digit
              </p>
            </div>
            <div>
              <Label htmlFor="emp_badge">No. Badge (Opsional)</Label>
              <Input
                id="emp_badge"
                placeholder="No. Badge"
                value={formData.badge_number || ''}
                onChange={(e) =>
                  setFormData({ ...formData, badge_number: e.target.value })
                }
              />
            </div>
          </div>
          <div>
            <Label htmlFor="emp_full_name" required>
              Nama Karyawan
            </Label>
            <Input
              id="emp_full_name"
              placeholder="Nama lengkap karyawan"
              value={formData.full_name}
              onChange={(e) =>
                setFormData({ ...formData, full_name: e.target.value })
              }
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="emp_position_select">Jabatan</Label>
            <Select
              id="emp_position_select"
              value={
                availablePositionOptions.some(
                  (p) =>
                    p.label.toUpperCase() ===
                    (formData.position || '').trim().toUpperCase()
                )
                  ? (formData.position || '').trim().toUpperCase()
                  : ''
              }
              onChange={(e) => {
                if (e.target.value) {
                  setFormData({ ...formData, position: e.target.value })
                }
              }}
            >
              <option value="">Pilih Jabatan</option>
              {availablePositionOptions.map((pos) => (
                <option key={pos.label} value={pos.label}>
                  {pos.label}
                </option>
              ))}
            </Select>
            <Input
              id="emp_position"
              placeholder="Atau ketik jabatan lainnya"
              value={formData.position}
              onChange={(e) =>
                setFormData({ ...formData, position: e.target.value })
              }
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="emp_rig" required>
                Rig
              </Label>
              <Select
                id="emp_rig"
                required
                value={formData.rig_id}
                onChange={(e) => {
                  const nextRigId = e.target.value
                  const nextRig = rigs.find((r) => r.id === nextRigId)
                  setFormData({
                    ...formData,
                    rig_id: nextRigId,
                    crew: nextRig?.crews?.[0] || formData.crew || 'CREW A',
                  })
                }}
              >
                <option value="">-- Pilih Rig --</option>
                {rigs
                  .filter((r) => r.is_active || r.id === formData.rig_id)
                  .map((rig) => (
                    <option key={rig.id} value={rig.id}>
                      {rig.rig_code} — {rig.rig_name}
                    </option>
                  ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="emp_crew">Crew pada Rig</Label>
              <Select
                id="emp_crew"
                value={formData.crew}
                onChange={(e) =>
                  setFormData({ ...formData, crew: e.target.value })
                }
              >
                <option value="">-- Tanpa Crew --</option>
                {formRigCrews.map((crewName) => (
                  <option key={crewName} value={crewName}>
                    {crewName}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {editingEmp && (
            <div>
              <Label htmlFor="emp_status">Status Karyawan</Label>
              <Select
                id="emp_status"
                value={formData.is_active ? 'active' : 'inactive'}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    is_active: e.target.value === 'active',
                  })
                }
              >
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </Select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Karyawan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Import Data Karyawan */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Import Data Karyawan"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleConfirmImport} className="space-y-4 text-xs">
          {importError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {importError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="import_file">File Excel / CSV</Label>
              <Input
                id="import_file"
                type="file"
                accept=".xlsx,.csv,.tsv,.txt"
                onChange={handleImportFileChange}
                className="cursor-pointer"
              />
              {importFileName && (
                <p className="mt-1 text-[11px] text-blue-700 font-medium truncate">
                  {importFileName}
                </p>
              )}
            </div>

            <div>
              <Label
                htmlFor="import_default_rig"
                required={importAnalysis.missingRigCount > 0}
              >
                Rig Default
              </Label>
              <Select
                id="import_default_rig"
                value={importDefaultRigId}
                onChange={(e) => setImportDefaultRigId(e.target.value)}
                error={importAnalysis.missingRigCount > 0 && !importDefaultRigId}
              >
                <option value="">
                  {importAnalysis.missingRigCount > 0
                    ? 'Pilih Rig Default'
                    : 'Sesuai File Excel'}
                </option>
                {rigs
                  .filter((r) => r.is_active)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.rig_code} — {r.rig_name}
                    </option>
                  ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="import_on_duplicate">Data Ganda</Label>
              <Select
                id="import_on_duplicate"
                value={importOnDuplicate}
                onChange={(e) => setImportOnDuplicate(e.target.value)}
              >
                <option value="replace_newest">Perbarui Data Terbaru</option>
                <option value="replace_all">Ganti Seluruh Data Lama</option>
                <option value="skip">Lewati Data yang Ada</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="import_paste">Tempel Data Tabel (Opsional)</Label>
            <Textarea
              id="import_paste"
              placeholder="Tempel salinan tabel dari Excel di sini..."
              value={importPasteText}
              onChange={(e) => handlePasteTextChange(e.target.value)}
              className="min-h-[68px] font-mono text-[11px]"
            />
          </div>

          {/* Pratinjau Data yang Akan Diimport */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">
                Pratinjau ({importAnalysis.rows.length} Karyawan)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">
                  {importAnalysis.newCount} Baru
                </Badge>
                {importAnalysis.existingCount > 0 && (
                  <Badge className="bg-blue-50 text-blue-700 border-blue-200">
                    {importAnalysis.existingCount}{' '}
                    {importOnDuplicate === 'skip' ? 'Dilewati' : 'Diperbarui'}
                  </Badge>
                )}
                {importDuplicateInFileCount > 0 && (
                  <Badge className="bg-amber-50 text-amber-800 border-amber-200">
                    {importDuplicateInFileCount} Duplikat Digabung
                  </Badge>
                )}
                {importAnalysis.missingKtpCount > 0 && (
                  <Badge className="bg-red-50 text-red-700 border-red-200">
                    {importAnalysis.missingKtpCount} KTP Belum Lengkap
                  </Badge>
                )}
              </div>
            </div>
            {importAnalysis.rows.length === 0 ? (
              <div className="p-6 text-center text-slate-400">
                Belum ada data yang dipilih.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold sticky top-0 z-10">
                      <th className="py-2 px-3 w-10">#</th>
                      <th className="py-2 px-3">Aksi</th>
                      <th className="py-2 px-3">No. KTP (NIK)</th>
                      <th className="py-2 px-3">Badge</th>
                      <th className="py-2 px-3">Nama</th>
                      <th className="py-2 px-3">Rig</th>
                      <th className="py-2 px-3">Crew</th>
                      <th className="py-2 px-3">Jabatan</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importAnalysis.rows.map((row, idx) => (
                      <tr key={`${row.nik}-${row.full_name}-${idx}`}>
                        <td className="py-2 px-3 tabular-nums text-slate-400 font-medium">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3">
                          {row.existingMatch ? (
                            importOnDuplicate !== 'skip' ? (
                              <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-[10px]">
                                Perbarui
                              </Badge>
                            ) : (
                              <Badge className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]">
                                Lewati
                              </Badge>
                            )
                          ) : (
                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">
                              Baru
                            </Badge>
                          )}
                        </td>
                        <td className="py-2 px-3 tabular-nums text-slate-700">
                          {normalizeKtpNumber(row.nik) ? (
                            row.nik
                          ) : (
                            <span className="text-red-600 font-medium">
                              {row.nik || '-'}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 tabular-nums text-slate-600">
                          {row.badge_number || '-'}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {row.full_name}
                        </td>
                        <td className="py-2 px-3 font-semibold text-blue-700">
                          {row.rig_code || '-'}
                        </td>
                        <td className="py-2 px-3">
                          {row.crew ? (
                            <Badge className="bg-slate-100 text-slate-700 border-slate-200 text-[10px]">
                              {row.crew}
                            </Badge>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {row.position || '-'}
                        </td>
                        <td className="py-2 px-3">
                          {row.is_active ? (
                            <span className="text-emerald-700 font-medium">Aktif</span>
                          ) : (
                            <span className="text-slate-500">Nonaktif</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Indikator Persentase Progress Import Real-Time */}
          {importProgress && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                    {importProgress.percent}%
                  </span>
                  <span className="font-bold text-blue-950">
                    {importProgress.percent >= 100
                      ? 'Import Selesai'
                      : `Mengimport (${importProgress.percent}%)...`}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-blue-800 tabular-nums">
                  {importProgress.processed} / {importProgress.total} Karyawan
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-blue-100 overflow-hidden border border-blue-200">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.max(0, importProgress.percent))}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="truncate max-w-xs">
                  <strong>{importProgress.currentName || '-'}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-emerald-700 font-semibold">
                    +{importProgress.insertedCount} Baru
                  </span>
                  <span className="text-blue-700 font-semibold">
                    • {importProgress.updatedCount} Diperbarui
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => setImportModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={importing || importAnalysis.rows.length === 0}
            >
              {importing
                ? `Mengimport (${importProgress?.percent ?? 0}%)...`
                : `Import Data (${importAnalysis.rows.length})`}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Detail & Riwayat KP Karyawan */}
      <Modal
        open={Boolean(detailEmp)}
        onClose={() => setDetailEmp(null)}
        title={`Detail Karyawan — ${detailEmp?.full_name || ''}`}
        maxWidth="max-w-xl"
      >
        {detailEmp && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-2 gap-3">
              <div>
                <span className="text-slate-500 block">No. KTP (NIK)</span>
                <strong className="text-slate-900 tabular-nums">
                  {normalizeKtpNumber(detailEmp.nik || detailEmp.employee_number) ||
                    detailEmp.nik ||
                    '-'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">No. Badge</span>
                <strong className="text-slate-900 tabular-nums">
                  {detailEmp.badge_number || detailEmp.hr_metadata?.badge || '-'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Nama Karyawan</span>
                <strong className="text-slate-900">{detailEmp.full_name}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Jabatan</span>
                <strong className="text-slate-900">
                  {detailEmp.position || detailEmp.hr_metadata?.jabatan || '-'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Rig & Crew</span>
                <strong className="text-slate-900">
                  {detailEmp.rig
                    ? `${detailEmp.rig.rig_code} (${detailEmp.rig.rig_name})`
                    : '-'}
                  {(detailEmp.crew || detailEmp.hr_metadata?.crew) &&
                    ` • ${detailEmp.crew || detailEmp.hr_metadata?.crew}`}
                </strong>
              </div>
            </div>

            <div>
              <p className="font-semibold text-slate-800 mb-2">
                Riwayat Kartu Pengemudi ({(detailEmp.kp_cards || []).length})
              </p>
              {(detailEmp.kp_cards || []).length === 0 ? (
                <p className="text-center py-6 text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Belum ada riwayat Kartu Pengemudi.
                </p>
              ) : (
                <div className="space-y-2">
                  {detailEmp.kp_cards.map((card) => {
                    const exp = getExpiryStatusMeta(card.expired_at)
                    const lifecycleLabel =
                      card.lifecycle_status === 'current'
                        ? 'Aktif'
                        : card.lifecycle_status === 'replaced'
                        ? 'Digantikan'
                        : 'Diarsipkan'
                    return (
                      <div
                        key={card.id}
                        className="rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 tabular-nums">
                            No. KP: {card.permit_number}
                          </p>
                          <p className="text-slate-500 mt-0.5">
                            Expired: {formatDateId(card.expired_at)}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <Badge className={exp.badgeClass}>{exp.label}</Badge>
                          <span className="text-[11px] text-slate-500">
                            {lifecycleLabel}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = detailEmp
                    setDetailEmp(null)
                    openEditModal(target)
                  }}
                >
                  <Edit2 className="h-3.5 w-3.5 text-blue-600" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-red-200 text-red-600 hover:bg-red-50"
                  onClick={() => {
                    const target = detailEmp
                    setDetailEmp(null)
                    openSingleDeleteModal(target)
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-600" />
                  Hapus
                </Button>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDetailEmp(null)}
              >
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Konfirmasi Hapus */}
      <Modal
        open={deleteConfirmModal.open}
        onClose={() =>
          setDeleteConfirmModal({ open: false, mode: 'single', targetEmp: null })
        }
        title={
          deleteConfirmModal.mode === 'all'
            ? 'Hapus Seluruh Data Karyawan'
            : deleteConfirmModal.mode === 'selected'
            ? `Hapus ${selectedIds.length} Karyawan Terpilih`
            : deleteConfirmModal.mode === 'duplicates'
            ? 'Hapus Data Duplikat'
            : 'Hapus Karyawan'
        }
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
            {deleteConfirmModal.mode === 'all' ? (
              <p>
                Hapus seluruh data karyawan (<strong>{employees.length} orang</strong>)?
              </p>
            ) : deleteConfirmModal.mode === 'selected' ? (
              <p>
                Hapus <strong>{selectedIds.length} karyawan terpilih</strong>?
              </p>
            ) : deleteConfirmModal.mode === 'duplicates' ? (
              <p>
                {duplicateSummary.duplicateCount > 0 ? (
                  <>
                    Ditemukan <strong>{duplicateSummary.duplicateCount} data duplikat</strong>. Hapus permanen duplikat di database dan pertahankan data terbaru?
                  </>
                ) : (
                  'Periksa dan hapus permanen data duplikat atau sisa data tertimpa di database?'
                )}
              </p>
            ) : (
              <p>
                Hapus data karyawan{' '}
                <strong>{deleteConfirmModal.targetEmp?.full_name}</strong> (KTP:{' '}
                {deleteConfirmModal.targetEmp?.nik ||
                  deleteConfirmModal.targetEmp?.employee_number ||
                  '-'}
                )?
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setDeleteConfirmModal({
                  open: false,
                  mode: 'single',
                  targetEmp: null,
                })
              }
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deleting ? 'Menghapus...' : 'Hapus'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Atur Rig & Crew Massal untuk Karyawan Terpilih / Tanpa Rig */}
      <Modal
        open={bulkRigModalOpen}
        onClose={() => setBulkRigModalOpen(false)}
        title={`Atur Rig & Crew untuk ${selectedIds.length} Karyawan`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveBulkRig} className="space-y-4 text-xs">
          <p className="text-slate-600">
            Pilih Rig dan Crew untuk diterapkan sekaligus pada{' '}
            <strong>{selectedIds.length} karyawan</strong> yang dipilih.
          </p>
          <div>
            <Label htmlFor="bulk_rig_select" required>
              Pilih Rig
            </Label>
            <Select
              id="bulk_rig_select"
              value={bulkRigForm.rig_id}
              onChange={(e) => {
                const nextRigId = e.target.value
                const nextRig = rigs.find((r) => r.id === nextRigId)
                setBulkRigForm({
                  rig_id: nextRigId,
                  crew: nextRig?.crews?.[0] || 'CREW A',
                })
              }}
              required
            >
              <option value="">-- Pilih Rig --</option>
              {rigs
                .filter((r) => r.is_active)
                .map((rig) => (
                  <option key={rig.id} value={rig.id}>
                    {rig.rig_code} — {rig.rig_name}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="bulk_crew_select">Pilih Crew (Opsional)</Label>
            <Select
              id="bulk_crew_select"
              value={bulkRigForm.crew}
              onChange={(e) =>
                setBulkRigForm({ ...bulkRigForm, crew: e.target.value })
              }
            >
              <option value="">-- Pertahankan Crew Masing-Masing --</option>
              {(
                rigs.find((r) => r.id === bulkRigForm.rig_id)?.crews ||
                DEFAULT_RIG_CREWS
              ).map((crewName) => (
                <option key={crewName} value={crewName}>
                  {crewName}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBulkRigModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={savingBulkRig || !bulkRigForm.rig_id}
            >
              {savingBulkRig
                ? 'Menyimpan...'
                : `Simpan Rig (${selectedIds.length} Karyawan)`}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
