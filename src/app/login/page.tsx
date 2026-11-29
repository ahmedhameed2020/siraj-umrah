import { ComingSoon } from '@/components/ComingSoon'

export const metadata = { title: 'متابعة حجزي' }
export const dynamic = 'force-dynamic'

export default function LoginPage() {
  return <ComingSoon title="متابعة الحجز تفتح قريبًا" text="للاستفسار عن حجزك الآن، اتصل بنا أو راسلنا على واتساب." />
}
