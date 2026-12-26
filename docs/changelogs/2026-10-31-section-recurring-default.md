# Secciones recurrentes por defecto

**Released:** 2026-10-31

## Summary

Las secciones ganan el campo `recurringByDefault`, que declara que las filas que se anoten en ellas son por lo general gastos fijos. La preferencia vive en la sección, igual que la parte por defecto, y se copia junto con el resto de sus campos al crear un mes. En esta entrega solo se guarda y se expone; aplicarla al crear una fila llega con las series.

## Highlights

- Crear y editar una sección aceptan `recurringByDefault`, por defecto `false`.
- Las respuestas de secciones incluyen el campo.
- Crear un mes conserva el valor de cada sección copiada.

## Added

- Campo `recurringByDefault` en la entidad `Section`, en `CreateSectionDto` y en `SectionResponse`; `UpdateSectionDto` lo admite.
- Copia del campo en `SectionsService` al crear un mes.
- Tests del DTO, del service y e2e, y documentación Bruno de las requests de secciones.

## Migration

- `AddRecurringByDefaultToSections1798232054744` agrega `sections.recurring_by_default` (`boolean NOT NULL DEFAULT false`). Las secciones existentes quedan en `false`. La API la aplica al arrancar.

## Files of interest

- `src/database/migrations/1798232054744-AddRecurringByDefaultToSections.ts`
- `src/sections/entities/section.entity.ts`
- `src/sections/dto/create-section.dto.ts`
- `src/sections/sections.service.ts`

## Commits

- `0335d84` — feat(database): add recurring_by_default column to sections
- `e6755b5` — feat(sections): add recurringByDefault to sections
- `f2e5746` — test(sections): cover recurringByDefault
- `c430130` — docs(api): document recurringByDefault in the sections requests
