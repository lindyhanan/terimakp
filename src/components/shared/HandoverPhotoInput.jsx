import { useEffect, useRef, useState } from 'react'
import { Camera, Upload, Trash2, Check, X } from 'lucide-react'
import { Button } from '../ui/Button'

/**
 * Normalisasi & kompres foto ke format PNG DataURL di bawah batas aman Storage (<= 480 KB)
 * agar foto resolusi tinggi dari HP/kamera dapat diunggah cepat tanpa gagal ukuran/MIME di Supabase.
 */
function compressImageSourceToSafeDataUrl(imgSource, naturalWidth, naturalHeight) {
  const candidateMaxDims = [720, 560, 440, 360, 280]
  const maxAllowedBytes = 480 * 1024
  let lastDataUrl = ''

  for (const maxDim of candidateMaxDims) {
    let targetW = naturalWidth || 640
    let targetH = naturalHeight || 480
    if (targetW > maxDim || targetH > maxDim) {
      const ratio = Math.min(maxDim / targetW, maxDim / targetH)
      targetW = Math.max(1, Math.round(targetW * ratio))
      targetH = Math.max(1, Math.round(targetH * ratio))
    }

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, targetW, targetH)
    ctx.drawImage(imgSource, 0, 0, targetW, targetH)

    const dataUrl = canvas.toDataURL('image/png')
    lastDataUrl = dataUrl
    const approxBytes = Math.ceil(((dataUrl.length - 22) * 3) / 4)
    if (approxBytes <= maxAllowedBytes) {
      return dataUrl
    }
  }

  return lastDataUrl
}

function readFileAsCompressedDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('File yang dipilih harus berupa gambar/foto (.jpg, .png, .webp).'))
      return
    }

    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const dataUrl = compressImageSourceToSafeDataUrl(
          img,
          img.naturalWidth,
          img.naturalHeight
        )
        URL.revokeObjectURL(objectUrl)
        resolve(dataUrl)
      } catch (err) {
        URL.revokeObjectURL(objectUrl)
        reject(err)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Gagal membaca file foto. Silakan pilih foto lain.'))
    }
    img.src = objectUrl
  })
}

/**
 * Komponen Input Foto Bukti Penyerahan KP (Unggah File Foto / Ambil Kamera Langsung)
 */
export function HandoverPhotoInput({ value = null, onChange, disabled = false }) {
  const fileInputRef = useRef(null)
  const mobileCameraInputRef = useRef(null)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const [cameraActive, setCameraActive] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [dragOver, setDragOver] = useState(false)

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setCameraActive(false)
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
    }
  }, [cameraActive])

  async function handleProcessFile(file) {
    if (!file || disabled) return
    setErrorMsg('')
    setProcessing(true)
    try {
      const compressedDataUrl = await readFileAsCompressedDataUrl(file)
      onChange?.(compressedDataUrl)
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memproses foto penyerahan KP.')
    } finally {
      setProcessing(false)
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) {
      handleProcessFile(file)
    }
  }

  async function handleStartCamera() {
    if (disabled) return
    setErrorMsg('')

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      mobileCameraInputRef.current?.click()
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)
    } catch {
      // Fallback ke input kamera perangkat jika izin webcam browser ditolak / tidak tersedia
      mobileCameraInputRef.current?.click()
    }
  }

  function handleCaptureFromVideo() {
    const videoEl = videoRef.current
    if (!videoEl) return
    const vw = videoEl.videoWidth || 640
    const vh = videoEl.videoHeight || 480
    const dataUrl = compressImageSourceToSafeDataUrl(videoEl, vw, vh)
    stopCameraStream()
    onChange?.(dataUrl)
  }

  function handleClearPhoto() {
    stopCameraStream()
    setErrorMsg('')
    onChange?.(null)
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-700">
            Foto Penyerahan KP <span className="text-red-600">*</span>
          </span>
          {value && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200">
              <Check className="h-3 w-3" />
              Terlampir
            </span>
          )}
        </div>

        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClearPhoto}
            disabled={disabled}
            className="h-7 px-2 text-xs text-red-600 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Ganti Foto
          </Button>
        )}
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        disabled={disabled}
      />
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
        disabled={disabled}
      />

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
          {errorMsg}
        </div>
      )}

      {cameraActive ? (
        <div className="rounded-xl border-2 border-blue-500 bg-slate-950 overflow-hidden space-y-2 p-2">
          <div className="relative rounded-lg overflow-hidden bg-black aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={stopCameraStream}
              className="bg-white"
            >
              <X className="h-3.5 w-3.5" />
              Batal
            </Button>
            <Button type="button" size="sm" onClick={handleCaptureFromVideo}>
              <Camera className="h-3.5 w-3.5" />
              Ambil Foto Sekarang
            </Button>
          </div>
        </div>
      ) : value ? (
        <div className="relative rounded-xl border-2 border-emerald-500 bg-slate-50 p-2 overflow-hidden">
          <img
            src={value}
            alt="Foto Bukti Penyerahan KP"
            className="max-h-56 w-full rounded-lg object-contain bg-white"
          />
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            if (!disabled) setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            const droppedFile = e.dataTransfer?.files?.[0]
            if (droppedFile) handleProcessFile(droppedFile)
          }}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
            dragOver
              ? 'border-blue-500 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-blue-400'
          }`}
        >
          <Camera className="mx-auto h-7 w-7 text-slate-400 mb-2" />
          <p className="text-xs font-semibold text-slate-700">
            {processing ? 'Memproses foto...' : 'Unggah atau Ambil Foto Penyerahan KP'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
            JPG, PNG, atau WEBP
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || processing}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              Pilih File
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={disabled || processing}
              onClick={handleStartCamera}
            >
              <Camera className="h-3.5 w-3.5" />
              Kamera
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
