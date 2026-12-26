# Documentación del backend y de las reglas de negocio

**Released:** 2026-08-19

## Summary

Se escribieron dos documentos con dueños distintos: `docs/architecture.md` explica cómo se escribe el backend y por qué, y `docs/business-rules.md` recoge los hechos del negocio que el código implementa. La separación evita repetir en los documentos lo que ya se lee en el código, en `package.json` o en la colección de `docs/api/`.

## Highlights

- Convenciones de módulos, capas, API HTTP, errores, validación, permisos, base de datos, configuración y tests.
- Reglas de negocio sobre cuentas, moneda y hora, meses, secciones, montos y resumen del mes.

## Added

- `docs/architecture.md`.
- `docs/business-rules.md`.

## Files of interest

- `docs/architecture.md`
- `docs/business-rules.md`

## Commits

- `bb7c9ce` — docs(architecture): document how the backend code is written
- `096de39` — docs(business-rules): document the business rules behind the code
