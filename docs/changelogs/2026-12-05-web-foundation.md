# Base de la aplicación web

**Released:** 2026-12-05

## Summary

Nace `apps/web`, el frontend Angular standalone y zoneless, con sesión, manejo de errores, shell autenticado y un sistema de diseño propio sobre Tailwind y `ng-primitives`. El access token vive solo en memoria y se renueva con la cookie `HttpOnly` de la API, con un único refresh compartido y serializado entre pestañas. La API se sirve desde el mismo origen (`/v1`, con proxy en desarrollo), así que no requiere CORS.

## Highlights

- Login, restauración de sesión al arrancar, guards y páginas 403 y 404.
- Tema oscuro `arqueo-dark`, fuentes autoalojadas y piezas de UI en `shared/ui/`.
- Errores de la API traducidos al español a partir de su `code`.
- Formato `es-CL` con moneda `CLP`.

## Added

- Proyecto Angular en `apps/web`, con `proxy.conf.json` y entorno de tests con Vitest.
- Design tokens y estilos globales; Inter y Space Grotesk con su licencia OFL.
- Piezas `uiButton`, botón de ícono, input, etiqueta y error de campo, eyebrow, alerta, estado vacío y contenedor de toasts sobre `ToastService`.
- Modelos del contrato en `core/models/`, `AuthService`, `authInterceptor`, `errorInterceptor`, `authGuard` y `guestGuard`.
- Shell con topbar, skip link y scroller de página; pantallas de login e inicio con el estado vacío de meses.
- `docs/frontend.md` con las reglas del frontend, incluida la de no nombrar inputs como atributos HTML globales.
- Scripts `dev`, `dev:web`, `build:web` y `test:web` en la raíz, y reglas `angular-eslint` para la web.

## Changed

- `format` y `typecheck` de la raíz cubren también la web.
- `.gitignore` y `.dockerignore` excluyen la caché de Angular.

## Fixed

- El input `title` de `ui-empty-state` y `app-error-page` pasa a `heading`, para no dejar un tooltip nativo sobre el componente.

## Migration

- `npm run dev` levanta API y web juntas; en producción, el servidor de la web debe reenviar `/v1` a la API.

## Files of interest

- `apps/web/src/app/app.config.ts`
- `apps/web/src/app/app.routes.ts`
- `apps/web/src/app/core/services/auth.ts`
- `apps/web/src/app/core/interceptors/error.interceptor.ts`
- `apps/web/src/app/core/utils/error-messages.ts`
- `apps/web/src/app/shared/ui/index.ts`
- `apps/web/src/styles.css`
- `docs/frontend.md`

## Commits

- `18792e7` — build(web): scaffold the angular app
- `27ab214` — build(repo): install the web app as a workspace and add its scripts
- `def9635` — chore(repo): lint the web app with angular-eslint
- `e9683a5` — chore(repo): ignore the angular build cache
- `2e3a44b` — feat(web): self-host inter and space grotesk fonts
- `28b9875` — feat(web): add the arqueo-dark design tokens and global styles
- `2243eea` — feat(web): format with the es-CL locale and clp currency
- `d161e5b` — test(web): add the shared test environment
- `df5689a` — feat(web): add the button and icon button pieces
- `2697aae` — feat(web): add the input, field label and field error pieces
- `7bb8968` — feat(web): add the eyebrow piece
- `2c57232` — feat(web): add the alert piece
- `a2e16cb` — feat(web): add the empty state piece
- `96af298` — feat(web): add the toast service over ng-primitives
- `c0b2d7d` — feat(web): add the toast container and the shared ui barrel
- `5efaa08` — feat(web): add the api contract models
- `0028e6b` — feat(web): map api error codes to spanish messages
- `e6b70b7` — feat(web): keep the session in memory and renew it with the refresh cookie
- `e1c036d` — feat(web): add the auth and error interceptors with a shared refresh
- `91f7e1e` — feat(web): add the auth and guest guards
- `b091b1b` — feat(web): add the page scroller
- `9f9587e` — feat(web): add the skip link
- `d672e1a` — feat(web): add the authenticated shell
- `16c7d23` — feat(web): add the login screen
- `3e5fe7f` — feat(web): add the home page with the months empty state
- `d9e6ef7` — feat(web): add the 403 and 404 pages
- `ce3d2a8` — feat(web): wire the routes, interceptors, locale and session restore
- `5d43168` — docs(web): document the frontend rules
- `57e98bc` — docs(repo): document the web app in the readme and the source of truth
- `b4f149a` — fix(web): rename the title input to heading so it leaves no native tooltip
- `735df17` — docs(web): forbid inputs named like global html attributes
