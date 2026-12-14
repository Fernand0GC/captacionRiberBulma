import { describe, expect, it } from 'vitest'
import { mergeOptions, nextRemembered, optionToChoice, toPayload } from '@/features/capture/referrerPick'
import { FREELANCER_ERRORS } from '@/features/referrals/freelancerPeople'
import { isTransient, toAppError } from '@/lib/errors'

describe('CI en captaciones sin señal', () => {
  it('conserva el CI al volver a elegir una persona creada sin señal', () => {
    const remembered = nextRemembered([], { name: '  Dalia  Soria ', kind: 'freelance', ci: '1234567 LP', branch_id: 5 }, [])
    const option = mergeOptions([], remembered, 5)[0]!
    expect(toPayload(optionToChoice(option))).toEqual({
      referrer_new: { name: 'Dalia Soria', kind: 'freelance', ci: '1234567 LP' },
    })
  })
  it('al llegar el catálogo deja de reenviar el CI y utiliza el id', () => {
    const payload = toPayload(optionToChoice({ id: 7, name: 'Dalia Soria', kind: 'freelance', ci: '1234567' }))
    expect(payload).toEqual({ referrer_id: 7 })
  })
  it.each(['referrer_ci', 'referrer_blocked', 'referrer_inactive', 'referrer_name_taken'])(
    '%s queda bloqueado con un mensaje en español, sin reintentos automáticos', (details) => {
      const error = toAppError({ message: 'invalid_input', details })
      expect(error.message).toBe(FREELANCER_ERRORS[details])
      expect(isTransient(error)).toBe(false)
    },
  )
})
