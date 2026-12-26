# Andamiaje del proyecto

**Released:** 2026-08-12

## Summary

Se creó la base del repositorio: una API NestJS 11 sobre Express con TypeScript, licencia `AGPL-3.0-only`, entorno local con Docker Compose y despliegue con `Dockerfile` y CapRover. La decisión de fondo fue fijar desde el inicio las reglas de calidad (presets estrictos de ESLint con tipos, Prettier, hook de pre-commit y specs fuera de `src/`) antes de escribir código de negocio.

## Highlights

- Entorno local con PostgreSQL de desarrollo y de test, pgAdmin y Mailpit en `docker-compose.yml`.
- Imagen de producción multi-stage que corre con el usuario `node` y solo dependencias de producción.
- Lint estricto con `strictTypeChecked` y `stylisticTypeChecked`, imports ordenados y `lint-staged` en el pre-commit.

## Added

- Proyecto NestJS con `eslint.config.mjs`, `.prettierrc`, `.nvmrc` y `tsconfig`.
- `Dockerfile`, `.dockerignore` y `captain-definition`.
- `docker-compose.yml` con `postgres`, `postgres-test`, `pgadmin` y `mailpit`, más la configuración de servidores en `.docker/pgadmin/`.
- Husky con `lint-staged` (`eslint --fix` y `prettier --write` sobre `*.ts`).
- Dependencias base del backend: configuración, TypeORM, PostgreSQL, JWT, bcrypt, validación, throttling, `helmet` y `cookie-parser`.
- `README.md` con la descripción del proyecto, el desarrollo local, las migraciones y el uso de Docker.

## Changed

- Las bases de datos y los servidores de pgAdmin pasan a llamarse `arqueo`.
- Los specs viven en `test/` y el CLI de Nest ya no los genera (`generateOptions.spec: false`).
- TypeScript 5.9, sin `baseUrl` ni emisión de declaraciones en el build; `tmp` queda fuera de la compilación.
- El arreglo de módulos de `AppModule` reemplaza al scaffold por los módulos de la aplicación.

## Removed

- `AppController`, `AppService` y su spec de ejemplo.

## Files of interest

- `package.json`
- `eslint.config.mjs`
- `tsconfig.build.json`
- `Dockerfile`
- `docker-compose.yml`
- `.husky/pre-commit`
- `README.md`

## Commits

- `0485cea` — Initial commit
- `104b6a9` — Add LICENSE file
- `591cc9d` — chore: scaffold NestJS + Express project
- `0b77b18` — chore: configure prettier, gitignore and node version
- `b502c12` — build: add dockerfile and caprover deploy config
- `8b81f24` — chore: add local docker compose with postgres and pgadmin
- `d2b79b4` — chore: rename database references from completr to arqueo
- `3c6a465` — chore: set license to AGPL-3.0-only
- `04f1a61` — chore: set package author
- `722639a` — chore: add husky and lint-staged with pre-commit hook
- `37d4dd2` — style: format scaffold sources with prettier
- `7b54cd0` — build: drop deprecated baseUrl from tsconfig
- `769f342` — chore(deps): install phase 0 backend dependencies
- `586a439` — build(eslint): enable simple-import-sort plugin
- `f00a387` — style(imports): sort imports with simple-import-sort
- `21d7946` — build(docker): exclude tooling directories from build context
- `81ba95a` — build(docker): add mailpit service for local mail testing
- `19cf105` — chore(deps): add @nestjs/mapped-types
- `3c1aa55` — refactor(app): remove default scaffold and register application modules
- `6d4c067` — style(imports): sort imports in e2e spec
- `2362017` — chore(deps): relock nested dotenv resolution
- `e26aab2` — build(tsconfig): disable declaration output
- `ed302f3` — chore(deps): bump typescript to 5.9
- `2be7f50` — docs(readme): replace nest starter readme with project overview
- `cf65176` — chore(test): move specs to test directory and disable spec generation
- `850bdec` — chore(lint): enable strict and stylistic type checked presets
- `7ebe9c2` — build(tsconfig): exclude tmp from the build
- `7d4352c` — chore(git): ignore the worktree directory
