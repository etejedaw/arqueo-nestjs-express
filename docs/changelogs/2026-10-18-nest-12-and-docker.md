# Nest 12, TypeScript 6 y puertos configurables

**Released:** 2026-10-18

## Summary

La API migra a NestJS 12 y TypeScript 6, con un `tsconfig.json` alineado al template nuevo y en modo `strict` (sin `strictPropertyInitialization`). El build pasa a emitir bajo `dist/src/`, y los puertos del host en `docker-compose.yml` se pueden cambiar por variables de entorno para convivir con otros servicios locales.

## Highlights

- NestJS 12 y TypeScript 6.
- Modo `strict` de TypeScript activado.
- Puertos de Postgres, pgAdmin y Mailpit configurables.

## Added

- Variables `DB_TEST_PORT`, `PGADMIN_PORT`, `SMTP_PORT` y `MAILPIT_UI_PORT` en `.env.example`; `docker-compose.yml` también usa `DB_PORT` para el puerto del host.

## Changed

- Dependencias `@nestjs/*`, `typescript`, `jest`, `ts-jest` y `typescript-eslint` actualizadas.
- `tsconfig.json` con `strict`, `types` y `rootDir`, y `entryFile` en `nest-cli.json`.
- Los scripts de test corren Jest con `--experimental-vm-modules`.
- Las propiedades de `User` dejan de usar `declare`.

## Fixed

- El `Dockerfile` arranca la API desde `dist/src/main.js`, la salida del build nuevo.

## Migration

- Reinstalar dependencias con `npm ci`.
- Todo lo que arranque la API compilada debe apuntar a `dist/src/main`.
- Correr las pruebas con los scripts de `package.json`, que ya pasan el flag de Node.

## Files of interest

- `package.json`
- `tsconfig.json`
- `nest-cli.json`
- `Dockerfile`
- `docker-compose.yml`
- `.env.example`

## Commits

- `b4ac530` — build(ts): align tsconfig with the nest 12 template
- `70d3e81` — refactor(users): drop declare from the user entity fields
- `a021d38` — build(deps): migrate to nest 12 and typescript 6
- `7d7098c` — fix(docker): start the api from the nest 12 build output
- `7cb12d3` — chore(docker): make host ports configurable through env vars
