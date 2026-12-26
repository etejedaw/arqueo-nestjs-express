# Series de movimientos: recurrentes y cuotas

**Released:** 2026-11-28

## Summary

Las filas de un mes pueden pertenecer a una serie: recurrente, que sigue hasta que se corta, o en cuotas, que termina con la última. La serie es una segunda raíz de datos financieros (`transaction_series`, colgada del usuario), porque cruza meses; cada fila sigue siendo de su mes y se puede editar por separado. El cliente nunca envía el id de una serie: el servidor la crea y la encuentra a través de la fila. Las operaciones sobre varios meses siguen un orden de bloqueo fijo (usuario, serie, mes, sección, fila, ítem) para soportar requests simultáneos.

## Highlights

- Crear filas con `recurring` o `installment` (`{ number, total }`), incluso partiendo en una cuota intermedia.
- Crear, editar y borrar con `?scope=this|following`; la respuesta indica en `propagation` los meses alcanzados y saltados.
- Al crear un mes, las series se arrastran automáticamente a la sección con el mismo código.
- Una sección con `recurringByDefault` hace que sus filas nuevas nazcan recurrentes.

## Added

- Submódulo `src/transactions/series/`: entidad `TransactionSeries`, `SeriesService` y reglas puras de generación en `series-generation.helper.ts`.
- Columnas `series_id` e `installment_number` en `transactions`.
- Campos `recurring` e `installment` en los DTOs, `SeriesScopeDto` y los decoradores `IsInstallment` y `ExcludesInstallment`.
- Campos `series`, `installment` y `propagation` en las respuestas de filas.
- Errores `409 INSTALLMENT_ALREADY_SET` y `409 TRANSACTION_ALREADY_IN_SERIES`.
- Factories, invariantes de series y cobertura unitaria, e2e y de esquema, incluido un recorrido completo por HTTP.

## Changed

- `MonthsService` arrastra las series en la misma transacción en que copia las secciones.
- `TransactionsService` bloquea usuario, serie y meses según el alcance del cambio; las rutas de ítems devuelven la fila con su serie y su cuota.
- Sin `recurring` en el body, una fila nueva toma el `recurringByDefault` de su sección; `installment` tiene prioridad sobre ese default. Editar o mover una fila no la pone en una serie.
- `docs/business-rules.md` suma las reglas de las series, `docs/architecture.md` la segunda raíz y el orden de bloqueo, y la colección Bruno el alcance, los campos y los errores.

## Migration

- `CreateTransactionSeries1798232426526` crea el tipo `series_kind` y la tabla `transaction_series`, y agrega las columnas e índices en `transactions`. La API la aplica al arrancar.
- Los clientes deben considerar que una fila creada sin `recurring` en una sección recurrente por defecto nace en una serie; para evitarlo se envía `recurring: false`.

## Files of interest

- `src/transactions/series/series.service.ts`
- `src/transactions/series/helpers/series-generation.helper.ts`
- `src/transactions/series/entities/transaction-series.entity.ts`
- `src/transactions/transactions.service.ts`
- `src/transactions/helpers/series-change.helper.ts`
- `src/database/migrations/1798232426526-CreateTransactionSeries.ts`
- `test/helpers/series.helper.ts`

## Commits

- `0a20ed3` — feat(transactions): add the transaction series table
- `55791cb` — feat(series): add the series entity and link rows to it
- `daeaaa1` — feat(series): add the pure rules that generate the rows of a series
- `614759d` — feat(series): add the series service with the carry and the propagation to following months
- `ba90dc9` — feat(transactions): validate recurring, installment and the series scope
- `4e44486` — feat(transactions): reject changing the series of an installment or a recurring row
- `16811e6` — feat(transactions): answer each row with its series, installment and propagation
- `dc09cc6` — feat(transactions): create, edit and delete rows of a series by scope
- `12e979b` — feat(months): carry the series into a new month
- `dc87e84` — test(series): cover the series generation rules
- `7470a49` — test(series): cover the series service
- `71e1548` — test(transactions): cover the series validation and conflicts
- `de2f776` — test(transactions): cover the series flows of the transactions service and controller
- `cf3527c` — test(months): expect the series carried after copying the sections
- `2213b74` — test(helpers): add series factories, invariants and rows as listed
- `3d79208` — test(database): cover the transaction series schema
- `ab12965` — test(transactions): cover rows in a series over http
- `692d845` — test(months): cover the series carried when a month is created
- `705d09c` — docs(business-rules): add the series rules
- `6ffbe29` — docs(architecture): document the series root and the lock order with series
- `45bbbbc` — docs(api): document the series scope, fields and errors of transactions
- `4417d6f` — docs(api): document the series carried when a period is created
- `9787eb6` — feat(transactions): start a recurring series when the section is recurring by default
- `c9965be` — test(transactions): add recurringByDefault to the section of the share fixture
- `2a6071f` — test(transactions): cover the recurring default of the section in the service
- `5adff25` — test(transactions): cover the recurring default of the section over http
- `6e6c68d` — docs(api): document the recurring default of the section on transactions
- `e890c56` — test(transactions): cover the series journey over http
