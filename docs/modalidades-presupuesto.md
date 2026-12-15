# Modalidades del formulario de presupuestos

El formulario guarda en la misma tabla `commercial_document_requests`. Para nuevos presupuestos, la primera línea de `request_notes` es el prefijo `FE_QUOTE_SPEC_V1 ` seguido de un objeto JSON; el resto son notas legibles. Las solicitudes anteriores y los contratos siguen admitidos.

- `mode: bundle`: de uno a tres servicios incluidos. `totalCents` es el único precio total, en céntimos enteros o nulo si está por calcular. Las líneas no llevan precio final propio.
- `mode: alternatives`: dos o tres opciones excluyentes. Cada línea lleva su propio `priceCents` en céntimos enteros y el presupuesto no tiene total combinado (`totalCents: null`). No sumar opciones. Antes de preparar un contrato se deberá registrar cuál eligió el cliente.
- Cada línea conserva orden, etiqueta, código de catálogo cuando aplica y detalle. `details` conserva desplazamiento, hotel, dietas, extras, notas fiscales, facturación y condiciones. Los gastos monetarios se expresan en céntimos enteros; distancias y cantidades son enteros independientes. IVA/IRPF son notas de revisión, no instrucciones para cambiar la modalidad fiscal.
- Los presupuestos de tres servicios y los de alternativas se guardan como borradores sin enlace al remitente anterior. No generan numeración, PDFs ni mensajes. La futura generación debe validar explícitamente la modalidad, preservar la selección de alternativas, y utilizar plantillas aptas para tres entradas, sin volver a depender del texto libre.
- El modo compatible de uno o dos servicios conserva el mensaje histórico, que omite la línea JSON. No se altera el envío existente ni se añade un envío durante el guardado.

Pruebas: `node --test tests/commercial-service-dropdown.test.cjs`.