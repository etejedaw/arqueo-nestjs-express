# Vista del mes en la web

**Released:** 2026-12-11

## Summary

La web muestra y edita el mes completo: balance, reparto de ingresos, secciones, filas e ítems, en `features/months/`. La regla es que el frontend no calcula derivados, por lo que la API amplía de forma aditiva el resumen del mes con conteos, porcentajes y lo pendiente por pagar. De paso, la API garantiza que un mes nuevo conserve el orden de secciones y filas.

## Highlights

- La ruta inicial lleva al mes actual (hora de Santiago), en `/months/:year/:month`.
- Edición de filas, ítems y secciones desde diálogos u hojas inferiores, con alcance de serie.
- Marcar filas como pagadas y crear meses desde la tira de meses.
- Nuevas piezas de UI: diálogo, hoja inferior, menú de acciones, date picker, chips y switch, entre otras.

## Added

- Campos `rowCount`, `paidCount` y `percentOfIncome` por sección, y `pendingExpenses` y `balancePercentOfIncome` en `GET /v1/periods/:year/:month/summary`.
- `DialogService` con `UiDialog`, `ViewportService`, portal al `body`, focus trap y tonos compartidos.
- `UiBottomSheet`, `UiActionMenu`, control segmentado, switch, checkbox, grupo de chips, skeleton, textarea y `UiDatePicker` con su calendario y cuadrícula de meses.
- Modelos y services del mes, calendario en hora de Santiago y helpers de montos, porcentajes y aviso de meses saltados.
- Componentes de la tira de meses, hero, barra de flujo, tarjetas de sección, editor de filas con ítems, editor y borrado de secciones, y `MonthPage` con su spec de interacción.
- Reglas de negocio del resumen y del orden, y decisiones de la vista en `docs/frontend.md`.

## Changed

- Los mensajes de error del mes hablan de filas y explican qué hacer.
- Las secciones y filas creadas sin `sortOrder` van al final del mes o de su sección; al crear un mes se renumeran conservando el orden de origen.
- Una fila propagada a un mes existente queda al final de su sección.

## Removed

- La pantalla de inicio (`features/home/`), reemplazada por la redirección al mes actual.

## Fixed

- El orden de secciones y filas al crear un mes (`sort-order-after.ts`).
- Área táctil de 44px en las filas del mes.
- Los montos editables se muestran con separador de miles.

## Files of interest

- `apps/api/src/months/helpers/summarize-month.helper.ts`
- `apps/api/src/common/sorting/sort-order-after.ts`
- `apps/web/src/app/features/months/month-page/month-page.ts`
- `apps/web/src/app/features/months/components/row-editor/row-editor.ts`
- `apps/web/src/app/features/months/inject-month-data.ts`
- `apps/web/src/app/shared/ui/dialog/ui-dialog.ts`
- `apps/web/src/app/features/months/months.interaction.spec.ts`

## Commits

- `85c3ef5` — feat(months): add row counts, percent of income and pending expenses to the summary
- `253ac3b` — test(months): cover the new summary fields
- `377d9ea` — docs(months): document the new summary fields and their rules
- `7fe4f1d` — docs(web): bring the feature, dialog, date and test rules from completr
- `109fbab` — feat(web): add the overlay tokens, the backdrop utility and the overlay animations
- `66fb848` — feat(web): style the switch, the checkbox, the textarea and the danger buttons
- `45c6115` — feat(web): add the viewport service
- `86c1cc2` — feat(web): add the body portal, the focus trap and the shared tones
- `96548e0` — feat(web): add the bottom sheet
- `2a74c9c` — feat(web): add the dialog and its service
- `fefb496` — feat(web): add the action menu
- `a23269d` — feat(web): add the segmented control
- `6f64ab0` — feat(web): add the switch and the checkbox
- `6d47679` — feat(web): add the chip group
- `f394167` — feat(web): add the skeleton and the textarea
- `5daca69` — feat(web): add the date picker with its calendar and month grid
- `dea4feb` — feat(web): export the new pieces from the shared ui barrel
- `42d1619` — feat(web): add the period, section, transaction and summary models
- `3f0c45e` — fix(web): explain the month errors in terms of rows
- `e319e9c` — feat(web): add the month services
- `0713e25` — feat(web): add the month calendar in santiago time and the month route helpers
- `e074a93` — feat(web): add the money, amount and form helpers of the month view
- `015e57d` — feat(web): load the month data and toggle paid rows
- `558e7f8` — feat(web): add the month strip, hero, flow bar and month states
- `c9f6c20` — feat(web): add the section cards with their rows
- `af9f773` — feat(web): add the row editor with its items
- `999d9a6` — feat(web): add the section editor and the delete section dialog
- `6c1cac4` — feat(web): add the month page and its interaction spec
- `90f3ea8` — feat(web): route to the current month and remove the home page
- `f166708` — docs(web): document the month view decisions
- `b1e902a` — fix(web): give the month rows a 44px tap target
- `6507f7f` — fix(web): show editable amounts with thousand separators
- `5cbe0a1` — fix(api): keep the order of sections and rows when a month is created
- `8987f25` — test(api): cover the order of copied and new sections and rows
- `1446506` — docs(api): document where new and copied sections and rows go
