# Base de datos con TypeORM y migraciones

**Released:** 2026-08-04

## Summary

Se estableció cómo evoluciona el esquema: `synchronize` desactivado, migraciones escritas en el repo y aplicadas al arrancar (`migrationsRun: true`), de modo que una imagen nueva actualiza la base sola. Las migraciones se registran en un índice explícito y las entidades se cargan con `autoLoadEntities`, en lugar de depender de globs sobre el sistema de archivos.

## Highlights

- Nombres `snake_case` para tablas y columnas mediante `SnakeNamingStrategy`.
- Constraints con identificadores cortos y con prefijo (`pk_`, `uq_`, `fk_`, `idx_`).
- Scripts `migration:generate`, `migration:create`, `migration:run` y `migration:revert`.
- Primera migración: la tabla `users`.

## Added

- `src/database/data-source.ts` como DataSource del CLI.
- `SnakeNamingStrategy`, que lanza un error si un nombre de constraint supera los 63 caracteres de PostgreSQL.
- `parseConstraintViolation` para traducir los códigos de violación de constraints de PostgreSQL.
- Migración `CreateUsersTable1789444724360`, con UUID generados por `gen_random_uuid()` (`uuidExtension: "pgcrypto"`).

## Changed

- Las migraciones pasan de cargarse por glob a registrarse en `src/database/migrations/index.ts`; las entidades, a `autoLoadEntities`.

## Migration

- Toda migración nueva debe agregarse al arreglo de `src/database/migrations/index.ts`; si no está ahí, la API no la corre.

## Files of interest

- `src/common/config/database.config.ts`
- `src/database/data-source.ts`
- `src/database/snake-naming.strategy.ts`
- `src/database/postgres-errors.ts`
- `src/database/migrations/index.ts`
- `src/database/migrations/1789444724360-CreateUsersTable.ts`

## Commits

- `7426198` — feat(database): add typeorm data source and snake naming strategy
- `05f11ec` — build(typeorm): add migration scripts
- `f97f73e` — chore(database): add migrations directory
- `43566d1` — refactor(database): register migrations via explicit index and auto load entities
- `2932bdd` — feat(database): name constraints with short prefixed identifiers
- `9d1ec7b` — feat(database): add postgres constraint violation parser
- `08cb84a` — feat(database): add create users table migration
