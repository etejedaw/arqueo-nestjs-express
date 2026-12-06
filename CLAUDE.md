# Arqueo

App de finanzas personales: API NestJS + TypeORM + PostgreSQL en `apps/api` y frontend Angular en `apps/web`, en un monorepo con npm workspaces. Proyecto privado en su uso, AGPLv3, desarrollo iterativo.

## Fuente de verdad

Cada dato tiene un solo dueño. Si ya está en un documento, se enlaza, no se copia; y si se lee en el código o en `package.json`, no se escribe en ningún lado.

| Doc                                                | Qué contiene                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------- |
| [`docs/architecture.md`](docs/architecture.md)     | Cómo se escribe el backend (`apps/api`) y por qué                   |
| [`docs/frontend.md`](docs/frontend.md)             | Cómo se escribe el frontend (`apps/web`) y por qué                  |
| [`docs/business-rules.md`](docs/business-rules.md) | Reglas del negocio que el código implementa, con su razón           |
| `docs/api/`                                        | Colección Bruno: request, response, auth y errores de cada endpoint |
| AFFiNE CONTEXT (`Xu9AhNbcnQM5exzJqi-_p`)           | Visión, roadmap de lo que no está construido y preguntas abiertas   |
| AFFiNE TODO (`AeJlURWlaP-Qg4pg9CSM5`)              | Plan por fases (0–10) con el estado real de cada ítem               |

Los docs de AFFiNE están en el workspace `b48542ca-7422-4505-a933-3640ba923c2d`. Léelos con `mcp__affine__export_doc_markdown` antes de empezar una fase nueva o cuando la tarea toque decisiones de producto.

- **Si cambia una regla de código o de negocio, se actualiza su archivo en `docs/`**, con su razón.
- **Si cambia una decisión de producto que todavía no está construida, se actualiza el CONTEXT de AFFiNE** con `mcp__affine__update_block` sobre el bloque puntual, no reescribiendo el documento. Cuando eso se construye, la regla pasa a `docs/` y se borra de AFFiNE.
- Al completar ítems del TODO, márcalos ahí (`update_block` con `checked`).

## Migraciones

Configuración que usa `typeorm-migration`:

- Pedir confirmación antes de cambiar una entidad o el esquema.
- Antes de crear una migración, leer la sección "Base de datos" de [`docs/architecture.md`](docs/architecture.md#base-de-datos): nombres de constraints, tipos y el registro en `apps/api/src/database/migrations/index.ts`.
- DataSource del CLI: `apps/api/src/database/data-source.ts`. Carpeta de migraciones: `apps/api/src/database/migrations/`.
- Comandos, desde la raíz y con la ruta relativa a `apps/api`: `npm run migration:generate -- src/database/migrations/<Nombre>` y `npm run migration:create -- src/database/migrations/<Nombre>`.
- Estilo de las migraciones existentes: tabs, comillas dobles, `name = "<Clase>"` en la clase y cada sentencia en su propio template literal.
- No correr `npm run migration:run`: avisar que la migración está lista y dejar que el usuario la aplique al arrancar la API.
