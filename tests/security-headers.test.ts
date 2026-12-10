import { describe, expect, test } from 'vitest'
import { SECURITY_HEADERS } from '../next.config'

describe('permissions policy', () => {
  const policy = SECURITY_HEADERS.find((h) => h.key === 'Permissions-Policy')!.value
  test('the site itself may use location (lost-pilgrim report) and the camera (boarding scanner), nothing else may', () => {
    expect(policy).toContain('geolocation=(self)')
    expect(policy).toContain('camera=(self)')
    expect(policy).toContain('microphone=()')
  })
})
