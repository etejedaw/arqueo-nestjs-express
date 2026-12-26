# Resumen del mes

**Released:** 2026-09-03

## Summary

Se agrega `GET /v1/periods/:year/:month/summary`, que entrega el total y la parte propia de cada sección, los ingresos, los egresos y el balance. Nada se guarda: se calcula al consultar dentro de una transacción `REPEATABLE READ`, para que mes, secciones y filas salgan de la misma foto. Vive en `months`, el módulo que ya compone `periods` y `sections` y que ahora suma `transactions`.

## Highlights

- Ingresos y egresos suman solo la parte propia de las secciones que cuentan en el total.
- Las secciones sin filas aparecen con `total` y `myShare` en 0.
- Un total que no se puede representar con precisión responde `422 SUMMARY_OUT_OF_RANGE`.

## Added

- `summarizeMonth`, que suma con `BigInt` y valida el rango de cada total.
- `MonthsService.summarize`, sus responses y `MonthsErrorsFilter`.
- `docs/api/periods/Get Period Summary.yml`.

## Changed

- `PeriodsService.findOne`, `SectionsService.findAllByPeriod` y `TransactionsService.findAllByPeriod` aceptan un `EntityManager` opcional.
- `TransactionsModule` exporta `TransactionsService`.
- `docs/business-rules.md` precisa que las secciones de ingreso también pueden no sumar al total.

## Files of interest

- `src/months/months.service.ts`
- `src/months/helpers/summarize-month.helper.ts`
- `src/months/months.controller.ts`
- `src/months/months.errors.ts`
- `src/months/responses/month-summary.response.ts`

## Commits

- `78f2702` — feat(periods): find a period through an optional entity manager
- `6c381a6` — test(periods): cover finding a period through an entity manager
- `b389e4d` — feat(sections): list the sections of a month through an optional entity manager
- `95ec7e7` — test(sections): cover listing the sections of a month through an entity manager
- `a398713` — feat(transactions): export the service and list the rows of a month through an optional entity manager
- `29160c1` — test(transactions): cover listing the rows of a month through an entity manager
- `72166aa` — feat(months): add the month summary endpoint
- `1003078` — test(months): cover the summary helper, the months errors and the summary in the service
- `23fe500` — test(months): cover the month summary endpoint end to end
- `8cdd2c4` — docs(business-rules): count only income sections that add to the total and reject inexact summary totals
- `0842c22` — docs(periods): document the get period summary request
