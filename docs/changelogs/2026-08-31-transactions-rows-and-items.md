# Movimientos del mes e ítems de detalle

**Released:** 2026-08-31

## Summary

Se entregan los endpoints de las filas de un mes y de sus ítems de detalle. La parte propia (`myShare`) se calcula al responder, con aritmética `BigInt` y redondeo hacia afuera del cero, y no se guarda. Con ítems, el monto de la fila es la suma de ellos y se recalcula en la misma transacción. Las escrituras bloquean las filas en el orden del borrado en cascada (mes, sección, fila, ítem) para evitar deadlocks.

## Highlights

- CRUD de movimientos en `periods/:year/:month/transactions`, con sección, parte, estado de pago, notas y orden.
- Alta, edición y borrado de ítems en `periods/:year/:month/transactions/:id/items`.
- Parte propia por porcentaje o monto fijo, heredada de la sección cuando la fila no define la suya.
- `paidAt` registra cuándo se marcó la fila como pagada.

## Added

- `TransactionsService`, `TransactionItemsService` y sus controllers.
- DTO, responses y el decorador `@IsCalendarDate()` para la fecha de los ítems.
- `my-share.helper.ts` con el cálculo y la validación de la parte.
- Errores `TRANSACTION_NOT_FOUND`, `TRANSACTION_ITEM_NOT_FOUND`, `TRANSACTION_AMOUNT_FROM_ITEMS`, `TRANSACTION_AMOUNT_OUT_OF_RANGE`, `TRANSACTION_SHARE_OUT_OF_RANGE` e `INVALID_SHARE`.
- Colección Bruno en `docs/api/transactions/` y reglas en `docs/business-rules.md`.
- Pruebas e2e de filas e ítems, con un recorrido de un mes por HTTP y un usuario errático con semilla.

## Changed

- `docs/architecture.md` fija el orden de bloqueo entre tablas.

## Fixed

- Mover una fila de sección bloquea antes el mes, para que un borrado simultáneo del mes no termine en deadlock.

## Files of interest

- `src/transactions/transactions.service.ts`
- `src/transactions/transaction-items.service.ts`
- `src/transactions/helpers/my-share.helper.ts`
- `src/transactions/transactions.controller.ts`
- `src/transactions/transaction-items.controller.ts`
- `src/transactions/transactions.errors.ts`
- `src/transactions/dto/create-transaction.dto.ts`

## Commits

- `d05bdbf` — feat(transactions): add the my share helper with exact percent rounding away from zero
- `6fd9da0` — test(transactions): cover my share rounding, negatives, capped fixed shares and safe integer bounds
- `e45ba8b` — feat(transactions): add the domain errors of rows and items with their filter
- `4cdf976` — test(transactions): pin the code, spanish message and status of every transactions error
- `9283aa4` — feat(transactions): add a calendar date validator for item dates
- `3bced0e` — test(transactions): cover valid and impossible calendar dates
- `397524a` — feat(transactions): add the row and item dtos
- `1c92b14` — test(transactions): cover the validation rules of the row and item dtos
- `9c2bb9b` — feat(transactions): add the row and item responses
- `bf24c6b` — test(transactions): check the exact fields published for a row and its items
- `147409c` — feat(transactions): add the rows service with locked writes and my share
- `e8f3b34` — test(transactions): cover the rows service
- `f3eeb58` — feat(transactions): add the items service that keeps the row amount as their sum
- `6a68b83` — test(transactions): cover the items service and its out of range sums
- `3a1c373` — feat(transactions): add the rows and items controllers
- `18f51f8` — test(transactions): cover the rows and items controllers
- `b27ca54` — feat(transactions): register the controllers, services and errors filter in the module
- `ddfc66f` — test(helpers): add transaction item factory and lookups
- `ea0aef3` — test(transactions): cover the rows endpoints end to end
- `4a9358e` — test(transactions): cover the items endpoints end to end
- `e6416f3` — docs(transactions): add bruno requests for transactions and their items
- `bf64ab2` — docs(business-rules): add rules for item-based amounts, shares rounding and paid date
- `e8ba9e5` — fix(transactions): lock the month before moving a row so deleting the month cannot deadlock
- `4889cf9` — test(helpers): add http journey and seeded erratic user helpers
- `a7f23d9` — test(transactions): cover the month journey over http and an erratic user on rows
- `b89f02f` — test(transactions): cover an erratic user on items
- `c9f10f3` — docs(architecture): lock across tables in the order of the cascading delete
- `ddf9d6a` — feat(transactions): reject item changes whose shares add up beyond the safe integers
- `0b35125` — test(transactions): cover items whose shares leave the safe integers
- `8a00e7e` — docs(transactions): document the share out of range error of the item requests
