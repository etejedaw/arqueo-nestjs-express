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

### Datos de prueba

`npm run seed:dev` llena la base local con datos ficticios para probar la app a mano. Corre contra la base de `apps/api/.env` y se niega si `NODE_ENV` no es `dev`, si `DB_HOST` no es un host local o si hay migraciones pendientes (se aplican arrancando la API una vez). Es idempotente: si los usuarios del seed ya existen, no toca nada; para volver a sembrar, borra `seed-user@arqueo.local` desde la administración y córrelo de nuevo.

- **Usuarios**, ambos con la contraseña `DevSeed123`: `seed-admin@arqueo.local` (administrador, sin finanzas) y `seed-user@arqueo.local` (usuario con todas las finanzas de prueba).
- **Contactos**: Camila, Diego y Andrés, este último desactivado.
- **Meses**: los dos anteriores al actual, el actual y el siguiente, creados en orden para que cada uno copie las secciones y arrastre las series del anterior. Los pasados quedan pagados, el actual a medias y el siguiente sin pagar.
- **Secciones y filas**: sueldo, otros ingresos, hogar compartido al 50 % con Camila, tarjeta, cuotas (una con Diego de deudor y otra que termina), suscripciones que no suman al total y gastos personales con filas que debe un contacto, un reparto con Diego y un monto negativo. Los meses pasados y el actual tienen un supermercado con ítems de detalle, y hay un ajuste para Camila y otro para Diego.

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
| `npm run seed:dev`                     | Carga datos ficticios en la base local                             |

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
