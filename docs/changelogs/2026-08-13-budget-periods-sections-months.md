# Meses, secciones y modelo de datos del presupuesto

**Released:** 2026-08-13

## Summary

Se creó el núcleo del presupuesto mensual: el modelo de períodos, secciones, filas e ítems, y la API de meses y secciones. Cada dato cuelga de un período que pertenece a un usuario, y las secciones son propias de cada mes, unidas entre meses por un `code`. Las dependencias entre módulos van en un solo sentido, así que la creación de un mes con la copia de sus secciones vive en un módulo orquestador, `months`, que importa `periods` y `sections` y lo hace en una sola transacción.

## Highlights

- `GET`, `POST` y `DELETE` de `/api/v1/periods`, con el mes identificado por `:year/:month`.
- Al crear un mes se copian las secciones del mes existente más cercano: el anterior o, si no hay, el siguiente.
- CRUD de secciones en `/api/v1/periods/:year/:month/sections` y listado de códigos en `/api/v1/sections/codes`.
- Primera suite e2e contra una base de datos de test.

## Added

- Entidades `Period`, `Section`, `Transaction` y `TransactionItem`; las filas e ítems quedan solo como modelo, sin endpoints.
- Migración `CreateBudgetTables1797805436196`, con los tipos `section_type` y `share_type`.
- `PeriodsModule`, `SectionsModule`, `TransactionsModule` y `MonthsModule`.
- Errores de dominio y filtros `PeriodsErrorsFilter` y `SectionsErrorsFilter`.
- Permisos `periods:manage`, `sections:manage` y `transactions:manage` para ambos roles.
- Parte compartida por sección (`shareType` `percent` o `fixed` y `shareValue`) y marca `countsInTotal`.
- Código de sección derivado del nombre; `connect: false` genera uno que el usuario no haya usado en ningún mes.
- `ExplicitParamsValidationPipe`, que deja los parámetros de ruta a sus pipes explícitos.
- Helpers e2e, `global-setup.ts` que corre las migraciones y specs e2e de períodos, meses y secciones.
- Colección Bruno de `periods` y `sections`.

## Changed

- Las columnas `bigint` se leen como número (`parseInt8`).
- La configuración HTTP se extrajo a `configureApp()` en `src/app.setup.ts`, compartida por `main.ts` y los e2e.
- La suite e2e corre en serie, con el throttler desactivado y sobre `127.0.0.1`.

## Removed

- `test/app.e2e-spec.ts`, el e2e de ejemplo del scaffold.

## Fixed

- Faltaba importar `UsersModule` en los módulos cuyos controllers usan el guard de autenticación.
- Crear el mismo mes en paralelo responde 409 en vez de 500.
- Un código de sección tomado por otra request se vuelve a derivar.
- Un nombre sin letras latinas usa el código `seccion`.
- `sortOrder` y `shareValue` tienen tope máximo.

## Migration

- La migración nueva se aplica al arrancar la API.
- Los e2e requieren la base de test (`postgres-test`, puerto 5433); las variables se pueden sobrescribir en `.env.test.local`.

## Files of interest

- `src/months/months.service.ts`
- `src/periods/periods.service.ts`
- `src/sections/sections.service.ts`
- `src/sections/sections.controller.ts`
- `src/sections/helpers/to-section-code.helper.ts`
- `src/database/migrations/1797805436196-CreateBudgetTables.ts`
- `src/app.setup.ts`
- `test/helpers/app.helper.ts`
- `docs/api/periods/`
- `docs/api/sections/`

## Commits

- `51b8ba1` — feat(periods): add periods module with period entity
- `157d660` — feat(sections): add sections module and section entity
- `e813df2` — feat(transactions): add transactions module with transaction and item entities
- `fb6cea3` — style(transactions): apply lint fixes to the transaction entities and module
- `ef0614c` — feat(app): register the periods, sections and transactions modules
- `e3cb11c` — feat(database): parse bigint columns as numbers
- `da8b9d7` — feat(database): add the migration for the budget tables
- `1e66066` — feat(auth): add periods, sections and transactions permissions
- `2fcf260` — feat(periods): add the periods service, errors and controller
- `2c5ba78` — feat(sections): add section code helpers
- `be420a8` — feat(sections): add domain errors and filter
- `f8fd41f` — feat(sections): add create and update dtos
- `4c2acca` — feat(sections): add section responses
- `78cad27` — feat(sections): add sections service
- `397802d` — docs(periods): document the periods endpoints in the bruno collection
- `91f0469` — docs(sections): document the sections endpoints in the bruno collection
- `e8f8a90` — feat(months): add months orchestrator module
- `debced4` — feat(sections): add sections controller
- `0522082` — fix(auth): import the users module where the budget controllers use the auth guard
- `1b12c72` — refactor(app): extract the app configuration to share it with the e2e tests
- `9486232` — test(e2e): run the e2e suite against the test database with shared helpers
- `7f9f2ac` — test(periods): add the first periods e2e tests
- `6dbb8d9` — test(e2e): disable the throttler through its storage in the e2e app
- `73aa298` — fix(app): leave route params to their explicit parse pipes
- `255b538` — fix(sections): fall back to a fixed code when the name has no latin letters
- `eb7643d` — fix(sections): cap the sort order and the share value
- `42deee9` — fix(periods): answer 409 instead of 500 when the same month is created in parallel
- `25b51c6` — fix(sections): retry the derived code when another request takes it first
- `0923571` — test(periods): cover list, get and delete periods with erratic inputs
- `76cb48e` — test(months): add e2e tests for creating a month and copying sections
- `ccd13e5` — test(sections): add the sections e2e tests
