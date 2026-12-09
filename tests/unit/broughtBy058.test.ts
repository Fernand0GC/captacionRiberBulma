import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  broughtByList,
  isBroughtByKind,
  pushRecent,
  readRecent,
  recentOptions,
  saveRecent,
  similarPeople,
  type RecentBroughtBy,
} from '@/features/capture/broughtBy'
import { isFreelanceChannel } from '@/features/capture/freelance'
import { NEW_KIND_LABEL, type ReferrerOption } from '@/features/capture/referrerPick'
import { phoneHint } from '@/lib/phone'

// Spec 058: canal «Freelance o personal». Datos como Guayaramerín en producción (1 freelancer, personal y otros tipos).
const options: ReferrerOption[] = [
  { id: 27, name: 'DALIA NOE SORIA', kind: 'freelance' },
  { id: 40, name: 'ANA SORIA', kind: 'staff' },
  { id: 37, name: 'DON DIKY', kind: 'staff' },
  { id: 39, name: 'RENE CHAYANNA', kind: 'staff' },
  { id: 38, name: 'María Sánchez', kind: 'staff' },
  { id: 90, name: 'Cliente Fiel', kind: 'client' },
  { id: 91, name: 'Otro Soria', kind: 'other' },
  { id: null, name: 'Juan Nuevo', kind: 'freelance' },
]

describe('RF-02 / RF-03: canal y etiqueta', () => {
  it('reconoce el canal renombrado y sigue reconociendo los anteriores', () => {
    for (const name of ['Freelance o personal', 'FREELANCE O PERSONAL', '  freelance  o  personal ', 'Freelance', 'Freelancers'])
      expect(isFreelanceChannel(name)).toBe(true)
    expect(isFreelanceChannel('Freelance o cliente')).toBe(false)
  })

  it('staff se lee «Personal»', () => {
    expect(NEW_KIND_LABEL.staff).toBe('Personal')
  })

  it('solo freelance y staff son tipos de «quién trajo al cliente»', () => {
    expect(isBroughtByKind('freelance')).toBe(true)
    expect(isBroughtByKind('staff')).toBe(true)
    for (const k of ['client', 'other', 'channel', '']) expect(isBroughtByKind(k)).toBe(false)
  })
})

describe('RF-04 broughtByList (H1)', () => {
  it('H1.1: lista freelancers y personal, A–Z, sin clientes ni otros', () => {
    const v = broughtByList(options, 'all', '')
    expect(v.items.map((o) => o.name)).toEqual([
      'ANA SORIA', 'DALIA NOE SORIA', 'DON DIKY', 'Juan Nuevo', 'María Sánchez', 'RENE CHAYANNA',
    ])
    expect(v.counts).toEqual({ all: 6, freelance: 2, staff: 4 })
    expect(v.emptyText).toBeNull()
  })

  it('H1.2: el filtro por tipo no cambia los conteos', () => {
    const v = broughtByList(options, 'staff', '')
    expect(v.items.map((o) => o.name)).toEqual(['ANA SORIA', 'DON DIKY', 'María Sánchez', 'RENE CHAYANNA'])
    expect(v.counts).toEqual({ all: 6, freelance: 2, staff: 4 })
    expect(broughtByList(options, 'freelance', '').items.map((o) => o.name)).toEqual(['DALIA NOE SORIA', 'Juan Nuevo'])
  })

  it('H1.3: busca sin tildes ni mayúsculas, todas las palabras; los conteos siguen fijos', () => {
    expect(broughtByList(options, 'all', 'sori').items.map((o) => o.name)).toEqual(['ANA SORIA', 'DALIA NOE SORIA'])
    expect(broughtByList(options, 'all', 'maria sanch').items.map((o) => o.name)).toEqual(['María Sánchez'])
    expect(broughtByList(options, 'staff', 'sori').items.map((o) => o.name)).toEqual(['ANA SORIA'])
    expect(broughtByList(options, 'all', 'sori').counts).toEqual({ all: 6, freelance: 2, staff: 4 })
  })

  it('H1.3: sin resultados avisa con lo buscado', () => {
    const v = broughtByList(options, 'all', '  zzz ')
    expect(v.items).toEqual([])
    expect(v.emptyText).toBe('Nadie coincide con «zzz».')
  })
})

