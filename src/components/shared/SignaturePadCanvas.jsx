import { useEffect, useRef, useState } from 'react'
import { Eraser, PenTool, CheckCircle2 } from 'lucide-react'
import { Button } from '../ui/Button'

/**
 * Komponen Tanda Tangan Digital Penerima (Mouse, Touchscreen, Stylus)
 * Memvalidasi jumlah titik goresan agar titik tidak sengaja ditolak sebagai tanda tangan kosong.
 */
export function SignaturePadCanvas({ onChange, disabled = false }) {
  const canvasRef = useRef(null)
  const isDrawingRef = useRef(false)
  const pointsCountRef = useRef(0)
  const [hasValidSignature, setHasValidSignature] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }, [])

  function getPointFromEvent(e) {
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height

    if (e.touches && e.touches.length > 0) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY,
      }
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  function startDrawing(e) {
    if (disabled) return
    e.preventDefault()
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const pt = getPointFromEvent(e)
    isDrawingRef.current = true
    ctx.beginPath()
    ctx.moveTo(pt.x, pt.y)
  }

  function draw(e) {
    if (!isDrawingRef.current || disabled) return
    e.preventDefault()
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const pt = getPointFromEvent(e)
    ctx.lineTo(pt.x, pt.y)
    ctx.stroke()
    pointsCountRef.current += 1
  }

  function stopDrawing(e) {
    if (!isDrawingRef.current) return
    e?.preventDefault?.()
    isDrawingRef.current = false

    const canvas = canvasRef.current
    // Minimal 12 titik goresan agar ketukan tidak sengaja tidak dianggap tanda tangan sah
    if (pointsCountRef.current >= 12) {
      setHasValidSignature(true)
      const dataUrl = canvas.toDataURL('image/png')
      onChange?.(dataUrl)
    } else {
      setHasValidSignature(false)
      onChange?.(null)
    }
  }

  function handleClear() {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    pointsCountRef.current = 0
    setHasValidSignature(false)
    onChange?.(null)
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700 flex items-center gap-1.5">
          <PenTool className="h-3.5 w-3.5 text-blue-600" />
          Area Tanda Tangan Bus Driver Penerima <span className="text-red-600">*</span>
        </span>
        <div className="flex items-center gap-2">
          {hasValidSignature && (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Tanda tangan terisi
            </span>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleClear}
            disabled={disabled}
          >
            <Eraser className="h-3.5 w-3.5" />
            Ulangi Tanda Tangan
          </Button>
        </div>
      </div>

      <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          width={560}
          height={180}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
          className="w-full h-44 touch-none cursor-crosshair block"
        />
        <div className="pointer-events-none absolute inset-x-6 bottom-6 border-b border-slate-200" />
        {!hasValidSignature && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
            Gambar tanda tangan penerima di sini menggunakan mouse atau layar sentuh
          </p>
        )}
      </div>
    </div>
  )
}
