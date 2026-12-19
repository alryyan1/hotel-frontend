import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  CloseOutlined,
  DeleteOutlined,
  DownloadOutlined,
  FilePdfOutlined,
  LoginOutlined,
  LogoutOutlined,
  MessageOutlined,
  MoreOutlined,
  PlusOutlined,
  SwapOutlined,
  KeyOutlined,
  TeamOutlined,
  UndoOutlined,
  WarningOutlined,
  WhatsAppOutlined,
} from '@ant-design/icons'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Divider,
  Flex,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Timeline,
  Tooltip,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import apiClient from '../api/axios'
import { useAuth } from '../contexts/AuthContext'
import ReservationGuestsDialog, { type ReservationGuest } from '@/components/dialogs/ReservationGuestsDialog'
import { companyGuestNames } from '@/components/CompanyGuestsField'

const { Text, Title } = Typography
const { TextArea } = Input

interface NotificationRecipientResult {
  phone: string
  label: string | null
  success: boolean
  error?: string | null
}

interface NotificationChannelResult {
  enabled: boolean
  recipients: NotificationRecipientResult[]
}

interface ConfirmNotifications {
  sms: NotificationChannelResult
  whatsapp: NotificationChannelResult
}

interface ReservationStatusLog {
  id: number
  reservation_id: number
  from_status: Reservation['status'] | null
  to_status: Reservation['status'] | null
  notes: string | null
  user: { id: number; name: string } | null
  created_at: string
}

interface Reservation {
  id: number
  customer_id: number
  check_in_date: string
  check_out_date: string
  currency: 'USD' | 'SDG'
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled'
  total_amount?: number
  paid_amount?: number
  checkout_reminder_sent_at?: string | null
  key_cards_issued?: number | null
  key_cards_returned?: number | null
  has_room_transfer?: boolean
  services_count?: number
  creation_log?: { user: { id: number; name: string } | null } | null
  created_at: string
  updated_at: string
  customer: {
    id: number
    name: string
    phone?: string
    email?: string
    type?: string
    guests?: { id: number; name: string; phone?: string | null }[]
  }
  // Company bookings: the people staying, each with their own arrival/departure
  guests?: ReservationGuest[]
  rooms: Array<{
    id: number
    number: string
    floor?: {
      number: number
    }
    price_usd: number
    price_sdg: number
    type?: {
      name: string
    }
    pivot?: {
      rate: number
      currency: string
      check_in_date?: string | null
      check_out_date?: string | null
    }
  }>
  transferred_rooms?: Array<{
    id: number
    number: string
    pivot: {
      check_in_date: string
      check_out_date: string
      transferred_to_room_id: number | null
    }
  }>
  transactions?: Array<{
    id: number
    type: string
    operation_type?: string | null
    reference?: string | null
    amount: number
    currency: string
    transaction_date: string
    notes?: string
    room_id?: number
    rate?: number
    nights?: number
    check_in_date?: string
    check_out_date?: string
  }>
}

interface Customer {
  id: number
  name: string
  phone?: string
  national_id?: string
  type?: string
}

// A reservation bills in a single fixed currency; pick the matching room price.
const roomRateFor = (room: { price_usd: number; price_sdg: number }, currency: string): number =>
  currency === 'USD' ? Number(room.price_usd ?? 0) : Number(room.price_sdg ?? 0)

// e.g. "4 نزلاء: 2 مقيم • 1 غادر"
const guestsSummary = (guests: ReservationGuest[]) => {
  const count = (status: ReservationGuest['stay_status']) => guests.filter((g) => g.stay_status === status).length
  const parts = [
    count('in_house') && `${count('in_house')} مقيم`,
    count('departed') && `${count('departed')} غادر`,
    count('not_arrived') && `${count('not_arrived')} لم يصل`,
  ].filter(Boolean)
  return `${guests.length} نزلاء: ${parts.join(' • ')}`
}

const paymentMethodLabels: Record<string, string> ={ cash: 'نقدي', bankak: 'بنكك', Ocash: 'أوكاش', fawri: 'فوري' }

// e.g. "10/11/2026 03:45 م" — 12-hour clock with an Arabic صباحاً/مساءً marker.
const formatDateTime12h = (value: string) => {
  const d = dayjs(value)
  return `${d.format('DD/MM/YYYY hh:mm')} ${d.hour() < 12 ? 'ص' : 'م'}`
}

const statusConfig: Record<Reservation['status'], { label: string; color: string; icon: any }> = {
  pending: { label: 'حجز مبدئي', color: 'gold', icon: ClockCircleOutlined },
  confirmed: { label: 'مؤكد', color: 'blue', icon: CheckCircleOutlined },
  checked_in: { label: 'تم تسجيل الوصول', color: 'green', icon: LoginOutlined },
  checked_out: { label: 'تم تسجيل المغادرة', color: 'default', icon: LogoutOutlined },
  cancelled: { label: 'ملغي', color: 'red', icon: CloseCircleOutlined },
}

const timelineColorFor = (status: Reservation['status']): string => {
  switch (status) {
    case 'pending': return 'orange'
    case 'confirmed': return 'blue'
    case 'checked_in': return 'green'
    case 'checked_out': return 'gray'
    case 'cancelled': return 'red'
    default: return 'gray'
  }
}

