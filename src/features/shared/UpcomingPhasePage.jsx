import { useNavigate } from 'react-router-dom'
import { Layers, ArrowLeft, CheckCircle2 } from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Modal'

export function UpcomingPhasePage({ title, phaseNumber, description, highlights = [] }) {
  const navigate = useNavigate()

  return (
    <div className="max-w-2xl mx-auto py-8">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <Badge className="bg-blue-50 text-blue-700 border-blue-200">
              <Layers className="h-3.5 w-3.5" />
              Dijadwalkan pada PRD {phaseNumber}
            </Badge>
          </div>
          <CardTitle className="mt-2 text-lg">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-slate-600">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2">
            <p className="font-semibold text-slate-800">
              Cakupan Fitur Modul Ini pada Tahap Berikutnya:
            </p>
            <ul className="space-y-1.5">
              {highlights.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/dashboard')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Dashboard
            </Button>
            <Button size="sm" onClick={() => navigate('/kp')}>
              Kelola Data KP (PRD 1)
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
