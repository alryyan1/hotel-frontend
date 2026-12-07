import { Button, Flex, Input, Typography } from 'antd'
import { DeleteOutlined, PhoneOutlined, PlusOutlined, UserOutlined } from '@ant-design/icons'

const { Text } = Typography

/** One person on a company's guest list (id is set for rows already saved) */
export interface CompanyGuestDraft {
  id?: number
  name: string
  phone?: string | null
}

/** Names of a company's guests for one-line display, e.g. "أحمد • سارة" */
export const companyGuestNames = (customer?: { type?: string | null; guests?: { name: string }[] } | null) =>
  customer?.type === 'company' ? (customer.guests ?? []).map((g) => g.name).join(' • ') : ''

interface CompanyGuestsFieldProps {
  value: CompanyGuestDraft[]
  onChange: (guests: CompanyGuestDraft[]) => void
}

/**
 * The company's guest list in the customer form — these are the names offered as
 * guests when booking for the company.
 */
export default function CompanyGuestsField({ value, onChange }: CompanyGuestsFieldProps) {
  const rows = value.length ? value : [{ name: '', phone: '' }]
  const update = (index: number, patch: Partial<CompanyGuestDraft>) =>
    onChange(rows.map((g, i) => (i === index ? { ...g, ...patch } : g)))

  return (
    <div>
      <Text strong style={{ display: 'block', marginBottom: 4 }}>نزلاء الشركة</Text>
      <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
        يتم اختيار النزلاء من هذه القائمة عند حجز غرف للشركة
      </Text>
      <Flex vertical gap={8}>
        {rows.map((guest, index) => (
          <Flex key={guest.id ?? `new-${index}`} gap={8} align="center">
            <Input
              style={{ flex: 2 }}
              placeholder={`اسم النزيل ${index + 1}`}
              prefix={<UserOutlined />}
              value={guest.name}
              onChange={(e) => update(index, { name: e.target.value })}
            />
            <Input
              style={{ flex: 1 }}
              dir="ltr"
              placeholder="الهاتف"
              prefix={<PhoneOutlined />}
              value={guest.phone ?? ''}
              onChange={(e) => update(index, { phone: e.target.value })}
            />
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              aria-label="حذف النزيل"
              disabled={rows.length <= 1 && !guest.name}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            />
          </Flex>
        ))}
        <Button type="dashed" icon={<PlusOutlined />} onClick={() => onChange([...rows, { name: '', phone: '' }])}>
          إضافة نزيل
        </Button>
      </Flex>
    </div>
  )
}
