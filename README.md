# Arqueo

App de finanzas personales que reemplaza una planilla Excel de control mensual: ingresos, egresos por categoría, cuotas `(n/total)`, gastos compartidos, envío de correos y resumen del mes.

> En desarrollo, todavía sin release.

## Stack

- NestJS 11 + TypeORM + PostgreSQL
- Angular 22 (zoneless, signals) + Tailwind CSS 4 + ng-primitives
- Rutas versionadas bajo `/v1`

## Estructura

Monorepo con npm workspaces. Cada app vive en `apps/` y tiene su propio `package.json`; el lockfile, el lint, prettier y husky son únicos y están en la raíz.

```
apps/
├── api/    # @arqueo/api: NestJS + TypeORM
└── web/    # @arqueo/web: Angular
docs/       # arquitectura, reglas de negocio y colección Bruno
```

## Desarrollo local

Requisitos: Node (versión en `.nvmrc`) y Docker.

```bash
nvm use
npm install
npm run db
cp apps/api/.env.example apps/api/.env
npm run dev
```

`npm run dev` levanta la API y el frontend juntos; el frontend queda en `http://localhost:4200` y manda `/v1` a la API en `http://localhost:3000` por el proxy de `ng serve`. Para levantar solo una, `npm run dev:api` o `npm run dev:web`.

El `.env` local va en `apps/api/.env`, porque los scripts de la API corren con esa carpeta como directorio de trabajo. El `.env.test.local` de los e2e va en `apps/api/.env.test.local`.

Si una variable no está definida, se usa su valor por defecto de desarrollo, que coincide con `apps/api/docker-compose.yml`. Una variable definida pero vacía (`DB_HOST=`) no toma el valor por
defecto y hace fallar la validación al arrancar.

## Scripts

Se corren desde la raíz.

| Script                                 | Qué hace                                                           |
| -------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                          | Arranca la API y el frontend en modo watch                         |
| `npm run dev:api` / `npm run dev:web`  | Arranca solo la API o solo el frontend                             |
| `npm run build:api`                    | Compila la API a `apps/api/dist`                                   |
| `npm run build:web`                    | Compila el frontend a `apps/web/dist/arqueo/browser`               |
| `npm run db` / `npm run db:down`       | Levanta y baja PostgreSQL, pgAdmin y Mailpit                       |
| `npm run test:api`                     | Tests unitarios de la API                                          |
| `npm run test:e2e:api`                 | Tests e2e de la API contra la base de test                         |
| `npm run test:web`                     | Tests del frontend (Vitest)                                        |
| `npm run lint` / `npm run lint:fix`    | ESLint de todo el monorepo                                         |
| `npm run format`                       | Prettier sobre el código de la API y del frontend                  |
| `npm run typecheck`                    | Typecheck de la API (`tsc`) y del frontend (`ngc`, con plantillas) |
| `npm run migration:generate -- <ruta>` | Genera una migración desde las entidades                           |
| `npm run migration:create -- <ruta>`   | Crea una migración vacía                                           |

El resto de los scripts de cada app (`start:debug`, `test:cov`, `typeorm`…) se corren con `npm run <script> -w apps/api` o `-w apps/web`.

## Migraciones

La API corre las migraciones pendientes al arrancar (`migrationsRun: true`), así que una imagen nueva actualiza el esquema sola. Las rutas van relativas a `apps/api`: `npm run migration:generate -- src/database/migrations/<Nombre>`. Cada migración generada:

1. Se revisa a mano antes de commitear: un renombre de columna sale como `DROP` + `ADD` y pierde datos.
2. Se agrega al arreglo de `apps/api/src/database/migrations/index.ts`. Si no está ahí, la API no la corre.

## Docker

```bash
docker build -f apps/api/Dockerfile -t arqueo .
docker run -p 3000:3000 --env-file apps/api/.env arqueo
```

El contexto de build es la raíz del repositorio, no `apps/api`. La imagen necesita un PostgreSQL accesible con las variables `DB_*`.

## Licencia

[AGPL-3.0](LICENSE)
