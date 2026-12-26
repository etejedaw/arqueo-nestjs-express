# Resumen por contacto en la web

**Released:** 2026-12-21

## Summary

La web muestra las cuentas de cada contacto en un mes y permite administrar sus ajustes, sobre los endpoints de resumen y ajustes. La nueva feature `contact-summary` no importa de `months`: lo que ambas usan (montos, meses, errores de campo) sube a `shared/utils/`, respetando la dependencia en una sola dirección.

## Highlights

- Página de contactos del mes y página de resumen por contacto, enlazadas desde el mes.
- Crear, editar y borrar ajustes, con el total actualizado.
- Estados distintos para mes inexistente, contacto inexistente y fallo de carga con reintento.

## Added

- Rutas `/months/:year/:month/contacts` y `/months/:year/:month/contacts/:contactId`, con `canMatch` y títulos.
- Modelos y services de resumen y ajustes en `features/contact-summary/`.
- Editor de ajustes, líneas y grupos del resumen, esqueleto y componente de fallo de carga.
- `MonthContactsPage`, `ContactSummaryPage` y su spec de interacción.
- Enlace desde `MonthPage` a los resúmenes del mes.

## Changed

- Helpers de montos, meses, fechas de ítem y campos pasan a `shared/utils/` y se importan directo, sin re-exports en `features/months/`.
- `docs/frontend.md` documenta la carpeta `shared/utils/`.

## Files of interest

- `apps/web/src/app/features/contact-summary/contact-summary-page/contact-summary-page.ts`
- `apps/web/src/app/features/contact-summary/month-contacts-page/month-contacts-page.ts`
- `apps/web/src/app/features/contact-summary/components/adjustment-editor/adjustment-editor.ts`
- `apps/web/src/app/features/contact-summary/load-problem.ts`
- `apps/web/src/app/shared/utils/month-calendar.ts`
- `apps/web/src/app/app.routes.ts`

## Commits

- `bd80560` — refactor(web): move the money, month and field helpers to shared utils
- `f0b019d` — docs(web): document the shared utils folder
- `76cd738` — feat(web): add the contact summary and adjustment models
- `5ab2c1e` — feat(web): add the contact summary and adjustments services
- `38aed46` — feat(web): tell apart a missing month, a missing contact and a failed load
- `4600cb9` — feat(web): add the adjustment editor
- `5292194` — feat(web): add the pieces of the contact summary
- `155f70e` — feat(web): add the contact summary pages and their interaction spec
- `97bb9aa` — feat(web): route to the contact summaries of a month
- `25881d1` — feat(web): link the month page to its contact summaries
- `db27943` — refactor(web): import the shared utils directly and drop the month re-exports