export default function ReservationsList() {
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [loading, setLoading] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)
  // Day the daily report (التقرير اليومي) is for — today unless changed
  const [reportDate, setReportDate] = useState(() => dayjs().format('YYYY-MM-DD'))
  const [reminderLoading, setReminderLoading] = useState(false)
  const [arrivalsPdfLoading, setArrivalsPdfLoading] = useState(false)
  const [departuresPdfLoading, setDeparturesPdfLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState<Record<number, string>>({})
  const [notifyDialogOpen, setNotifyDialogOpen] = useState(false)
  const [notifySending, setNotifySending] = useState(false)
  const [notifyResults, setNotifyResults] = useState<ConfirmNotifications | null>(null)
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyLogs, setHistoryLogs] = useState<ReservationStatusLog[]>([])
  const [historyReservationId, setHistoryReservationId] = useState<number | null>(null)
  const [allowCheckinOtherDay, setAllowCheckinOtherDay] = useState(false)
  // Mirrors historyReservationId so handlers can check it after an await without a stale closure.
  const historyReservationIdRef = useRef<number | null>(null)
  historyReservationIdRef.current = historyDialogOpen ? historyReservationId : null
  const [statusFilter, setStatusFilter] = useState<string>('all')
  // Single date filter based on reservation creation date (created_at)
  const [createdAtFilter, setCreatedAtFilter] = useState<string>('')
  const [arrivalTodayFilter, setArrivalTodayFilter] = useState(false)
  const [departureTodayFilter, setDepartureTodayFilter] = useState(false)
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loadingCustomers, setLoadingCustomers] = useState(false)
  const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null)
  const [openConfirm, setOpenConfirm] = useState(false)
  const [actionType, setActionType] = useState<'checkin' | 'checkout' | 'cancel'>('cancel')
  const [customerBalance, setCustomerBalance] = useState<number | null>(null)
  // Key card count entered in the check-in (issued) / check-out (returned) confirm dialog
  const [keyCardsInput, setKeyCardsInput] = useState<number | null>(null)
  // Company reservation with several guests: who arrives with the reservation's check-in
  const [checkInGuestIds, setCheckInGuestIds] = useState<number[]>([])
  const [guestsReservation, setGuestsReservation] = useState<Reservation | null>(null)
  const [keyCardsReservation, setKeyCardsReservation] = useState<Reservation | null>(null)
  const [keyCardsEditValue, setKeyCardsEditValue] = useState<number | null>(null)
  const [keyCardsSaving, setKeyCardsSaving] = useState(false)
  const [occupiedRoomsError, setOccupiedRoomsError] = useState<any>(null)
  const [openOccupiedRoomsDialog, setOpenOccupiedRoomsDialog] = useState(false)
  const [openExtend, setOpenExtend] = useState(false)
  const [actionsReservation, setActionsReservation] = useState<Reservation | null>(null)
  const [newCheckOutDate, setNewCheckOutDate] = useState<string>('')
  const [extensionLoading, setExtensionLoading] = useState(false)
  const [openChangeDates, setOpenChangeDates] = useState(false)
  const [changeDatesForm, setChangeDatesForm] = useState<{ check_in_date: string; check_out_date: string }>({ check_in_date: '', check_out_date: '' })
  const [changeDatesLoading, setChangeDatesLoading] = useState(false)
  const [openService, setOpenService] = useState(false)
  const [availableServices, setAvailableServices] = useState<any[]>([])
  const [serviceForm, setServiceForm] = useState<{ room_id: string; service_id: string; quantity: number; price: number | null; price_currency: 'SDG' | 'USD'; notes: string }>({ room_id: '', service_id: '', quantity: 1, price: null, price_currency: 'SDG', notes: '' })
  const [serviceLoading, setServiceLoading] = useState(false)
  const [serviceSearch, setServiceSearch] = useState('')
  const [creatingService, setCreatingService] = useState(false)
  const [servicesListReservation, setServicesListReservation] = useState<Reservation | null>(null)
  const [reservationServices, setReservationServices] = useState<any[]>([])
  const [reservationServicesLoading, setReservationServicesLoading] = useState(false)
  const [deletingServiceId, setDeletingServiceId] = useState<number | null>(null)
  const [payingService, setPayingService] = useState<any>(null)
  const [payForm, setPayForm] = useState<{ amount: number | null; currency: 'SDG' | 'USD'; payment_method: string }>({ amount: null, currency: 'SDG', payment_method: 'cash' })
  const [payLoading, setPayLoading] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [totalPages, setTotalPages] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const [openEditReservation, setOpenEditReservation] = useState(false)
  const [availableRooms, setAvailableRooms] = useState<any[]>([])
  const [loadingAvailableRooms, setLoadingAvailableRooms] = useState(false)
  const [transferOldRoomId, setTransferOldRoomId] = useState<string>('')
  const [transferNewRoomId, setTransferNewRoomId] = useState<string>('')
  const [transferLoading, setTransferLoading] = useState(false)

  // Fetch customers and services list
  useEffect(() => {
    const fetchCustomers = async () => {
      try {
        setLoadingCustomers(true)
        const { data } = await apiClient.get('/customers', {
          params: {
            per_page: 100 // Get more customers for autocomplete
          }
        })
        const customersData = data.data || data
        setCustomers(Array.isArray(customersData) ? customersData : [])
      } catch (e) {
        console.error('Failed to fetch customers', e)
      } finally {
        setLoadingCustomers(false)
      }
    }
    const fetchServicesList = async () => {
      try {
        const { data } = await apiClient.get('/services')
        setAvailableServices(data)
      } catch (e) {
        console.error('Failed to fetch services', e)
      }
    }
    fetchCustomers()
    fetchServicesList()
    // Hotel setting: whether check-in is allowed on a day other than the arrival date
    apiClient
      .get('/settings/hotel')
      .then(({ data }) => setAllowCheckinOtherDay(!!data?.allow_checkin_outside_arrival_date))
      .catch(() => {})
  }, [])

  // Fetch immediately for status, date, customer filters, and pagination
  useEffect(() => {
    fetchReservations()
  }, [statusFilter, createdAtFilter, arrivalTodayFilter, departureTodayFilter, selectedCustomer, currentPage, perPage])

  const fetchReservations = async () => {
    try {
      setLoading(true)
      const params: any = {}

      if (statusFilter && statusFilter !== 'all') {
        params.status = statusFilter
      }

      // Filter by reservation creation date (created_at)
      if (createdAtFilter) {
        params.created_at_date = createdAtFilter
      }

      if (arrivalTodayFilter) {
        params.checkin_date = dayjs().format('YYYY-MM-DD')
      }

      if (departureTodayFilter) {
        params.checkout_date = dayjs().format('YYYY-MM-DD')
      }

      if (selectedCustomer) {
        params.customer_id = selectedCustomer.id
      }

      params.page = currentPage
      params.per_page = perPage

      const { data } = await apiClient.get('/reservations', { params })
      const reservationsData = data.data || []
      setReservations(reservationsData)
      setTotalPages(data.last_page || 1)
      setTotalItems(data.total || 0)
    } catch (e) {
      console.error('Failed to fetch reservations', e)
      toast.error('فشل في جلب الحجوزات')
    } finally {
      setLoading(false)
    }
  }

  // Check if payment is complete
  const isPaymentComplete = (reservation: Reservation): boolean => {
    if (!reservation.total_amount || reservation.total_amount === 0) {
      return true
    }
    const paid = reservation.paid_amount || 0
    return paid >= reservation.total_amount
  }

  // Get customer balance
  const getCustomerBalance = async (customerId: number): Promise<number> => {
    try {
      const { data } = await apiClient.get(`/customers/${customerId}/balance`)
      return data.balance || 0
    } catch (err) {
      console.error('Failed to fetch customer balance', err)
      return 0
    }
  }

  const handleAction = async (reservation: Reservation, action: 'checkin' | 'checkout' | 'cancel', skipDialog: boolean = false) => {
    // Show dialog for check-in, checkout and cancel actions
    if (!skipDialog) {
      setSelectedReservation(reservation)
      setActionType(action)
      if (action === 'checkin') {
        setKeyCardsInput(1)
        setCheckInGuestIds((reservation.guests ?? []).filter((g) => g.stay_status === 'not_arrived').map((g) => g.id))
      }
      if (action === 'checkout') setKeyCardsInput(reservation.key_cards_issued ?? null)
      // Fetch customer balance for checkout
      if (action === 'checkout') {
        getCustomerBalance(reservation.customer_id).then(balance => {
          setCustomerBalance(balance)
        })
      } else {
        setCustomerBalance(null)
      }
      setOpenConfirm(true)
      return
    }

    try {
      setActionLoading(prev => ({ ...prev, [reservation.id]: action }))

      let updatedReservation: Reservation | null = null

      switch (action) {
        case 'checkin':
          try {
            const checkinData = await apiClient.post(`/reservations/${reservation.id}/check-in`, {
              key_cards_issued: keyCardsInput,
              // One guest (or none) arrives with the reservation as usual
              ...(hasMultipleGuests(reservation) ? { guest_ids: checkInGuestIds } : {}),
            })
            updatedReservation = checkinData.data
            toast.success('تم تسجيل الوصول بنجاح')
          } catch (checkinErr: any) {
            // Check if error contains occupied rooms information
            if (checkinErr?.response?.data?.occupied_rooms && Array.isArray(checkinErr.response.data.occupied_rooms)) {
              setOccupiedRoomsError({
                reservationId: reservation.id,
                occupiedRooms: checkinErr.response.data.occupied_rooms,
              })
              setOpenOccupiedRoomsDialog(true)
              setOpenConfirm(false)
              // Don't throw, just return early
              setActionLoading(prev => {
                const newState = { ...prev }
                delete newState[reservation.id]
                return newState
              })
              return
            }
            // Re-throw if it's a different error
            throw checkinErr
          }
          break
        case 'checkout':
          // Show warning toast if payment is not complete for this reservation
          if (!isPaymentComplete(reservation)) {
            const totalAmount = reservation.total_amount || 0
            const paidAmount = reservation.paid_amount || 0
            const remaining = totalAmount - paidAmount
            toast.warning(
              `تم تسجيل المغادرة مع تحذير: المبلغ المتبقي ${remaining.toLocaleString()} `,
              {
                position: 'top-right',
                duration: 6000
              }
            )
          }
          const checkoutData = await apiClient.post(`/reservations/${reservation.id}/check-out`, {
            key_cards_returned: keyCardsInput,
          })
          updatedReservation = checkoutData.data
          toast.success('تم تسجيل المغادرة بنجاح')
          break
        case 'cancel':
          const cancelData = await apiClient.post(`/reservations/${reservation.id}/cancel`)
          updatedReservation = cancelData.data
          toast.success('تم إلغاء الحجز بنجاح')

          if (cancelData.data.whatsapp_result && !cancelData.data.whatsapp_result.skipped) {
            if (cancelData.data.whatsapp_result.success) {
              toast.success('تم إرسال إشعار الإلغاء عبر واتساب', {
                position: 'top-right',
                duration: 4000
              })
            } else {
              toast.error(`فشل إرسال إشعار الإلغاء عبر واتساب: ${cancelData.data.whatsapp_result.error || 'خطأ غير معروف'}`, {
                position: 'top-right',
                duration: 5000
              })
            }
          }
          break
      }

      // Update reservation in list
      if (updatedReservation) {
        setReservations(prev => prev.map(r => {
          if (r.id === reservation.id) {
            return {
              ...r,
              ...updatedReservation,
              rooms: updatedReservation.rooms || r.rooms || []
            }
          }
          return r
        }))
      }
      refreshHistory(reservation.id)

      setOpenConfirm(false)
      setSelectedReservation(null)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في تنفيذ العملية')
    } finally {
      setActionLoading(prev => {
        const newState = { ...prev }
        delete newState[reservation.id]
        return newState
      })
    }
  }

  const hasMultipleGuests = (reservation: Reservation) => (reservation.guests?.length ?? 0) > 1

  const handleGuestsUpdated = (updated: Reservation) => {
    setReservations(prev => prev.map(r => (r.id === updated.id ? { ...r, ...updated, rooms: updated.rooms || r.rooms } : r)))
    setGuestsReservation(prev => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev))
    refreshHistory(updated.id)
  }

  const handleDialogAction = async () => {
    if (!selectedReservation) return
    await handleAction(selectedReservation, actionType, true)
  }

  const handleSaveKeyCards = async () => {
    if (!keyCardsReservation || keyCardsEditValue == null) return
    try {
      setKeyCardsSaving(true)
      const { data } = await apiClient.patch(`/reservations/${keyCardsReservation.id}/key-cards`, {
        key_cards_issued: keyCardsEditValue,
      })
      setReservations(prev => prev.map(r => (r.id === keyCardsReservation.id ? { ...r, key_cards_issued: data.key_cards_issued } : r)))
      refreshHistory(keyCardsReservation.id)
      toast.success('تم تحديث عدد كروت الأبواب')
      setKeyCardsReservation(null)
    } catch {
      // apiClient already shows the error toast
    } finally {
      setKeyCardsSaving(false)
    }
  }

  const handleConfirmReservation = async (reservation: Reservation) => {
    setNotifyDialogOpen(true)
    setNotifySending(true)
    setNotifyResults(null)

    // Show the new status right away; the request also sends notifications, which can be slow.
    setReservations(prev => prev.map(r => (
      r.id === reservation.id ? { ...r, status: 'confirmed' } : r
    )))

    try {
      setActionLoading(prev => ({ ...prev, [reservation.id]: 'confirm' }))
      const { data } = await apiClient.post(`/reservations/${reservation.id}/confirm`)

      setReservations(prev => prev.map(r => (
        r.id === reservation.id ? { ...r, ...data, rooms: data.rooms || r.rooms } : r
      )))
      setNotifyResults(data.notifications ?? null)
      refreshHistory(reservation.id)
      toast.success('تم تأكيد الحجز بنجاح')
    } catch {
      // apiClient's interceptor already toasts the error
      setReservations(prev => prev.map(r => (
        r.id === reservation.id ? { ...r, status: reservation.status } : r
      )))
      setNotifyDialogOpen(false)
    } finally {
      setNotifySending(false)
      setActionLoading(prev => {
        const newState = { ...prev }
        delete newState[reservation.id]
        return newState
      })
    }
  }

  const handleShowHistory = async (reservation: Reservation) => {
    setHistoryReservationId(reservation.id)
    setHistoryDialogOpen(true)
    setHistoryLoading(true)
    setHistoryLogs([])
    try {
      const { data } = await apiClient.get(`/reservations/${reservation.id}/status-logs`)
      setHistoryLogs(data)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في جلب سجل الحالات')
    } finally {
      setHistoryLoading(false)
    }
  }

  // Re-fetches the status log in place after an action, if it's open for that reservation.
  const refreshHistory = async (reservationId: number) => {
    if (historyReservationIdRef.current !== reservationId) return
    try {
      const { data } = await apiClient.get(`/reservations/${reservationId}/status-logs`)
      if (historyReservationIdRef.current === reservationId) setHistoryLogs(data)
    } catch {
      // apiClient's interceptor already toasts the error
    }
  }

  // Filtering is now done on the backend, so we just use the reservations directly
  const filteredReservations = reservations

  const clearDateFilter = () => {
    setCreatedAtFilter('')
  }

  const clearArrivalTodayFilter = () => {
    setArrivalTodayFilter(false)
  }

  const clearDepartureTodayFilter = () => {
    setDepartureTodayFilter(false)
  }

  const clearCustomerFilter = () => {
    setSelectedCustomer(null)
  }

  const handleExportExcel = async () => {
    try {
      setExportLoading(true)

      // Daily report: every room's status on the chosen day
      const reportDay = reportDate
      const params = { date: reportDay }

      // Use axios to get the file with proper authentication
      const response = await apiClient.get('/reservations/export/excel', {
        // _t: a fresh URL each time, so no cached copy is ever reused
        params: { ...params, _t: Date.now() },
        responseType: 'blob',
      })

      // Check if response is actually an error (blob might contain error JSON)
      if (response.data instanceof Blob) {
        // Check content type from response headers
        const contentType = response.headers['content-type'] || ''

        if (contentType.includes('application/json') || response.data.type === 'application/json') {
          // Response is an error, read it as text
          const errorText = await response.data.text()
          try {
            const errorData = JSON.parse(errorText)
            toast.error(errorData?.message || 'فشل في تصدير الملف')
            return
          } catch {
            toast.error('فشل في تصدير الملف')
            return
          }
        }
      }

      // Create blob and download
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      })

      if (blob.size === 0) {
        toast.error('الملف فارغ')
        return
      }

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const filename = `daily_report_${reportDay}.xlsx`
      link.setAttribute('download', filename)
      link.style.display = 'none'
      document.body.appendChild(link)

      // Trigger download
      try {
        link.click()
        // Clean up after a short delay
        setTimeout(() => {
          document.body.removeChild(link)
          window.URL.revokeObjectURL(url)
        }, 100)
      } catch (downloadError) {
        console.error('Download error:', downloadError)
        // Fallback: open in new window
        window.open(url, '_blank')
        document.body.removeChild(link)
        window.URL.revokeObjectURL(url)
      }

      toast.success('تم تصدير الملف بنجاح')
    } catch (err: any) {
      console.error('Failed to export Excel', err)

      // If error response is a blob, try to parse it
      if (err?.response?.data instanceof Blob) {
        try {
          const errorText = await err.response.data.text()
          const errorData = JSON.parse(errorText)
          toast.error(errorData?.message || 'فشل في تصدير الملف')
        } catch {
          toast.error(err?.response?.data?.message || err?.message || 'فشل في تصدير الملف')
        }
      } else {
        toast.error(err?.response?.data?.message || err?.message || 'فشل في تصدير الملف')
      }
    } finally {
      setExportLoading(false)
    }
  }

  const handleSendCheckoutReminders = async () => {
    try {
      setReminderLoading(true)
      const { data } = await apiClient.post('/reservations/send-checkout-reminders')

      if (data.notified?.length) {
        const sentAtById = new Map<number, string>(
          data.notified.map((n: { reservation_id: number; checkout_reminder_sent_at: string }) => [n.reservation_id, n.checkout_reminder_sent_at])
        )
        setReservations(prev => prev.map(r => (
          sentAtById.has(r.id) ? { ...r, checkout_reminder_sent_at: sentAtById.get(r.id) } : r
        )))
      }

      if (data.total === 0) {
        toast.info('لا توجد حجوزات تغادر اليوم بحاجة لتذكير')
      } else {
        toast.success(`تم إرسال ${data.sent} من ${data.total} تذكير مغادرة عبر واتساب`)
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في إرسال تذكيرات المغادرة')
    } finally {
      setReminderLoading(false)
    }
  }

  const handleSendSingleCheckoutReminder = async (reservation: Reservation) => {
    try {
      setActionLoading(prev => ({ ...prev, [reservation.id]: 'reminder' }))
      const { data } = await apiClient.post(`/reservations/${reservation.id}/send-checkout-reminder`)
      setReservations(prev => prev.map(r => (
        r.id === reservation.id ? { ...r, checkout_reminder_sent_at: data.checkout_reminder_sent_at } : r
      )))
      toast.success('تم إرسال تذكير المغادرة بنجاح')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في إرسال تذكير المغادرة')
    } finally {
      setActionLoading(prev => {
        const next = { ...prev }
        delete next[reservation.id]
        return next
      })
    }
  }

  const handleOpenTodayPdf = async (type: 'arrivals' | 'departures') => {
    const setPdfLoading = type === 'arrivals' ? setArrivalsPdfLoading : setDeparturesPdfLoading
    try {
      setPdfLoading(true)
      const response = await apiClient.get(`/reservations/today/${type}/pdf`, { responseType: 'blob' })
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }))
      const newWindow = window.open(url, '_blank')
      if (!newWindow) {
        toast.error('يرجى السماح بالنوافذ المنبثقة لعرض PDF')
        window.URL.revokeObjectURL(url)
        return
      }
      newWindow.addEventListener('load', () => setTimeout(() => window.URL.revokeObjectURL(url), 1000))
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في إنشاء ملف PDF')
    } finally {
      setPdfLoading(false)
    }
  }

  const renderNotificationChannelStatus = (
    label: string,
    icon: React.ReactNode,
    channel: NotificationChannelResult | undefined | null,
    sending: boolean
  ) => {
    if (sending) {
      return (
        <div>
          <Space align="center">
            {icon}
            <Text strong>{label}</Text>
            <Spin size="small" />
          </Space>
          <Text type="secondary" style={{ display: 'block', fontSize: 12, marginTop: 4 }}>
            جارٍ الإرسال...
          </Text>
        </div>
      )
    }

    if (!channel || !channel.enabled) {
      return (
        <div>
          <Space align="center">
            {icon}
            <Text strong>{label}</Text>
            <Tag>معطّل</Tag>
          </Space>
        </div>
      )
    }

    if (channel.recipients.length === 0) {
      return (
        <div>
          <Space align="center">
            {icon}
            <Text strong>{label}</Text>
            <Tag color="orange">لا يوجد رقم هاتف</Tag>
          </Space>
        </div>
      )
    }

    return (
      <div>
        <Space align="center" style={{ marginBottom: 8 }}>
          {icon}
          <Text strong>{label}</Text>
        </Space>
        <Space orientation="vertical" size={6} style={{ width: '100%' }}>
          {channel.recipients.map((r, i) => (
            <div
              key={i}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}
            >
              <span>
                <span dir="ltr">{r.phone}</span>
                {r.label && <Text type="secondary"> ({r.label})</Text>}
              </span>
              {r.success ? (
                <Tag color="green" icon={<CheckCircleOutlined />} style={{ margin: 0 }}>
                  تم الإرسال
                </Tag>
              ) : (
                <Tooltip title={r.error || 'فشل غير معروف'}>
                  <Tag color="red" icon={<CloseCircleOutlined />} style={{ margin: 0 }}>
                    فشل
                  </Tag>
                </Tooltip>
              )}
            </div>
          ))}
        </Space>
      </div>
    )
  }

  const getStatusTag = (status: Reservation['status']) => {
    const config = statusConfig[status]
    const Icon = config.icon
    return (
      <Tag color={config.color} variant="solid" icon={<Icon />}>
        {config.label}
      </Tag>
    )
  }

  const formatDate = (dateString: string) => {
    return dayjs(dateString).format('DD/MM/YYYY')
  }

  const getRelativeDate = (dateString: string) => {
    const date = dayjs(dateString)
    const now = dayjs()

    if (date.isSame(now, 'day')) {
      return 'اليوم'
    } else if (date.isSame(now.add(1, 'day'), 'day')) {
      return 'غداً'
    } else if (date.isSame(now.subtract(1, 'day'), 'day')) {
      return 'أمس'
    } else if (date.isAfter(now)) {
      return `خلال ${date.diff(now, 'day')} أيام`
    } else {
      return `منذ ${now.diff(date, 'day')} أيام`
    }
  }

  const getActionButtons = (reservation: Reservation) => {
    const buttons = []
    const isLoading = actionLoading[reservation.id] !== undefined
    const currentAction = actionLoading[reservation.id]
    // The actions dialog stays open behind whatever the action opens.
    const run = (fn: () => void) => () => fn()

    if (reservation.status === 'pending') {
      buttons.push(
        <Button
          key="confirm"
          block
          color="blue"
          variant="outlined"
          icon={<CheckCircleOutlined />}
          onClick={run(() => handleConfirmReservation(reservation))}
          disabled={isLoading}
          loading={isLoading && currentAction === 'confirm'}
        >
          تأكيد
        </Button>,
      )
    }
    if (!['checked_in', 'checked_out', 'cancelled'].includes(reservation.status)) {
      buttons.push(
        <Button
          key="cancel"
          block
          danger
          variant="outlined"
          icon={<CloseCircleOutlined />}
          onClick={run(() => handleAction(reservation, 'cancel', false))}
          disabled={isLoading}
          loading={isLoading && currentAction === 'cancel'}
        >
          إلغاء
        </Button>,
      )
    }


    if (reservation.customer?.type === 'company' && reservation.status !== 'cancelled') {
      const guestCount = reservation.guests?.length ?? 0
      buttons.push(
        <Button
          key="guests"
          block
          color="cyan"
          variant="outlined"
          icon={<TeamOutlined />}
          onClick={run(() => {
            setActionsReservation(null)
            setGuestsReservation(reservation)
          })}
          disabled={isLoading}
        >
          النزلاء{guestCount > 0 ? ` (${guestCount})` : ''}
        </Button>,
      )
    }

    // Dates can only be changed before check-in.
    if (['pending', 'confirmed'].includes(reservation.status) && hasPermission('/reservations-list/edit-dates')) {
      buttons.push(
        <Button
          key="changedates"
          block
          color="orange"
          variant="outlined"
          icon={<CalendarOutlined />}
          onClick={run(() => {
            setSelectedReservation(reservation)
            setChangeDatesForm({
              check_in_date: dayjs(reservation.check_in_date).format('YYYY-MM-DD'),
              check_out_date: dayjs(reservation.check_out_date).format('YYYY-MM-DD'),
            })
            setOpenChangeDates(true)
          })}
          disabled={isLoading}
        >
          تعديل التواريخ
        </Button>,
      )
    }

    if (reservation.status === 'confirmed') {
      const canCheckIn = allowCheckinOtherDay || dayjs().isSame(dayjs(reservation.check_in_date), 'day')
      buttons.push(
        <Tooltip key="checkin" title={canCheckIn ? '' : 'تسجيل الوصول متاح فقط في تاريخ الوصول'}>
          <Button
            block
            color="green"
            variant="outlined"
            icon={<LoginOutlined />}
            onClick={run(() => handleAction(reservation, 'checkin', false))}
            disabled={isLoading || !canCheckIn}
            loading={isLoading && currentAction === 'checkin'}
          >
            تسجيل الوصول
          </Button>
        </Tooltip>,
      )
    }

    if (reservation.status === 'checked_in') {
      buttons.push(
        <Button
          key="checkout"
          block
          variant="outlined"
          icon={<LogoutOutlined />}
          onClick={run(() => handleAction(reservation, 'checkout', false))}
          disabled={isLoading}
          loading={isLoading && currentAction === 'checkout'}
        >
          تسجيل المغادرة
        </Button>,
      )
    }

    if (reservation.status === 'checked_in' && dayjs().isSame(dayjs(reservation.check_out_date), 'day')) {
      buttons.push(
        <Button
          key="reminder"
          block
          color="green"
          variant="outlined"
          icon={<WhatsAppOutlined />}
          onClick={run(() => handleSendSingleCheckoutReminder(reservation))}
          disabled={isLoading}
          loading={isLoading && currentAction === 'reminder'}
        >
          {reservation.checkout_reminder_sent_at ? 'إعادة إرسال تذكير المغادرة' : 'إرسال تذكير مغادرة'}
        </Button>,
      )
    }

    if (reservation.status === 'checked_in') {
      buttons.push(
        <Button
          key="extend"
          block
          color="purple"
          variant="outlined"
          icon={<CalendarOutlined />}
          onClick={run(() => {
            setSelectedReservation(reservation)
            setNewCheckOutDate(
              dayjs(reservation.check_out_date).add(1, 'day').format('YYYY-MM-DD'),
            )
            setOpenExtend(true)
          })}
          disabled={isLoading}
        >
          تمديد
        </Button>,
      )
      if (hasExtension(reservation)) {
        buttons.push(
          <Popconfirm
            key="cancelextension"
            title="إلغاء التمديد"
            description="سيتم حذف قيد آخر تمديد من كشف الحساب وإرجاع تاريخ المغادرة كما كان قبل التمديد."
            okText="إلغاء التمديد"
            cancelText="تراجع"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleCancelExtension(reservation)}
          >
            <Button
              block
              danger
              variant="outlined"
              icon={<UndoOutlined />}
              disabled={isLoading}
              loading={isLoading && currentAction === 'cancelextension'}
            >
              إلغاء التمديد
            </Button>
          </Popconfirm>,
        )
      }
      buttons.push(
        <Button
          key="keycards"
          block
          variant="outlined"
          icon={<KeyOutlined />}
          onClick={run(() => {
            setKeyCardsReservation(reservation)
            setKeyCardsEditValue(reservation.key_cards_issued ?? 1)
          })}
          disabled={isLoading}
        >
          كروت الأبواب
        </Button>,
      )
    }

    if (reservation.status === 'checked_in' && hasPermission('/reservations-list/edit-dates')) {
      buttons.push(
        <Button
          key="editreservation"
          block
          color="orange"
          variant="outlined"
          icon={<SwapOutlined />}
          onClick={run(() => {
            setSelectedReservation(reservation)
            const firstRoomId = reservation.rooms?.[0]?.id?.toString() || ''
            setTransferOldRoomId(firstRoomId)
            setTransferNewRoomId('')
            setAvailableRooms([])
            setOpenEditReservation(true)
            fetchAvailableRoomsForTransfer(reservation, firstRoomId)
          })}
          disabled={isLoading}
        >
          تحويل
        </Button>,
      )
    }

    if (reservation.status !== 'checked_in' && hasPermission('/reservations-list/delete')) {
      buttons.push(
        <Popconfirm
          key="delete"
          title="حذف الحجز"
          description="سيتم حذف الحجز وجميع قيوده من كشف حساب العميل. لا يمكن التراجع."
          okText="حذف"
          cancelText="تراجع"
          okButtonProps={{ danger: true }}
          onConfirm={() => handleDeleteReservation(reservation)}
        >
          <Button
            block
            danger
            type="primary"
            icon={<DeleteOutlined />}
            disabled={isLoading}
            loading={isLoading && currentAction === 'delete'}
          >
            حذف الحجز
          </Button>
        </Popconfirm>,
      )
    }

    return buttons
  }

  const handleDeleteReservation = async (reservation: Reservation) => {
    setActionLoading(prev => ({ ...prev, [reservation.id]: 'delete' }))
    try {
      await apiClient.delete(`/reservations/${reservation.id}`)
      setReservations(prev => prev.filter(r => r.id !== reservation.id))
      setTotalItems(prev => Math.max(0, prev - 1))
      setActionsReservation(null)
      setHistoryDialogOpen(false)
      setHistoryReservationId(null)
      setHistoryLogs([])
      toast.success('تم حذف الحجز وقيوده من كشف الحساب')
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setActionLoading(prev => {
        const next = { ...prev }
        delete next[reservation.id]
        return next
      })
    }
  }

  const hasExtension = (reservation: Reservation) =>
    !!reservation.transactions?.some(
      (t) => t.type === 'debit' && (t.operation_type === 'extension' || t.reference?.startsWith('EXT-')),
    )

  const handleCancelExtension = async (reservation: Reservation) => {
    setActionLoading(prev => ({ ...prev, [reservation.id]: 'cancelextension' }))
    try {
      const { data } = await apiClient.post(`/reservations/${reservation.id}/cancel-extension`)
      setReservations(prev => prev.map(r => (r.id === data.id ? { ...r, ...data } : r)))
      setActionsReservation(null)
      refreshHistory(data.id)
      toast.success('تم إلغاء التمديد وحذف قيده من كشف الحساب')
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setActionLoading(prev => {
        const next = { ...prev }
        delete next[reservation.id]
        return next
      })
    }
  }

  const handleExtend = async () => {
    if (!selectedReservation || !newCheckOutDate) return

    try {
      setExtensionLoading(true)
      const { data } = await apiClient.post(`/reservations/${selectedReservation.id}/extend`, {
        check_out_date: newCheckOutDate
      })

      setReservations(prev => prev.map(r => r.id === data.id ? data : r))
      refreshHistory(data.id)
      setOpenExtend(false)
      setSelectedReservation(null)
      toast.success('تم تمديد الحجز بنجاح')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في تمديد الحجز')
    } finally {
      setExtensionLoading(false)
    }
  }

  const changeDatesNights = changeDatesForm.check_in_date && changeDatesForm.check_out_date
    ? dayjs(changeDatesForm.check_out_date).diff(dayjs(changeDatesForm.check_in_date), 'day')
    : 0

  // Mirrors backend changeDates(): nights × each room's frozen booking rate.
  const calculateChangeDatesTotal = () => {
    if (!selectedReservation || changeDatesNights <= 0) return 0
    return selectedReservation.rooms.reduce((sum, room) => {
      const pivotRate = room.pivot?.rate !== undefined && room.pivot?.rate !== null ? Number(room.pivot.rate) : null
      const rate = pivotRate ?? roomRateFor(room, selectedReservation.currency)
      return sum + changeDatesNights * rate
    }, 0)
  }

  const handleChangeDates = async () => {
    if (!selectedReservation || changeDatesNights <= 0) return
    try {
      setChangeDatesLoading(true)
      const { data } = await apiClient.post(`/reservations/${selectedReservation.id}/change-dates`, changeDatesForm)
      setReservations(prev => prev.map(r => r.id === data.id ? { ...r, ...data } : r))
      refreshHistory(data.id)
      setOpenChangeDates(false)
      setSelectedReservation(null)
      toast.success('تم تعديل تواريخ الحجز وإعادة حساب المبلغ')
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setChangeDatesLoading(false)
    }
  }

  const calculateExtensionPrice = () => {
    if (!selectedReservation || !newCheckOutDate) return 0

    const oldOut = dayjs(selectedReservation.check_out_date)
    const newOut = dayjs(newCheckOutDate)
    const days = newOut.diff(oldOut, 'day')

    if (days <= 0) return 0

    let total = 0
    selectedReservation.rooms.forEach((room: any) => {
      const pivotRate = room.pivot?.rate !== undefined && room.pivot?.rate !== null ? Number(room.pivot.rate) : 0
      const roomRate = roomRateFor(room, selectedReservation.currency)

      // Extension nights are always priced at the room's current live rate
      // (matches backend extend()), not the frozen rate stored at booking time.
      const rate = roomRate || pivotRate || 0
      total += days * rate
    })

    return total
  }

  const openAddService = (reservation: Reservation) => {
    setSelectedReservation(reservation)
    setServiceForm({
      room_id: reservation.rooms?.[0]?.id?.toString() || '',
      service_id: '',
      quantity: 1,
      price: null,
      price_currency: reservation.currency === 'USD' ? 'USD' : 'SDG',
      notes: '',
    })
    setServiceSearch('')
    setOpenService(true)
  }

  const setServicesCount = (reservationId: number, delta: number) => {
    setReservations((prev) => prev.map((r) =>
      r.id === reservationId ? { ...r, services_count: Math.max(0, (r.services_count ?? 0) + delta) } : r
    ))
  }

  const fetchReservationServices = async (reservationId: number) => {
    setReservationServicesLoading(true)
    try {
      const { data } = await apiClient.get('/reservation-services', { params: { reservation_id: reservationId } })
      setReservationServices(data)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setReservationServicesLoading(false)
    }
  }

  const openServicesList = (reservation: Reservation) => {
    setServicesListReservation(reservation)
    setReservationServices([])
    fetchReservationServices(reservation.id)
  }

  const handleDeleteReservationService = async (id: number) => {
    if (!servicesListReservation) return
    try {
      setDeletingServiceId(id)
      await apiClient.delete(`/reservation-services/${id}`)
      setReservationServices((prev) => prev.filter((s) => s.id !== id))
      setServicesCount(servicesListReservation.id, -1)
      toast.success('تم حذف طلب الخدمة')
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setDeletingServiceId(null)
    }
  }

  const openPayService = (service: any) => {
    setPayingService(service)
    // Prefill from the price quoted when the request was entered (unit price × quantity).
    const quoted = service.price != null ? Number(service.price) * (service.quantity ?? 1) : null
    setPayForm({
      amount: quoted,
      currency: service.price_currency ?? servicesListReservation?.currency ?? 'SDG',
      payment_method: 'cash',
    })
  }

  const handlePayService = async () => {
    if (!payingService || !payForm.amount) return
    try {
      setPayLoading(true)
      const { data } = await apiClient.post(`/reservation-services/${payingService.id}/pay`, payForm)
      setReservationServices((prev) => prev.map((s) => (s.id === data.id ? data : s)))
      setPayingService(null)
      toast.success('تم سداد الخدمة')
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setPayLoading(false)
    }
  }

  const NEW_SERVICE_VALUE = '__new__'
  const serviceQuery = serviceSearch.trim()
  const serviceOptions = [
    ...availableServices
      .filter((svc) => svc.name.toLowerCase().includes(serviceQuery.toLowerCase()))
      .map((svc) => ({ value: svc.id.toString(), label: svc.name })),
    ...(serviceQuery && !availableServices.some((svc) => svc.name.trim() === serviceQuery)
      ? [{ value: NEW_SERVICE_VALUE, label: <span><PlusOutlined /> إضافة «{serviceQuery}»</span> }]
      : []),
  ]

  const handleServiceSelect = async (value: string) => {
    if (value !== NEW_SERVICE_VALUE) {
      setServiceForm({ ...serviceForm, service_id: value })
      setServiceSearch('')
      return
    }

    try {
      setCreatingService(true)
      const { data } = await apiClient.post('/services', { name: serviceQuery })
      setAvailableServices((prev) => [...prev, data])
      setServiceForm({ ...serviceForm, service_id: data.id.toString() })
      setServiceSearch('')
      toast.success(`تمت إضافة نوع الخدمة «${data.name}»`)
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setCreatingService(false)
    }
  }

  const handleServiceSubmit = async () => {
    if (!selectedReservation || !serviceForm.room_id || !serviceForm.service_id) {
      toast.error('يرجى اختيار نوع الخدمة')
      return
    }

    try {
      setServiceLoading(true)
      // Room defaults to the reservation's first room; the paid amount is entered when the request is settled.
      await apiClient.post('/reservation-services', {
        reservation_id: selectedReservation.id,
        room_id: serviceForm.room_id,
        service_id: serviceForm.service_id,
        quantity: serviceForm.quantity,
        price: serviceForm.price,
        price_currency: serviceForm.price != null ? serviceForm.price_currency : null,
        notes: serviceForm.notes
      })

      toast.success('تمت إضافة الخدمة بنجاح')
      setOpenService(false)
      setServicesCount(selectedReservation.id, 1)
      if (servicesListReservation?.id === selectedReservation.id) {
        fetchReservationServices(selectedReservation.id)
      }
    } catch {
      // apiClient's interceptor already toasts the error
    } finally {
      setServiceLoading(false)
    }
  }

  // Mirrors backend transferRoom(): an in-house guest moves from today on,
  // otherwise the new room takes the whole stay.
  const getTransferPeriod = (reservation: Reservation, roomId: string) => {
    const room = reservation.rooms.find(r => r.id.toString() === roomId)
    const checkIn = (room?.pivot?.check_in_date ?? reservation.check_in_date).slice(0, 10)
    const checkOut = (room?.pivot?.check_out_date ?? reservation.check_out_date).slice(0, 10)
    const today = dayjs().format('YYYY-MM-DD')
    const from = reservation.status === 'checked_in' && today > checkIn ? today : checkIn
    return { checkIn, checkOut, from, nights: Math.max(0, dayjs(checkOut).diff(dayjs(from), 'day')) }
  }

  const fetchAvailableRoomsForTransfer = async (reservation: Reservation, roomId: string) => {
    const { from, checkOut, nights } = getTransferPeriod(reservation, roomId)
    if (nights === 0) {
      setAvailableRooms([])
      return
    }
    try {
      setLoadingAvailableRooms(true)
      const { data } = await apiClient.get('/rooms/all', {
        params: {
          check_in_date: from,
          check_out_date: checkOut,
          exclude_reservation_id: reservation.id,
        },
      })
      const currentRoomIds = [...reservation.rooms, ...(reservation.transferred_rooms ?? [])].map(r => r.id)
      const rooms: any[] = Array.isArray(data) ? data : []
      setAvailableRooms(rooms.filter(r => !currentRoomIds.includes(r.id)))
    } catch {
      // apiClient's interceptor already showed the error
    } finally {
      setLoadingAvailableRooms(false)
    }
  }

  const handleTransferRoom = async () => {
    if (!selectedReservation || !transferOldRoomId || !transferNewRoomId) return
    try {
      setTransferLoading(true)
      const { data } = await apiClient.post(`/reservations/${selectedReservation.id}/transfer-room`, {
        old_room_id: parseInt(transferOldRoomId),
        new_room_id: parseInt(transferNewRoomId),
      })
      setReservations(prev => prev.map(r => r.id === data.id ? data : r))
      refreshHistory(data.id)
      setOpenEditReservation(false)
      setSelectedReservation(null)
      toast.success('تم تحويل الغرفة بنجاح')
    } catch {
      // apiClient's interceptor already showed the error
    } finally {
      setTransferLoading(false)
    }
  }

  const getTransferPriceDiff = () => {
    if (!selectedReservation || !transferOldRoomId || !transferNewRoomId) return null
    const oldRoom = selectedReservation.rooms.find(r => r.id.toString() === transferOldRoomId)
    const newRoom = availableRooms.find(r => r.id.toString() === transferNewRoomId)
    if (!oldRoom || !newRoom) return null
    const { checkOut, from, nights } = getTransferPeriod(selectedReservation, transferOldRoomId)
    const oldRate = oldRoom.pivot?.rate !== undefined && oldRoom.pivot?.rate !== null ? Number(oldRoom.pivot.rate) : roomRateFor(oldRoom, selectedReservation.currency)
    const newRate = roomRateFor(newRoom, selectedReservation.currency)

    // What the coming nights cost now: each booking/extension segment has its own price
    const segments = (selectedReservation.transactions ?? []).filter(
      t => t.type === 'debit' && t.room_id === oldRoom.id && t.rate != null && t.check_in_date && t.check_out_date,
    )
    let coveredNights = 0
    let oldTotal = 0
    segments.forEach((t) => {
      const start = dayjs(t.check_in_date).format('YYYY-MM-DD')
      const segmentNights = Math.max(0, dayjs(t.check_out_date).startOf('day').diff(dayjs(start > from ? start : from), 'day'))
      coveredNights += segmentNights
      oldTotal += segmentNights * Number(t.rate)
    })
    oldTotal += Math.max(0, nights - coveredNights) * oldRate
    const newTotal = nights * newRate

    return { oldRate, newRate, from, checkOut, nights, oldTotal, newTotal, diff: newTotal - oldTotal }
  }

  const customerOptions = customers.map((c) => ({
    value: c.id,
    label: `${c.name}${c.phone ? ` - ${c.phone}` : ''}`,
    customer: c,
  }))

  // Re-read from the list so the open actions dialog reflects status changes made by its own buttons.
  const liveActionsReservation = actionsReservation
    ? reservations.find((r) => r.id === actionsReservation.id) ?? actionsReservation
    : null

  const columns: ColumnsType<Reservation> = [
    {
      title: 'رقم ',
      key: 'id',
      align: 'center',
      width: 70,
      render: (_, r) => <Text strong>#{r.id}</Text>,
    },
    {
      title: 'العميل',
      key: 'customer',
      align: 'center',
      render: (_, r) => (
        <div>
          <Text
            strong
            underline
            style={{ display: 'block', cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation()
              navigate(`/customers/${r.customer_id}/ledger`)
            }}
          >
            {r.customer?.name || 'غير محدد'}
          </Text>
          {r.customer?.type === 'company' && (r.guests?.length ?? 0) > 0 ? (
            <Tooltip
              title={r.guests!.map((g) => (
                <div key={g.id}>
                  {g.name} — {g.stay_status === 'in_house' ? 'مقيم' : g.stay_status === 'departed' ? 'غادر' : 'لم يصل'}
                </div>
              ))}
            >
              <Text
                type="secondary"
                style={{ fontSize: 12, display: 'block', cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation()
                  setGuestsReservation(r)
                }}
              >
                <TeamOutlined /> {r.guests!.length === 1 ? r.guests![0]?.name : guestsSummary(r.guests!)}
              </Text>
            </Tooltip>
          ) : companyGuestNames(r.customer) && (
            <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
              {companyGuestNames(r.customer)}
            </Text>
          )}
          <Text type="secondary" style={{ fontSize: 12 }}>{r.customer?.phone || '-'}</Text>
        </div>
      ),
    },
    {
      title: 'الغرف',
      key: 'rooms',
      align: 'center',
      width: 120,
      render: (_, r) => (
        <Space wrap size={4} style={{ justifyContent: 'center' }}>
          {r.rooms?.length
            ? r.rooms.map((room) => <Tag key={room.id}>غرفة {room.number}</Tag>)
            : <Text type="secondary">-</Text>}
          {r.transferred_rooms?.map((room) => (
            <Tooltip key={room.id} title={`تم التحويل منها يوم ${formatDate(room.pivot.check_out_date)}`}>
              <Tag className="line-through text-muted-foreground">غرفة {room.number}</Tag>
            </Tooltip>
          ))}
          {r.has_room_transfer && (
            <Tooltip title="تم تحويل الغرفة لهذا الحجز">
              <SwapOutlined style={{ color: '#722ed1' }} />
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: 'الخدمات',
      key: 'services',
      align: 'center',
      width: 80,
      render: (_, r) => {
        const count = r.services_count ?? 0
        return (
          <Tooltip title="عرض طلبات الخدمات">
            <Button  type="text" onClick={() => openServicesList(r)} aria-label="طلبات الخدمات">
              <Badge count={count} showZero color={count > 0 ? 'cyan' : 'var(--muted-foreground)'} />
            </Button>
          </Tooltip>
        )
      },
    },
    {
      title: 'تاريخ الوصول',
      key: 'check_in',
      align: 'center',
      width: 110,
      render: (_, r) => (
        <div>
          <Text strong style={{ display: 'block' }}>{formatDate(r.check_in_date)}</Text>
          <Text  style={{ fontSize: 12 }}>{getRelativeDate(r.check_in_date)}</Text>
        </div>
      ),
    },
    {
      title: 'تاريخ المغادرة',
      key: 'check_out',
      align: 'center',
      width: 120,
      render: (_, r) => (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <Text strong>{formatDate(r.check_out_date)}</Text>
            {r.checkout_reminder_sent_at && (
              <Tooltip title={`تم إرسال تذكير المغادرة عبر واتساب في ${dayjs(r.checkout_reminder_sent_at).format('DD/MM/YYYY HH:mm')}`}>
                <WhatsAppOutlined style={{ color: '#25D366' }} />
              </Tooltip>
            )}
          </div>
          <Text  style={{ fontSize: 12 }}>{getRelativeDate(r.check_out_date)}</Text>
        </div>
      ),
    },
    {
      title: 'الحالة',
      key: 'status',
      align: 'center',
      width: 100,
      render: (_, r) => getStatusTag(r.status),
    },
    {
      title: 'الكروت',
      key: 'key_cards',
      align: 'center',
      width: 80,
      render: (_, r) => {
        if (r.key_cards_issued == null) return <Text type="secondary">-</Text>
        if (r.key_cards_returned == null) return <Tag icon={<KeyOutlined />}>{r.key_cards_issued}</Tag>
        const missing = r.key_cards_issued - r.key_cards_returned
        return (
          <Tooltip title={missing > 0 ? `لم يُرجَع ${missing} كرت` : 'تم إرجاع جميع الكروت'}>
            <Tag color={missing > 0 ? 'red' : 'green'} icon={<KeyOutlined />}>
              {r.key_cards_returned}/{r.key_cards_issued}
            </Tag>
          </Tooltip>
        )
      },
    },
    {
      title: 'سجل بواسطه',
      key: 'created_by',
      align: 'center',
      width: 110,
      render: (_, r) => <Text type="secondary">{r.creation_log?.user?.name ?? 'النظام'}</Text>,
    },
    {
      title: 'الإجراءات',
      key: 'actions',
      align: 'center',
      width: 70,
      render: (_, r) => (
        <Button
          type="text"
          icon={<MoreOutlined style={{ fontSize: 18 }} />}
          loading={actionLoading[r.id] !== undefined}
          onClick={() => {
            setActionsReservation(r)
            handleShowHistory(r)
          }}
          aria-label="الإجراءات"
        />
      ),
    },
  ]

  const transferDiff = getTransferPriceDiff()
  const transferHasNoNights = !!selectedReservation && !!transferOldRoomId
    && getTransferPeriod(selectedReservation, transferOldRoomId).nights === 0

  return (
    <div className="flex flex-col gap-1 p-1 md:px-6">
      {/* Search and Filter Card */}
      <Card>
        <div className="flex flex-col md:flex-row gap-1 flex-wrap">
          <div className="flex-1 min-w-[260px]">
            <Text type="secondary" style={{ display: 'block', marginBottom: 4, fontSize: 12 }}>فلترة بالعميل</Text>
            <Select
              showSearch
              allowClear
              placeholder="اختر عميل..."
              style={{ width: '100%' }}
              loading={loadingCustomers}
              value={selectedCustomer?.id}
              onChange={(value) => setSelectedCustomer(value ? customers.find((c) => c.id === value) || null : null)}
              options={customerOptions}
              filterOption={(input, option) =>
                (option?.label || '').toLowerCase().includes(input.toLowerCase())
              }
            />
          </div>
          <div className="w-full md:w-[180px]">
            <Text type="secondary" style={{ display: 'block', marginBottom: 4, fontSize: 12 }}>فلترة بالحالة</Text>
            <Select
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={(value) => setStatusFilter(value)}
              options={[
                { value: 'all', label: 'جميع الحالات' },
                { value: 'pending', label: 'حجز مبدئي' },
                { value: 'confirmed', label: 'مؤكد' },
                { value: 'checked_in', label: 'تم تسجيل الوصول' },
                { value: 'checked_out', label: 'تم تسجيل المغادرة' },
                { value: 'cancelled', label: 'ملغي' },
              ]}
            />
          </div>
          <div className="w-full md:w-[220px]">
            <Text type="secondary" style={{ display: 'block', marginBottom: 4, fontSize: 12 }}>تاريخ إنشاء الحجز</Text>
            <DatePicker
              style={{ width: '100%' }}
              allowClear
              value={createdAtFilter ? dayjs(createdAtFilter) : null}
              onChange={(_, dateString) => setCreatedAtFilter((dateString as string) || '')}
            />
          </div>
        </div>

        {(createdAtFilter || arrivalTodayFilter || departureTodayFilter || selectedCustomer) && (
          <Space wrap style={{ marginTop: 16 }}>
            {createdAtFilter && (
              <Tag color="blue" closable onClose={clearDateFilter}>
                تاريخ الإنشاء: {dayjs(createdAtFilter).format('DD/MM/YYYY')}
              </Tag>
            )}
            {arrivalTodayFilter && (
              <Tag color="green" closable onClose={clearArrivalTodayFilter}>
                الوصول اليوم ({dayjs().format('DD/MM/YYYY')})
              </Tag>
            )}
            {departureTodayFilter && (
              <Tag color="orange" closable onClose={clearDepartureTodayFilter}>
                المغادرة اليوم ({dayjs().format('DD/MM/YYYY')})
              </Tag>
            )}
            {selectedCustomer && (
              <Tag color="purple" closable onClose={clearCustomerFilter}>
                العميل: {selectedCustomer.name}
              </Tag>
            )}
          </Space>
        )}
      </Card>

      {/* Reservations Table Card */}
      <Card
        title={<Title level={5} style={{ margin: 0 }}>الحجوزات ({totalItems})</Title>}
        extra={
          <Space>
            <Button
              type={arrivalTodayFilter ? 'primary' : 'default'}
              icon={<LoginOutlined />}
              onClick={() => setArrivalTodayFilter(prev => !prev)}
            >
              الواصلون اليوم
            </Button>
            <Tooltip title="طباعة قائمة الوصول اليوم PDF">
              <Button
                icon={<FilePdfOutlined />}
                loading={arrivalsPdfLoading}
                onClick={() => handleOpenTodayPdf('arrivals')}
              />
            </Tooltip>
            <Button
              type={departureTodayFilter ? 'primary' : 'default'}
              icon={<LogoutOutlined />}
              onClick={() => setDepartureTodayFilter(prev => !prev)}
            >
              المغادرون اليوم
            </Button>
            <Tooltip title="طباعة قائمة المغادرة اليوم PDF">
              <Button
                icon={<FilePdfOutlined />}
                loading={departuresPdfLoading}
                onClick={() => handleOpenTodayPdf('departures')}
              />
            </Tooltip>
            <Button
              icon={<WhatsAppOutlined />}
              loading={reminderLoading}
              onClick={handleSendCheckoutReminders}
              disabled={loading}
            >
              تذكير مغادرة اليوم
            </Button>
            <Space.Compact>
              <Tooltip title="تاريخ التقرير اليومي">
                <DatePicker
                  allowClear={false}
                  format="DD/MM/YYYY"
                  value={dayjs(reportDate)}
                  onChange={(date) => date && setReportDate(date.format('YYYY-MM-DD'))}
                  style={{ width: 130 }}
                  aria-label="تاريخ التقرير اليومي"
                />
              </Tooltip>
              <Button
                icon={<DownloadOutlined />}
                loading={exportLoading}
                onClick={handleExportExcel}
                disabled={loading}
              >
                التقرير اليومي
              </Button>
            </Space.Compact>
          </Space>
        }
      >
        <Table
          rowKey="id"
          columns={columns}
          dataSource={filteredReservations}
          loading={loading}
          rowClassName={(record) => record.status === 'cancelled' ? 'reservation-row-cancelled' : ''}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: currentPage,
            pageSize: perPage,
            total: totalItems,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (total) => `من ${total} حجز`,
            onChange: (page, pageSize) => {
              if (pageSize !== perPage) {
                setPerPage(pageSize)
                setCurrentPage(1)
              } else {
                setCurrentPage(page)
              }
            },
          }}
        />
      </Card>

      {/* Row Actions Dialog */}
      <Modal
        open={!!actionsReservation}
        onCancel={() => {
          setActionsReservation(null)
          setHistoryDialogOpen(false)
          setHistoryReservationId(null)
          setHistoryLogs([])
        }}
        title={actionsReservation ? `إجراءات الحجز #${actionsReservation.id}` : ''}
        width={historyDialogOpen ? 720 : 360}
        footer={null}
      >
        {liveActionsReservation && (
          // Phones: actions stacked above the history log instead of side by side
          <Flex gap={20} align="flex-start" className="max-md:flex-col! max-md:items-stretch!" style={{ marginTop: 8 }}>
            <Space
              orientation="vertical"
              size={8}
              className={historyDialogOpen ? 'w-full md:w-[220px]' : 'w-full'}
              style={{ flexShrink: 0 }}
            >
              <Text type="secondary" style={{ fontSize: 12 }}>
                {liveActionsReservation.customer?.name} — {getStatusTag(liveActionsReservation.status)}
              </Text>
              {getActionButtons(liveActionsReservation)}
            </Space>

            {historyDialogOpen && historyReservationId === liveActionsReservation.id && (
              <>
                <Divider type="vertical" className="max-md:hidden!" style={{ height: 'auto', alignSelf: 'stretch' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
                    <Text strong style={{ fontSize: 13 }}>سجل تغييرات الحالة</Text>
                    <Button
                      type="text"
                      size="small"
                      icon={<CloseOutlined />}
                      onClick={() => setHistoryDialogOpen(false)}
                      aria-label="إغلاق السجل"
                    />
                  </Flex>
                  {historyLoading ? (
                    <div style={{ textAlign: 'center', padding: '24px 0' }}>
                      <Spin />
                    </div>
                  ) : historyLogs.length === 0 ? (
                    <Text type="secondary">لا يوجد سجل لهذا الحجز</Text>
                  ) : (
                    <Timeline
                      items={historyLogs.map((log) => ({
                        color: log.notes ? 'purple' : timelineColorFor(log.to_status as Reservation['status']),
                        dot: log.notes ? <SwapOutlined style={{ fontSize: 16 }} /> : undefined,
                        children: (
                          <div>
                            <Text strong>
                              {log.notes
                                ? log.notes
                                : log.from_status
                                ? `تغيير الحالة: من ${statusConfig[log.from_status]?.label ?? log.from_status} إلى ${statusConfig[log.to_status!]?.label ?? log.to_status}`
                                : `تم إنشاء الحجز بالحالة: ${statusConfig[log.to_status!]?.label ?? log.to_status}`}
                            </Text>
                            <div>
                              <Text style={{ fontSize: 12 }}>
                                {log.user?.name ?? 'النظام'} — {dayjs(log.created_at).format('DD/MM/YYYY HH:mm')}
                              </Text>
                            </div>
                          </div>
                        ),
                      }))}
                    />
                  )}
                </div>
              </>
            )}
          </Flex>
        )}
      </Modal>

      <ReservationGuestsDialog
        reservation={guestsReservation}
        onOpenChange={(open) => !open && setGuestsReservation(null)}
        onUpdated={handleGuestsUpdated}
        onRequestReservationCheckout={(r) => {
          setGuestsReservation(null)
          handleAction(r, 'checkout', false)
        }}
      />

      {/* Confirmation Dialog */}
      <Modal
        open={openConfirm}
        onCancel={() => setOpenConfirm(false)}
        title="تأكيد العملية"
        footer={[
          <Button key="cancel" onClick={() => setOpenConfirm(false)}>إلغاء</Button>,
          <Button
            key="submit"
            type="primary"
            danger={actionType === 'cancel'}
            loading={!!(selectedReservation && actionLoading[selectedReservation.id])}
            disabled={
              (actionType !== 'cancel' && keyCardsInput == null) ||
              (actionType === 'checkin' && !!selectedReservation && hasMultipleGuests(selectedReservation) && checkInGuestIds.length === 0)
            }
            onClick={handleDialogAction}
          >
            تأكيد
          </Button>,
        ]}
      >
        {actionType === 'checkin' && selectedReservation ? (
          <Space orientation="vertical" size={8} style={{ width: '100%', marginTop: 8 }}>
            <Text>تسجيل وصول الحجز رقم <strong>{selectedReservation.id}</strong> — {selectedReservation.customer?.name}</Text>
            <Text strong>عدد كروت الأبواب المسلّمة</Text>
            <InputNumber
              min={1}
              max={20}
              value={keyCardsInput}
              onChange={v => setKeyCardsInput(v)}
              style={{ width: '100%' }}
              autoFocus
            />
            {keyCardsInput == null && <Text type="danger" style={{ fontSize: 12 }}>يرجى إدخال عدد الكروت</Text>}
            {hasMultipleGuests(selectedReservation) && (
              <div style={{ marginTop: 8 }}>
                <Text strong style={{ display: 'block', marginBottom: 4 }}>النزلاء الواصلون الآن</Text>
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
                  من لم يصل بعد يسجّل وصوله لاحقاً من "النزلاء"
                </Text>
                <Checkbox.Group
                  value={checkInGuestIds}
                  onChange={(ids) => setCheckInGuestIds(ids as number[])}
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                  options={(selectedReservation.guests ?? [])
                    .filter((g) => g.stay_status === 'not_arrived')
                    .map((g) => ({ label: g.name, value: g.id }))}
                />
                {checkInGuestIds.length === 0 && (
                  <Text type="danger" style={{ fontSize: 12 }}>يرجى اختيار نزيل واحد على الأقل</Text>
                )}
              </div>
            )}
          </Space>
        ) : actionType === 'checkout' && selectedReservation ? (
          <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
            <div>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>
                عدد كروت الأبواب المُرجعة
                {selectedReservation.key_cards_issued != null && (
                  <Text type="secondary"> (المسلّمة: {selectedReservation.key_cards_issued})</Text>
                )}
              </Text>
              <InputNumber
                min={0}
                max={selectedReservation.key_cards_issued ?? 20}
                value={keyCardsInput}
                onChange={v => setKeyCardsInput(v)}
                style={{ width: '100%' }}
              />
              {keyCardsInput == null && <Text type="danger" style={{ fontSize: 12 }}>يرجى إدخال عدد الكروت</Text>}
              {keyCardsInput != null && selectedReservation.key_cards_issued != null
                && keyCardsInput < selectedReservation.key_cards_issued && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginTop: 8 }}
                  message={`لم يُرجَع ${selectedReservation.key_cards_issued - keyCardsInput} كرت`}
                />
              )}
            </div>
            {hasMultipleGuests(selectedReservation) && (
              <Alert
                type="info"
                showIcon
                message="سيتم تسجيل مغادرة النزلاء المقيمين"
                description={
                  (selectedReservation.guests ?? []).filter((g) => g.stay_status === 'in_house').map((g) => g.name).join('، ') || '-'
                }
              />
            )}
            {customerBalance !== null && customerBalance !== 0 && (
              <Alert
                type="error"
                showIcon
                message="تسجيل المغادرة!"
                description={
                  <div>
                    <Text style={{ fontSize: 13 }}>
                      تحذير تسويه يرجي الحساب اولا <strong>{customerBalance.toLocaleString()}</strong>
                    </Text>
                    <Text style={{ fontSize: 13, display: 'block', marginTop: 4 }}>
                      يرجى تسوية رصيد العميل أولاً قبل تسجيل المغادرة.
                    </Text>
                    <Button
                      type="primary"
                      size="small"
                      style={{ marginTop: 8 }}
                      onClick={() => {
                        setOpenConfirm(false)
                        navigate(`/customers/${selectedReservation.customer_id}/ledger`)
                      }}
                    >
                      الانتقال إلى دفتر الحسابات
                    </Button>
                  </div>
                }
              />
            )}
            {customerBalance === 0 && !isPaymentComplete(selectedReservation) && (
              <Alert
                type="warning"
                showIcon
                message="تحذير: الحساب غير مدفوع بالكامل!"
                description={
                  <div>
                    <Text style={{ fontSize: 13, display: 'block' }}>
                      المبلغ الإجمالي: <strong>{selectedReservation.total_amount?.toLocaleString() || 0}</strong>
                    </Text>
                    <Text style={{ fontSize: 13, display: 'block' }}>
                      المبلغ المدفوع: <strong>{selectedReservation.paid_amount?.toLocaleString() || 0}</strong>
                    </Text>
                    <Text type="danger" style={{ fontSize: 13, display: 'block' }}>
                      المبلغ المتبقي: <strong>{(selectedReservation.total_amount || 0) - (selectedReservation.paid_amount || 0)}</strong>
                    </Text>
                  </div>
                }
              />
            )}
            {(() => {
              const today = dayjs().startOf('day')
              const scheduledOut = dayjs(selectedReservation.check_out_date).startOf('day')
              const remainingDays = scheduledOut.diff(today, 'day')

              if (remainingDays > 0) {
                const debitTransactions = selectedReservation.transactions?.filter((t: any) => t.type === 'debit') || []
                const totalCharged = debitTransactions.reduce((sum: number, t: any) => sum + Number(t.amount), 0)

                const checkIn = dayjs(selectedReservation.check_in_date).startOf('day')
                const originalCheckOut = dayjs(selectedReservation.check_out_date).startOf('day')
                const totalDays = originalCheckOut.diff(checkIn, 'day') || 1

                const dailyRate = totalCharged / totalDays
                const refundTotal = Math.round(dailyRate * remainingDays)

                return (
                  <Alert
                    type="warning"
                    showIcon
                    icon={<WarningOutlined />}
                    message={`مغادرة مبكرة (متبقي ${remainingDays} يوم)`}
                    description={
                      <div>
                        <Text style={{ fontSize: 13, display: 'block' }}>
                          تاريخ المغادرة المجدولة: <strong>{formatDate(selectedReservation.check_out_date)}</strong>
                        </Text>
                        <Text strong style={{ fontSize: 13, display: 'block', marginTop: 4 }}>
                          قيمة الليالي غير المستخدمة (تقريبية): <Text type="danger" strong>{refundTotal.toLocaleString()} {selectedReservation.currency}</Text>
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
                          (تم الحساب بناءً على إجمالي قيمة الحجز: {totalCharged.toLocaleString()} {selectedReservation.currency} لـ {totalDays} يوم)
                        </Text>
                        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>
                          لن يُسجَّل أي استرجاع — سيظهر تنبيه بالمبلغ تحت إجمالي كشف حساب العميل فقط.
                        </Text>
                        <Text style={{ fontSize: 13, display: 'block', marginTop: 8 }}>
                          هل أنت متأكد من تسجيل المغادرة؟
                        </Text>
                      </div>
                    }
                  />
                )
              } else if (customerBalance === 0 && isPaymentComplete(selectedReservation)) {
                return <Text>هل أنت متأكد من تسجيل المغادرة؟</Text>
              }
              return null
            })()}
          </Space>
        ) : (
          <Text>هل أنت متأكد من تنفيذ هذا الإجراء؟ لا يمكن التراجع عن بعض العمليات.</Text>
        )}
      </Modal>

      {/* Key Cards Edit Dialog */}
      <Modal
        open={!!keyCardsReservation}
        onCancel={() => setKeyCardsReservation(null)}
        title="كروت الأبواب"
        footer={[
          <Button key="cancel" onClick={() => setKeyCardsReservation(null)}>إلغاء</Button>,
          <Button
            key="submit"
            type="primary"
            loading={keyCardsSaving}
            disabled={keyCardsEditValue == null}
            onClick={handleSaveKeyCards}
          >
            حفظ
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={8} style={{ width: '100%', marginTop: 8 }}>
          <Text strong>عدد كروت الأبواب المسلّمة</Text>
          <InputNumber
            min={1}
            max={20}
            value={keyCardsEditValue}
            onChange={v => setKeyCardsEditValue(v)}
            style={{ width: '100%' }}
          />
          <Text type="secondary" style={{ fontSize: 12 }}>
            استخدم هذا عند تسليم كرت إضافي للنزيل أثناء الإقامة.
          </Text>
        </Space>
      </Modal>

      {/* Confirm Reservation — Notification Send Status Dialog */}
      <Modal
        open={notifyDialogOpen}
        onCancel={() => setNotifyDialogOpen(false)}
        title="تأكيد الحجز وإرسال الإشعارات"
        footer={[
          <Button key="close" onClick={() => setNotifyDialogOpen(false)}>
            إغلاق
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={20} style={{ width: '100%', marginTop: 8 }}>
          {renderNotificationChannelStatus('رسائل SMS', <MessageOutlined />, notifyResults?.sms, notifySending)}
          {renderNotificationChannelStatus('رسائل واتساب', <WhatsAppOutlined />, notifyResults?.whatsapp, notifySending)}
        </Space>
      </Modal>

      {/* Occupied Rooms Error Dialog */}
      <Modal
        open={openOccupiedRoomsDialog}
        onCancel={() => {
          setOpenOccupiedRoomsDialog(false)
          setOccupiedRoomsError(null)
        }}
        title={<Text type="danger" strong>لا يمكن تسجيل الوصول</Text>}
        width={640}
        footer={[
          <Button
            key="close"
            type="primary"
            danger
            onClick={() => {
              setOpenOccupiedRoomsDialog(false)
              setOccupiedRoomsError(null)
            }}
          >
            إغلاق
          </Button>,
        ]}
      >
        {occupiedRoomsError && (
          <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
            <Alert
              type="error"
              showIcon
              message="بعض الغرف محجوزة حالياً من قبل حجوزات أخرى"
              description={`لا يمكن تسجيل الوصول للحجز #${occupiedRoomsError.reservationId} لأن بعض الغرف المخصصة له محجوزة من قبل حجوزات أخرى.`}
            />

            <Text strong>الغرف المحجوزة:</Text>

            <Space orientation="vertical" size={12} style={{ width: '100%' }}>
              {occupiedRoomsError.occupiedRooms.map((item: any, index: number) => (
                <div key={index} className="rounded-md border border-destructive/40 bg-card p-3">
                  <Text strong type="danger" style={{ display: 'block', marginBottom: 6 }}>
                    غرفة {item.room_number}
                  </Text>
                  <Text style={{ fontSize: 13, display: 'block' }}>
                    <strong>رقم الحجز:</strong> #{item.conflicting_reservation.id}
                  </Text>
                  <Text style={{ fontSize: 13, display: 'block' }}>
                    <strong>العميل:</strong> {item.conflicting_reservation.customer_name}
                  </Text>
                  <Text style={{ fontSize: 13, display: 'block' }}>
                    <strong>تاريخ الوصول:</strong> {dayjs(item.conflicting_reservation.check_in_date).format('DD/MM/YYYY')}
                  </Text>
                  <Text style={{ fontSize: 13, display: 'block' }}>
                    <strong>تاريخ المغادرة:</strong> {dayjs(item.conflicting_reservation.check_out_date).format('DD/MM/YYYY')}
                  </Text>
                  <div style={{ marginTop: 6 }}>
                    {getStatusTag(item.conflicting_reservation.status)}
                  </div>
                </div>
              ))}
            </Space>

            <Alert type="info" showIcon message="يرجى الانتظار حتى يتم تسجيل مغادرة الحجوزات السابقة أو اختيار غرف أخرى." />
          </Space>
        )}
      </Modal>

      {/* Extend Dialog */}
      <Modal
        open={openExtend}
        onCancel={() => !extensionLoading && setOpenExtend(false)}
        title={`تمديد الحجز #${selectedReservation?.id}`}
        width={420}
        footer={[
          <Button key="cancel" onClick={() => setOpenExtend(false)} disabled={extensionLoading}>إلغاء</Button>,
          <Button
            key="submit"
            type="primary"
            loading={extensionLoading}
            disabled={!newCheckOutDate || dayjs(newCheckOutDate).isBefore(dayjs(selectedReservation?.check_out_date).add(1, 'day'))}
            onClick={handleExtend}
          >
            تأكيد التمديد
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
          <Text type="secondary">
            تاريخ المغادرة الحالي: <strong>{selectedReservation && formatDate(selectedReservation.check_out_date)}</strong>
          </Text>

          <DatePicker
            style={{ width: '100%' }}
            placeholder="تاريخ المغادرة الجديد"
            value={newCheckOutDate ? dayjs(newCheckOutDate) : null}
            onChange={(_, dateString) => setNewCheckOutDate((dateString as string) || '')}
            disabledDate={(current) => !!selectedReservation && current && !current.isAfter(dayjs(selectedReservation.check_out_date), 'day')}
          />

          {selectedReservation && newCheckOutDate && (
            <div className="rounded-md border border-border bg-muted p-3">
              <div className="flex justify-between">
                <Text style={{ fontSize: 13 }}>عدد الأيام الإضافية:</Text>
                <Text strong style={{ fontSize: 13 }}>
                  {dayjs(newCheckOutDate).diff(dayjs(selectedReservation.check_out_date), 'day')} يوم
                </Text>
              </div>
              <div className="flex justify-between" style={{ marginTop: 4 }}>
                <Text style={{ fontSize: 13 }}>التكلفة الإضافية:</Text>
                <Text strong style={{ fontSize: 13, color: '#1677ff' }}>
                  {calculateExtensionPrice().toLocaleString()} SDG
                </Text>
              </div>
            </div>
          )}
        </Space>
      </Modal>

      {/* Change Dates Dialog (before check-in only) */}
      <Modal
        open={openChangeDates}
        onCancel={() => !changeDatesLoading && setOpenChangeDates(false)}
        title={`تعديل تواريخ الحجز #${selectedReservation?.id}`}
        width={460}
        footer={[
          <Button key="cancel" onClick={() => setOpenChangeDates(false)} disabled={changeDatesLoading}>إلغاء</Button>,
          <Button
            key="submit"
            type="primary"
            loading={changeDatesLoading}
            disabled={changeDatesNights <= 0}
            onClick={handleChangeDates}
          >
            حفظ التعديل
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
          <Text type="secondary">
            التواريخ الحالية: <strong>{selectedReservation && `${formatDate(selectedReservation.check_in_date)} - ${formatDate(selectedReservation.check_out_date)}`}</strong>
          </Text>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Text style={{ fontSize: 13, display: 'block', marginBottom: 4 }}>تاريخ الوصول</Text>
              <DatePicker
                style={{ width: '100%' }}
                allowClear={false}
                value={changeDatesForm.check_in_date ? dayjs(changeDatesForm.check_in_date) : null}
                onChange={(d) => {
                  if (!d) return
                  const checkIn = d.format('YYYY-MM-DD')
                  setChangeDatesForm(prev => ({
                    check_in_date: checkIn,
                    // Keep departure after arrival.
                    check_out_date: prev.check_out_date && dayjs(prev.check_out_date).isAfter(d, 'day')
                      ? prev.check_out_date
                      : d.add(1, 'day').format('YYYY-MM-DD'),
                  }))
                }}
              />
            </div>
            <div>
              <Text style={{ fontSize: 13, display: 'block', marginBottom: 4 }}>تاريخ المغادرة</Text>
              <DatePicker
                style={{ width: '100%' }}
                allowClear={false}
                value={changeDatesForm.check_out_date ? dayjs(changeDatesForm.check_out_date) : null}
                onChange={(d) => d && setChangeDatesForm(prev => ({ ...prev, check_out_date: d.format('YYYY-MM-DD') }))}
                disabledDate={(current) => !!changeDatesForm.check_in_date && current && !current.isAfter(dayjs(changeDatesForm.check_in_date), 'day')}
              />
            </div>
          </div>

          {selectedReservation && changeDatesNights > 0 && (
            <div className="rounded-md border border-border bg-muted p-3">
              <div className="flex justify-between">
                <Text style={{ fontSize: 13 }}>عدد الليالي:</Text>
                <Text strong style={{ fontSize: 13 }}>{changeDatesNights} ليلة</Text>
              </div>
              <div className="flex justify-between" style={{ marginTop: 4 }}>
                <Text style={{ fontSize: 13 }}>المبلغ الحالي:</Text>
                <Text style={{ fontSize: 13 }}>
                  {Number(selectedReservation.total_amount ?? 0).toLocaleString()} {selectedReservation.currency}
                </Text>
              </div>
              <div className="flex justify-between" style={{ marginTop: 4 }}>
                <Text style={{ fontSize: 13 }}>المبلغ الجديد:</Text>
                <Text strong className="text-primary" style={{ fontSize: 13 }}>
                  {calculateChangeDatesTotal().toLocaleString()} {selectedReservation.currency}
                </Text>
              </div>
            </div>
          )}
        </Space>
      </Modal>

      {/* Transfer Room Dialog */}
      <Modal
        open={openEditReservation}
        onCancel={() => !transferLoading && setOpenEditReservation(false)}
        title={`تحويل غرفة الحجز #${selectedReservation?.id}`}
        width={520}
        footer={[
          <Button key="cancel" onClick={() => setOpenEditReservation(false)} disabled={transferLoading}>إلغاء</Button>,
          <Button
            key="transfer"
            type="primary"
            loading={transferLoading}
            disabled={!transferOldRoomId || !transferNewRoomId || transferHasNoNights}
            icon={<SwapOutlined />}
            onClick={handleTransferRoom}
          >
            تأكيد التحويل
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
          <div className="rounded-md border border-border bg-muted p-3">
            <Text type="secondary" style={{ fontSize: 13, display: 'block' }}>
              الغرف الحالية: <strong>{selectedReservation?.rooms.map((r) => `غرفة ${r.number}`).join('، ')}</strong>
            </Text>
            {!!selectedReservation?.transferred_rooms?.length && (
              <Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: 4 }}>
                غرف سابقة: <strong>{selectedReservation.transferred_rooms.map((r) => `غرفة ${r.number}`).join('، ')}</strong>
              </Text>
            )}
            <Text type="secondary" style={{ fontSize: 13, display: 'block', marginTop: 4 }}>
              الفترة: <strong>{selectedReservation && formatDate(selectedReservation.check_in_date)}</strong> → <strong>{selectedReservation && formatDate(selectedReservation.check_out_date)}</strong>
            </Text>
          </div>

          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>الغرفة المراد التحويل منها</Text>
            <Select
              style={{ width: '100%' }}
              value={transferOldRoomId || undefined}
              onChange={(value) => {
                setTransferOldRoomId(value)
                setTransferNewRoomId('')
                setAvailableRooms([])
                if (selectedReservation) fetchAvailableRoomsForTransfer(selectedReservation, value)
              }}
              options={selectedReservation?.rooms.map((room) => {
                const rate = room.pivot?.rate || (selectedReservation ? roomRateFor(room, selectedReservation.currency) : 0)
                return {
                  value: room.id.toString(),
                  label: `غرفة ${room.number}${room.type?.name ? ` — ${room.type.name}` : ''}${rate ? ` (${rate.toLocaleString()} ${selectedReservation?.currency}/ليلة)` : ''}`,
                }
              })}
            />
          </div>

          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>الغرفة الجديدة</Text>
            <Select
              style={{ width: '100%' }}
              loading={loadingAvailableRooms}
              disabled={transferHasNoNights}
              value={transferNewRoomId || undefined}
              onChange={(value) => setTransferNewRoomId(value)}
              notFoundContent="لا توجد غرف أخرى"
              options={availableRooms.map((room: any) => {
                const rate = selectedReservation ? roomRateFor(room, selectedReservation.currency) : 0
                return {
                  value: room.id.toString(),
                  label: `غرفة ${room.number}${room.type?.name ? ` — ${room.type.name}` : ''}${rate ? ` (${rate.toLocaleString()} ${selectedReservation?.currency}/ليلة)` : ''}`,
                }
              })}
            />
          </div>

          {transferHasNoNights && (
            <Alert type="warning" showIcon message="لا توجد ليالٍ متبقية في هذه الغرفة لتحويلها. يمكنك تمديد الحجز أولاً." />
          )}

          {transferDiff && (
            <Alert
              type={transferDiff.diff === 0 ? 'success' : transferDiff.diff > 0 ? 'warning' : 'info'}
              showIcon
              message={
                <div>
                  <div className="flex justify-between">
                    <Text style={{ fontSize: 13 }}>يبدأ التحويل من:</Text>
                    <Text strong style={{ fontSize: 13 }}>{formatDate(transferDiff.from)} ({transferDiff.nights} ليلة متبقية)</Text>
                  </div>
                  <div className="flex justify-between" style={{ marginTop: 4 }}>
                    <Text style={{ fontSize: 13 }}>سعر الغرفة القديمة:</Text>
                    <Text style={{ fontSize: 13 }}>{transferDiff.oldRate.toLocaleString()} {selectedReservation?.currency}/ليلة</Text>
                  </div>
                  <div className="flex justify-between">
                    <Text style={{ fontSize: 13 }}>سعر الغرفة الجديدة:</Text>
                    <Text strong style={{ fontSize: 13 }}>{transferDiff.newRate.toLocaleString()} {selectedReservation?.currency}/ليلة</Text>
                  </div>
                  <div className="flex justify-between" style={{ marginTop: 4 }}>
                    <Text style={{ fontSize: 13 }}>الليالي المتبقية حالياً:</Text>
                    <Text style={{ fontSize: 13 }}>{transferDiff.oldTotal.toLocaleString()} {selectedReservation?.currency}</Text>
                  </div>
                  <div className="flex justify-between">
                    <Text strong style={{ fontSize: 13 }}>الليالي المتبقية بعد التحويل:</Text>
                    <Text strong style={{ fontSize: 13 }}>{transferDiff.newTotal.toLocaleString()} {selectedReservation?.currency}</Text>
                  </div>
                  {transferDiff.diff !== 0 && (
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                      {transferDiff.diff > 0 ? `فرق إضافي: +${transferDiff.diff.toLocaleString()} ${selectedReservation?.currency}` : `خصم: ${transferDiff.diff.toLocaleString()} ${selectedReservation?.currency}`} — سيتم تعديل كشف الحساب تلقائياً.
                    </Text>
                  )}
                  <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                    تبقى الغرفة القديمة وقيدها الأصلي في الحجز، ويظهر التحويل في كشف الحساب كقيد جديد بالفرق.
                  </Text>
                </div>
              }
            />
          )}
        </Space>
      </Modal>

      {/* Reservation Services List Dialog */}
      <Modal
        open={!!servicesListReservation}
        onCancel={() => setServicesListReservation(null)}
        title={`طلبات خدمات الحجز #${servicesListReservation?.id ?? ''}`}
        width="95vw"
        style={{ maxWidth: 1400, top: 200 }}
        footer={[
          servicesListReservation?.status === 'checked_in' && (
            <Button key="add" icon={<PlusOutlined />} onClick={() => openAddService(servicesListReservation)}>
              إضافة خدمة
            </Button>
          ),
          <Button key="close" onClick={() => setServicesListReservation(null)}>إغلاق</Button>,
        ]}
      >
        <Table
          rowKey="id"
          size="small"
          loading={reservationServicesLoading}
          dataSource={reservationServices}
          pagination={false}
          locale={{ emptyText: 'لا توجد طلبات خدمات لهذا الحجز' }}
          columns={[
            {
              title: 'التاريخ',
              key: 'date',
              align: 'center',
              render: (_, s) => <span className="whitespace-nowrap">{formatDateTime12h(s.created_at)}</span>,
            },
            {
              title: 'الخدمة',
              key: 'service',
              align: 'center',
              render: (_, s) => <Text strong>{s.service?.name ?? '-'}</Text>,
            },
            {
              title: 'العدد',
              key: 'quantity',
              align: 'center',
              render: (_, s) => s.quantity ?? 1,
            },
            {
              title: 'السعر',
              key: 'price',
              align: 'center',
              render: (_, s) => s.price != null
                ? <span dir="ltr" className="whitespace-nowrap">{Number(s.price).toLocaleString()} {s.price_currency}</span>
                : <Text type="secondary">-</Text>,
            },
            {
              title: 'المبلغ المدفوع',
              key: 'amount',
              align: 'center',
              render: (_, s) => s.paid_at
                ? <span dir="ltr" className="whitespace-nowrap">{Number(s.billed_amount ?? 0).toLocaleString()} {s.currency}</span>
                : <Text type="secondary">-</Text>,
            },
            {
              title: 'طريقة الدفع',
              key: 'payment_method',
              align: 'center',
              render: (_, s) => s.paid_at
                ? paymentMethodLabels[s.payment_method] ?? s.payment_method ?? '-'
                : <Text type="secondary">-</Text>,
            },
            {
              title: 'الحالة',
              key: 'paid',
              align: 'center',
              render: (_, s) => s.paid_at
                ? <Tag color="green">مسددة</Tag>
                : <Tag color="orange">غير مسددة</Tag>,
            },
            {
              title: 'أضافها',
              key: 'creator',
              align: 'center',
              render: (_, s) => s.creator?.name ?? <Text type="secondary">-</Text>,
            },
            {
              title: 'سددها',
              key: 'payer',
              align: 'center',
              render: (_, s) => (s.paid_at && s.user?.name) ? s.user.name : <Text type="secondary">-</Text>,
            },
            {
              title: 'ملاحظات',
              key: 'notes',
              align: 'center',
              render: (_, s) => <Text type="secondary">{s.notes || '-'}</Text>,
            },
            {
              title: '',
              key: 'actions',
              align: 'center',
              render: (_, s) => (
                <Space size={4}>
                {!s.paid_at && (
                  <Button size="small" type="primary" onClick={() => openPayService(s)}>
                    سداد
                  </Button>
                )}
                <Popconfirm
                  title="حذف طلب الخدمة؟"
                  okText="حذف"
                  cancelText="إلغاء"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => handleDeleteReservationService(s.id)}
                >
                  <Button type="text" danger icon={<DeleteOutlined />} loading={deletingServiceId === s.id} aria-label="حذف" />
                </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
      </Modal>

      {/* Pay Service Dialog */}
      <Modal
        open={!!payingService}
        onCancel={() => !payLoading && setPayingService(null)}
        title={`سداد خدمة ${payingService?.service?.name ?? ''}`}
        width={400}
        footer={[
          <Button key="cancel" onClick={() => setPayingService(null)} disabled={payLoading}>إلغاء</Button>,
          <Button key="submit" type="primary" loading={payLoading} disabled={!payForm.amount} onClick={handlePayService}>
            تأكيد السداد
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>المبلغ *</Text>
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              step={payForm.currency === 'USD' ? 0.01 : 1}
              value={payForm.amount}
              onChange={(value) => setPayForm({ ...payForm, amount: value })}
              autoFocus
            />
          </div>
          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>العملة</Text>
            <Select
              style={{ width: '100%' }}
              value={payForm.currency}
              onChange={(value) => setPayForm({ ...payForm, currency: value, payment_method: 'cash' })}
              options={[
                { value: 'SDG', label: 'جنيه سوداني (SDG)' },
                { value: 'USD', label: 'دولار (USD)' },
              ]}
            />
          </div>
          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>طريقة الدفع</Text>
            {payForm.currency === 'SDG' ? (
              <Select
                style={{ width: '100%' }}
                value={payForm.payment_method}
                onChange={(value) => setPayForm({ ...payForm, payment_method: value })}
                options={[
                  { value: 'cash', label: 'نقدي' },
                  { value: 'bankak', label: 'بنكك' },
                  { value: 'Ocash', label: 'أوكاش' },
                  { value: 'fawri', label: 'فوري' },
                ]}
              />
            ) : (
              <Tag>نقدي فقط</Tag>
            )}
          </div>
        </Space>
      </Modal>

      {/* Add Service Dialog */}
      <Modal
        open={openService}
        onCancel={() => !serviceLoading && setOpenService(false)}
        title={`إضافة خدمة للحجز #${selectedReservation?.id}`}
        width={480}
        footer={[
          <Button key="cancel" onClick={() => setOpenService(false)} disabled={serviceLoading}>إلغاء</Button>,
          <Button
            key="submit"
            type="primary"
            loading={serviceLoading}
            disabled={!serviceForm.service_id}
            onClick={handleServiceSubmit}
          >
            إضافة الخدمة
          </Button>,
        ]}
      >
        <Space orientation="vertical" size={16} style={{ width: '100%', marginTop: 8 }}>
          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>نوع الخدمة</Text>
            <Select
              style={{ width: '100%' }}
              placeholder="اكتب أو اختر خدمة"
              showSearch={{ filterOption: false, searchValue: serviceSearch, onSearch: setServiceSearch }}
              value={serviceForm.service_id || undefined}
              onChange={handleServiceSelect}
              options={serviceOptions}
              loading={creatingService}
              disabled={creatingService}
              notFoundContent="اكتب اسم الخدمة"
            />
          </div>

          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>العدد</Text>
            <InputNumber
              style={{ width: '100%' }}
              min={1}
              precision={0}
              value={serviceForm.quantity}
              onChange={(value) => setServiceForm({ ...serviceForm, quantity: value ?? 1 })}
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <Text style={{ display: 'block', marginBottom: 6 }}>السعر (للوحدة)</Text>
              <InputNumber
                style={{ width: '100%' }}
                min={0}
                step={serviceForm.price_currency === 'USD' ? 0.01 : 1}
                value={serviceForm.price}
                onChange={(value) => setServiceForm({ ...serviceForm, price: value })}
                placeholder="اختياري"
              />
            </div>
            <div className="w-40">
              <Text style={{ display: 'block', marginBottom: 6 }}>العملة</Text>
              <Select
                style={{ width: '100%' }}
                value={serviceForm.price_currency}
                onChange={(value) => setServiceForm({ ...serviceForm, price_currency: value })}
                options={[
                  { value: 'SDG', label: 'جنيه (SDG)' },
                  { value: 'USD', label: 'دولار (USD)' },
                ]}
              />
            </div>
          </div>

          <div>
            <Text style={{ display: 'block', marginBottom: 6 }}>ملاحظات</Text>
            <TextArea
              rows={3}
              value={serviceForm.notes}
              onChange={(e) => setServiceForm({ ...serviceForm, notes: e.target.value })}
            />
          </div>
        </Space>
      </Modal>
    </div>
  )
}
