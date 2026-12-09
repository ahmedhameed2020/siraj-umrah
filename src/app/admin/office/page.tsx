import { redirect } from 'next/navigation'

/** The signature and stamp now live in the settings centre's identity section. */
export default function OfficePage() {
  redirect('/admin/settings?s=identity')
}
