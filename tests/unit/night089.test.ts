import { describe, expect, it } from 'vitest'
import { cutoverNotice } from '@/features/night/logic'

describe('089 · último día del sistema actual', () => {
  it('el día del corte todavía no avisa', () => {
    expect(cutoverNotice('2027-01-09', '2027-01-09')).toBeNull()
  })
  it('desde el día siguiente avisa y dice hasta cuándo hay datos', () => {
    expect(cutoverNotice('2027-01-10', '2027-01-09')).toBe('Falta conectar el sistema nuevo. Los datos llegan hasta el 09/01/2027.')
  })
})
