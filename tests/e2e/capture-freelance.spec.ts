import { expect, test } from '@playwright/test'
import { login, openNewWithChannel, randomPhone } from './helpers'

// Spec 058 (reemplaza los criterios de pantalla de la 033 y la 038): canal «Freelance o personal», selector «¿Quién trajo
// al cliente?» con atajos y un panel de dos pasos. La venta directa sigue igual (freelance_sale_test.sql y
// freelance_or_staff_058_test.sql). Los referidores de prueba empiezan con «E2E » (los borra `pnpm db:clean`).
test('registro (058): Freelance o personal — agregar a alguien de Personal y venderle', async ({ page }) => {
  const tag = String(Date.now()).slice(-6)
  const person = `E2E Personal ${tag}`
  await login(page, 'sup.verdolago')
  await openNewWithChannel(page, 'Freelance o personal', 'Freelancers de la zona')

  // RF-07: primero quién trajo al cliente; formulario corto.
  const who = page.getByRole('radiogroup', { name: /Quién trajo al cliente/ })
  await expect(who).toBeVisible()
  await expect(page.getByLabel(/Nombre completo/)).toBeVisible()
  await expect(page.getByText('Nivel de interés')).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Es referido' })).toHaveCount(0)
  await expect(page.getByText(/Producto que compró\s*\*/)).toBeVisible()

  // H4.1: obligatorio.
  await page.getByLabel(/Nombre completo/).fill(`Cliente Personal ${tag}`)
  await page.getByLabel(/^Celular/).fill(randomPhone())
  await page.getByRole('button', { name: 'Guardar venta' }).click()
  await expect(page.getByText('Elige quién trajo al cliente.')).toBeVisible()

  // H1: el panel con filtros por tipo.
  await page.getByRole('button', { name: /^Ver todas \(\d+ en / }).click()
  const panel = page.getByRole('dialog', { name: '¿Quién trajo al cliente?' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('radio', { name: /^Todos · \d+/ })).toBeVisible()
  await expect(panel.getByRole('radio', { name: /^Freelancers · \d+/ })).toBeVisible()
  await expect(panel.getByRole('radio', { name: /^Personal · \d+/ })).toBeVisible()

  // H3: el mismo panel pasa al paso «Nueva persona» (nunca dos diálogos abiertos).
  await panel.getByRole('button', { name: 'Agregar nueva persona' }).click()
  const step2 = page.getByRole('dialog', { name: 'Nueva persona' })
  await expect(step2).toBeVisible()
  await expect(page.locator('dialog[open]')).toHaveCount(1)
  await step2.getByLabel(/Nombre completo/).fill(person)
  const add = step2.getByRole('button', { name: 'Agregar y elegir' })
  await expect(add).toBeDisabled()
  const types = step2.getByRole('group', { name: /Tipo/ })
  await expect(types.getByRole('radio', { checked: true })).toHaveCount(0)
  await types.getByRole('radio', { name: /^Personal/ }).check()
  await add.click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByText(new RegExp(`Personal · ${person}`))).toBeVisible()

  await page.getByRole('tab', { name: 'Celulares' }).click()
  await expect(page.getByTestId('product-choice')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar venta' }).click()
  await expect(page.getByText('✓ Guardado')).toBeVisible()
  await expect(page.getByText('Todo subido')).toBeVisible({ timeout: 15_000 })

  // H2.1: en el siguiente registro la persona es un atajo (un toque, sin abrir el panel).
  await openNewWithChannel(page, 'Freelance o personal', 'Freelancers de la zona')
  const shortcut = page.getByRole('radiogroup', { name: /Quién trajo al cliente/ }).getByRole('radio', { name: person })
  await expect(shortcut).toBeVisible({ timeout: 15_000 })
  await shortcut.click()
  await expect(shortcut).toBeChecked()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
})

test('registro (058): con otro canal el formulario sigue completo', async ({ page }) => {
  await login(page, 'sup.verdolago')
  await openNewWithChannel(page, 'Activación')
  await expect(page.getByRole('radiogroup', { name: /Quién trajo al cliente/ })).toHaveCount(0)
  await expect(page.getByText('Nivel de interés')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Es referido' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toBeVisible()
})
