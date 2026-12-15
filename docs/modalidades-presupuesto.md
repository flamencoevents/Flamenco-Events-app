# Modalidades del formulario de presupuestos

El formulario guarda en la misma tabla `commercial_document_requests`. Para nuevos presupuestos, la primera línea de `request_notes` es el prefijo `FE_QUOTE_SPEC_V1 ` seguido de un objeto JSON; el resto son notas legibles. Las solicitudes anteriores y los contratos siguen admitidos.

- `mode: bundle`: de uno a tres servicios incluidos. `totalCents` es el único precio total, en céntimos enteros o nulo si está por calcular. Las líneas no llevan precio final propio.
- `mode: alternatives`: dos o tres opciones excluyentes. Cada línea lleva su propio `priceCents` en céntimos enteros y el presupuesto no tiene total combinado (`totalCents: null`). No sumar opciones. Antes de preparar un contrato se deberá registrar cuál eligió el cliente.
- Cada línea conserva orden, etiqueta, código de catálogo cuando aplica y detalle. `details` conserva desplazamiento, hotel, dietas, extras, notas fiscales, facturación y condiciones. Los gastos monetarios se expresan en céntimos enteros; distancias y cantidades son enteros independientes. IVA/IRPF son notas de revisión, no instrucciones para cambiar la modalidad fiscal.
- Los presupuestos de tres servicios y los de alternativas se guardan como borradores sin enlace al remitente anterior. No generan numeración, PDFs ni mensajes. La futura generación debe validar explícitamente la modalidad, preservar la selección de alternativas, y utilizar plantillas aptas para tres entradas, sin volver a depender del texto libre.
- El modo compatible de uno o dos servicios conserva el mensaje histórico, que omite la línea JSON. No se altera el envío existente ni se añade un envío durante el guardado.

Pruebas: `node --test tests/commercial-service-dropdown.test.cjs`.

## Asistente por pasos

- El asistente escribe la misma especificación con `plan`: modalidad de transporte, orígenes y datos por coche, aeropuertos y fechas de ida/vuelta, viajeros, alojamiento y recuentos orientativos de artistas por línea. Estos borradores no se reenvían al sistema anterior, incluso si solo contienen un servicio.
- Para un paquete, la suma de las formaciones es orientativa y se debe deduplicar antes del contrato. Para opciones, calcular por separado. El menú contractual debe usar la formación real confirmada y, en alternativas, solo la opción elegida.
- El combustible es una estimación por vehículo: ida y vuelta a partir de km de ida, L/100 km y €/L. Se permite dejar incompletos los datos no confirmados, sin convertirlos en coste cero. El formulario no obtiene rutas o precios de combustible automáticamente. Enlaza Google Maps para consultar km y el [Geoportal oficial](https://geoportalgasolineras.es/geoportal-instalaciones/) para comparar combustible.
- Los aeropuertos se identifican con códigos IATA de la [red de Aena](https://www.aena.es/es/pasajeros/nuestros-aeropuertos.html). El botón para el agente prepara una consulta sin datos de contacto ni del cliente. El importe de vuelo es el total de ida y vuelta para todos los viajeros de la segunda opción comparable más barata, comprobada externamente. No se inventa una tarifa si no hay resultados. No se reserva ni consulta automáticamente desde el portal.
- Dejar el precio final de una opción sin calcular no impide guardar el borrador. Impide considerarlo listo para emitir hasta revisar todas las opciones.

## Modalidad fiscal del borrador

`billing.mode` utiliza la nomenclatura ya existente: `individual_full_invoice` para pago íntegro en efectivo con IVA sujeto a revisión, `individual_reservation` para reserva con IVA y revisión del resto, y `business_full_invoice` para factura del 100 %. En empresa se guarda el 15 % como tipo profesional orientativo, no como una retención aplicada. Revisar la procedencia y la base antes de emitir. El indicador de efectivo advierte al alcanzar 1.000 € en el total de una operación/alternativa o si se desconoce el importe; no autoriza cobros. El borrador no emite, cobra, altera IVA/IRPF ni activa el circuito anterior.

Fuentes: [límite general de efectivo](https://sede.agenciatributaria.gob.es/Sede/colaborar-agencia-tributaria/denuncias/denuncia-pagos-efectivo.html), [retenciones profesionales](https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/folleto-actividades-economicas/7-otras-obligaciones-fiscales-retenciones.html) y [devengo de IVA en servicios y anticipos](https://sede.agenciatributaria.gob.es/Sede/iva/calculo-iva-repercutido-clientes/que-momento-tengo-que-repercutir-iva.html).


## Producto y subproducto

Cada servicio u opción elige primero la familia y después un subproducto del catálogo FE3. El borrador conserva `productFamily` y `code` (por ejemplo `2` y `2.1`), además de la etiqueta, los detalles y el precio final. El código de la línea, y nunca el de su familia, se usa para consultar el precio base privado en el resumen. No se publica el tarifario. Si la consulta firmada no devuelve un precio, se muestra pendiente en lugar de sustituirlo por otra tarifa. El precio base no activa la numeración, una reserva ni el envío del presupuesto.