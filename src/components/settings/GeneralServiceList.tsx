import { useEffect, useState } from 'react'
import { Input, Button, Space, Typography, Switch } from 'antd'
import { PlusOutlined, DeleteOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons'
import apiClient from '@/api/axios'
import { toast } from 'sonner'

const { Text } = Typography

interface GeneralService {
  id: number
  name: string
  sort_order: number
  is_active: boolean
}

export default function GeneralServiceList() {
  const [services, setServices] = useState<GeneralService[]>([])
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    let mounted = true
    apiClient
      .get('/general-services')
      .then(({ data }) => {
        if (mounted) setServices(data)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  const handleAdd = async () => {
    if (!name.trim()) return
    try {
      setAdding(true)
      const { data } = await apiClient.post('/general-services', {
        name: name.trim(),
        sort_order: services.length + 1,
      })
      setServices((prev) => [...prev, data])
      setName('')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'فشل في إضافة الخدمة')
    } finally {
      setAdding(false)
    }
  }

  const handleRename = async (service: GeneralService, newName: string) => {
    if (!newName.trim() || newName === service.name) return
    const previous = services
    setServices((prev) => prev.map((s) => (s.id === service.id ? { ...s, name: newName } : s)))
    try {
      await apiClient.put(`/general-services/${service.id}`, { name: newName.trim() })
    } catch (err: any) {
      setServices(previous)
      toast.error(err?.response?.data?.message || 'فشل في تحديث الخدمة')
    }
  }

  const handleToggleActive = async (service: GeneralService) => {
    const previous = services
    setServices((prev) => prev.map((s) => (s.id === service.id ? { ...s, is_active: !s.is_active } : s)))
    try {
      await apiClient.put(`/general-services/${service.id}`, { is_active: !service.is_active })
    } catch (err: any) {
      setServices(previous)
      toast.error(err?.response?.data?.message || 'فشل في تحديث الخدمة')
    }
  }

  const handleDelete = async (id: number) => {
    const previous = services
    setServices((prev) => prev.filter((s) => s.id !== id))
    try {
      await apiClient.delete(`/general-services/${id}`)
    } catch (err: any) {
      setServices(previous)
      toast.error(err?.response?.data?.message || 'فشل في حذف الخدمة')
    }
  }

  const handleMove = async (service: GeneralService, direction: -1 | 1) => {
    const sorted = [...services].sort((a, b) => a.sort_order - b.sort_order)
    const index = sorted.findIndex((s) => s.id === service.id)
    const swapWith = sorted[index + direction]
    if (!swapWith) return

    const previous = services
    const nextOrder = swapWith.sort_order
    const prevOrder = service.sort_order
    setServices((prev) =>
      prev.map((s) => {
        if (s.id === service.id) return { ...s, sort_order: nextOrder }
        if (s.id === swapWith.id) return { ...s, sort_order: prevOrder }
        return s
      })
    )
    try {
      await Promise.all([
        apiClient.put(`/general-services/${service.id}`, { sort_order: nextOrder }),
        apiClient.put(`/general-services/${swapWith.id}`, { sort_order: prevOrder }),
      ])
    } catch (err: any) {
      setServices(previous)
      toast.error(err?.response?.data?.message || 'فشل في تغيير الترتيب')
    }
  }

  const sortedServices = [...services].sort((a, b) => a.sort_order - b.sort_order)

  return (
    <div>
      <Text strong style={{ display: 'block' }}>الخدمات العامة لصفحة طلبات النزلاء</Text>
      <Text type="secondary" style={{ display: 'block', fontSize: 12, marginBottom: 12 }}>
        القائمة التي يختار منها النزيل عند فتح صفحة طلب الخدمات — تُحفظ مباشرة ولا تحتاج الضغط على "حفظ الإعدادات"
      </Text>

      <Space wrap style={{ marginBottom: 12 }}>
        <Input
          placeholder="اسم الخدمة"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ width: 200 }}
        />
        <Button icon={<PlusOutlined />} loading={adding} disabled={!name.trim()} onClick={handleAdd}>
          إضافة
        </Button>
      </Space>

      {loading ? (
        <Text type="secondary" style={{ fontSize: 12 }}>جارٍ التحميل...</Text>
      ) : sortedServices.length === 0 ? (
        <Text type="secondary" style={{ fontSize: 12 }}>لا توجد خدمات مضافة</Text>
      ) : (
        <Space orientation="vertical" size={6} style={{ width: '100%' }}>
          {sortedServices.map((service, index) => (
            <Space key={service.id} wrap>
              <Button
                size="small"
                icon={<ArrowUpOutlined />}
                disabled={index === 0}
                onClick={() => handleMove(service, -1)}
              />
              <Button
                size="small"
                icon={<ArrowDownOutlined />}
                disabled={index === sortedServices.length - 1}
                onClick={() => handleMove(service, 1)}
              />
              <Input
                defaultValue={service.name}
                style={{ width: 200 }}
                onBlur={(e) => handleRename(service, e.target.value)}
              />
              <Switch
                checked={service.is_active}
                onChange={() => handleToggleActive(service)}
                checkedChildren="مفعّلة"
                unCheckedChildren="معطّلة"
              />
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={() => handleDelete(service.id)}
              />
            </Space>
          ))}
        </Space>
      )}
    </div>
  )
}