describe('RF-04 atajos (H2)', () => {
  const r = (name: string, kind: 'freelance' | 'staff', branch_id = 4): RecentBroughtBy => ({ name, kind, branch_id })

  it('pushRecent pone primero, sin repetir por sucursal y nombre', () => {
    let list: RecentBroughtBy[] = []
    list = pushRecent(list, r('DALIA NOE SORIA', 'freelance'))
    list = pushRecent(list, r('ANA SORIA', 'staff'))
    list = pushRecent(list, r('DON DIKY', 'staff'))
    list = pushRecent(list, r('ana  soria', 'staff'))
    expect(list.map((x) => x.name)).toEqual(['ana  soria', 'DON DIKY', 'DALIA NOE SORIA'])
  })

  it('pushRecent guarda hasta 10 por sucursal y no toca las otras', () => {
    let list: RecentBroughtBy[] = [r('Otra Sucursal', 'staff', 5)]
    for (let i = 0; i < 12; i++) list = pushRecent(list, r(`Persona ${i}`, 'staff'))
    expect(list.filter((x) => x.branch_id === 4)).toHaveLength(10)
    expect(list.filter((x) => x.branch_id === 4)[0]!.name).toBe('Persona 11')
    expect(list.filter((x) => x.branch_id === 5).map((x) => x.name)).toEqual(['Otra Sucursal'])
  })

  it('H2.1: recentOptions da las 3 últimas de la sucursal que siguen en la lista, con su id', () => {
    const list = [
      r('don diky', 'staff'), r('ANA SORIA', 'staff'), r('Ya No Está', 'staff'), r('DALIA NOE SORIA', 'freelance'),
      r('RENE CHAYANNA', 'staff'), r('ANA SORIA', 'staff', 5),
    ]
    const got = recentOptions(list, options, 4)
    expect(got.map((o) => [o.id, o.name])).toEqual([[37, 'DON DIKY'], [40, 'ANA SORIA'], [27, 'DALIA NOE SORIA']])
  })

  it('H2.2: sin historial o sin sucursal no hay atajos', () => {
    expect(recentOptions([], options, 4)).toEqual([])
    expect(recentOptions([r('ANA SORIA', 'staff')], options, null)).toEqual([])
  })

  it('no ofrece como atajo a un cliente aunque el nombre coincida', () => {
    expect(recentOptions([r('Cliente Fiel', 'staff')], options, 4)).toEqual([])
  })

  describe('lectura y guardado en el navegador', () => {
    // El entorno de Vitest es Node: se simula el almacenamiento del navegador, como en impersonation.test.ts.
    beforeEach(() => {
      const store = new Map<string, string>()
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
      })
    })
    it('guarda por usuario con la clave de la spec', () => {
      saveRecent('u1', [r('ANA SORIA', 'staff')])
      expect(JSON.parse(localStorage.getItem('captacion.u1.recentBroughtBy')!)).toEqual([r('ANA SORIA', 'staff')])
      expect(readRecent('u1')).toEqual([r('ANA SORIA', 'staff')])
      expect(readRecent('u2')).toEqual([])
    })
    it('dato dañado → lista vacía', () => {
      localStorage.setItem('captacion.u1.recentBroughtBy', '{no es json')
      expect(readRecent('u1')).toEqual([])
    })
  })
})

describe('RF-04 similarPeople (H3.2)', () => {
  it('sugiere quienes comparten una palabra de 3+ letras, A–Z, sin clientes', () => {
    expect(similarPeople(options, 'Juan Soria').map((o) => o.name)).toEqual(['ANA SORIA', 'DALIA NOE SORIA', 'Juan Nuevo'])
  })
  it('respeta el máximo y las tildes', () => {
    expect(similarPeople(options, 'juan soria', 2).map((o) => o.name)).toEqual(['ANA SORIA', 'DALIA NOE SORIA'])
    expect(similarPeople(options, 'Maria Lopez').map((o) => o.name)).toEqual(['María Sánchez'])
  })
  it('palabras cortas no cuentan y la coincidencia exacta no se sugiere', () => {
    expect(similarPeople(options, 'Al Li')).toEqual([])
    expect(similarPeople(options, 'ana soria').map((o) => o.name)).toEqual(['DALIA NOE SORIA'])
  })
})

describe('RF-05 phoneHint (H5.2)', () => {
  it('vacío o válido: sin ayuda', () => {
    for (const raw of ['', '   ', '71234567', '+591 71234567', '3461234', '34612345']) expect(phoneHint(raw)).toBeNull()
  })
  it('celular corto o largo', () => {
    expect(phoneHint('7123456')).toBe('Falta 1 dígito: son 8')
    expect(phoneHint('71234')).toBe('Faltan 3 dígitos: son 8')
    expect(phoneHint('712345678')).toBe('Sobra 1 dígito: son 8')
    expect(phoneHint('71234567890')).toBe('Sobran 3 dígitos: son 8')
  })
  it('fijo corto', () => {
    expect(phoneHint('346123')).toBe('Falta 1 dígito: son 7 u 8')
    expect(phoneHint('3461')).toBe('Faltan 3 dígitos: son 7 u 8')
  })
  it('otro inicio', () => {
    expect(phoneHint('81234567')).toBe('Un celular empieza con 6 o 7.')
    expect(phoneHint('1')).toBe('Un celular empieza con 6 o 7.')
  })
})
