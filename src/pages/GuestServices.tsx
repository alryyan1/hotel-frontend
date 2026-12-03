import { useEffect, useState } from 'react'
import { BedDouble, CheckCircle2, Loader2, UtensilsCrossed, ShoppingCart, Shirt, Bell, ConciergeBell } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import publicApiClient from '../api/publicAxios'

interface OccupiedRoom {
  room_id: number
  number: string
  reservation_id: number
}

interface GeneralService {
  id: number
  name: string
  sort_order: number
  is_active: boolean
}

type Step = 'room' | 'service' | 'success'

/** Generic icon per general service, since the catalog carries no icon field. */
function serviceIcon(name: string) {
  if (name.includes('مطعم')) return <UtensilsCrossed className="size-7" />
  if (name.includes('سوبر') || name.includes('ماركت')) return <ShoppingCart className="size-7" />
  if (name.includes('غسيل')) return <Shirt className="size-7" />
  if (name.includes('استقبال')) return <Bell className="size-7" />
  return <ConciergeBell className="size-7" />
}

export default function GuestServices() {
  const [step, setStep] = useState<Step>('room')
  const [rooms, setRooms] = useState<OccupiedRoom[]>([])
  const [services, setServices] = useState<GeneralService[]>([])
  const [loadingRooms, setLoadingRooms] = useState(true)
  const [loadingServices, setLoadingServices] = useState(false)
  const [selectedRoom, setSelectedRoom] = useState<OccupiedRoom | null>(null)
  const [submittingServiceId, setSubmittingServiceId] = useState<number | null>(null)
  const [lastServiceName, setLastServiceName] = useState('')

  useEffect(() => {
    const fetchRooms = async () => {
      try {
        setLoadingRooms(true)
        const { data } = await publicApiClient.get('/rooms/occupied')
        setRooms(data)
      } catch {
        // publicApiClient's interceptor already toasts the error
      } finally {
        setLoadingRooms(false)
      }
    }
    fetchRooms()
  }, [])

  const chooseRoom = async (room: OccupiedRoom) => {
    setSelectedRoom(room)
    setStep('service')
    try {
      setLoadingServices(true)
      const { data } = await publicApiClient.get('/general-services')
      setServices(data)
    } catch {
      // publicApiClient's interceptor already toasts the error
    } finally {
      setLoadingServices(false)
    }
  }

  const requestService = async (service: GeneralService) => {
    if (!selectedRoom) return
    try {
      setSubmittingServiceId(service.id)
      await publicApiClient.post('/general-service-requests', {
        reservation_id: selectedRoom.reservation_id,
        room_id: selectedRoom.room_id,
        general_service_id: service.id,
      })
      setLastServiceName(service.name)
      toast.success('تم إرسال طلبك بنجاح')
      setStep('success')
    } catch {
      // publicApiClient's interceptor already toasts the error
    } finally {
      setSubmittingServiceId(null)
    }
  }

  const backToServices = () => setStep('service')

  return (
    <div dir="rtl" className="min-h-screen bg-muted/30 flex flex-col items-center p-4 sm:p-6">
      <div className="w-full max-w-md flex flex-col items-center gap-1 py-4">
        <img src="/logo.png" alt="" className="w-20 h-20 object-contain" />
        <h1 className="text-lg font-bold">خدمات النزلاء</h1>
        {selectedRoom && step !== 'room' && (
          <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
            الغرفة {selectedRoom.number}
          </span>
        )}
      </div>

      <div className="w-full max-w-md">
        {step === 'room' && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <p className="text-sm text-muted-foreground text-center">اختر رقم غرفتك</p>
              {loadingRooms ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : rooms.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  لا توجد غرف مسجل بها نزلاء حالياً
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {rooms.map((room) => (
                    <Button
                      key={room.room_id}
                      variant="outline"
                      className="h-16 flex-col gap-1"
                      onClick={() => chooseRoom(room)}
                    >
                      <BedDouble className="size-4 text-muted-foreground" />
                      <span className="font-bold">{room.number}</span>
                    </Button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {step === 'service' && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <p className="text-sm text-muted-foreground text-center">اختر الخدمة المطلوبة</p>
              {loadingServices ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {services.map((service) => (
                    <button
                      key={service.id}
                      type="button"
                      disabled={submittingServiceId !== null}
                      onClick={() => requestService(service)}
                      className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-4 text-center transition-colors hover:bg-muted disabled:opacity-60"
                    >
                      {submittingServiceId === service.id ? (
                        <Loader2 className="size-7 animate-spin text-primary" />
                      ) : (
                        <span className="text-primary">{serviceIcon(service.name)}</span>
                      )}
                      <span className="text-sm font-medium">{service.name}</span>
                    </button>
                  ))}
                </div>
              )}
              <Button variant="ghost" className="w-full" onClick={() => setStep('room')}>
                تغيير الغرفة
              </Button>
            </CardContent>
          </Card>
        )}

        {step === 'success' && (
          <Card>
            <CardContent className="pt-6 flex flex-col items-center gap-3 text-center py-10">
              <CheckCircle2 className="size-12 text-primary" />
              <h2 className="font-bold">تم إرسال طلبك</h2>
              <p className="text-sm text-muted-foreground">
                {lastServiceName} — سيتم التواصل معك قريباً
              </p>
              <Button onClick={backToServices} className="mt-2">
                طلب خدمة أخرى
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
