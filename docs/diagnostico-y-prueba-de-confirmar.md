# Diagnóstico y orden de comprobación del botón Confirmar

## Dónde falla el recorrido publicado

1. **GitHub Pages**: la versión pública del formulario llama a `persistQuoteRequest`. Solo guarda el borrador y no invoca emisión.
2. **Supabase**: el bridge activo v16 atiende el catálogo, no la emisión ni la consulta de confirmación. Las comprobaciones de solo lectura confirman que el modo de prueba sigue activo y que el registro firmado y el permiso protegido de emisión todavía no existen en la base viva.
3. **Apps Script, Canva, Drive y WhatsApp**: la prueba controlada anterior ya demostró que esa combinación puede crear un PDF válido, guardarlo en la carpeta privada y hacer llegar una copia al grupo interno. Fue independiente del botón. No cambiar cuentas, volver a generar esa copia ni deducir que la confirmación web está conectada.

El borrador de interfaz del #48 incorpora el cálculo/desglose publicado, mantiene los borradores cuando no hay emisión habilitada y pide confirmación explícita de importe antes de emitir. El borrador nativo del #8 conserva la ruta de catálogo v62 además de las rutas nuevas. La revisión local de 33 pruebas de interfaz, 4 del puente confirmado y una simulación conjunta UI → Edge → Apps Script con firmas reales pasó. Registro, Canva, Drive y Green se simularon para la prueba conjunta; no confundirlo con una entrega real.

## Condiciones para publicar o ensayar

- No poner simplemente `test_mode=false` ni activar el numerador general. El despliegue en reposo debe conservar el catálogo v62, los estados y el desglose publicados. Aplicar primero la protección de registro y permisos en un entorno controlado, luego la ruta nativa y Edge apagadas, y por último conectar la interfaz. Verificar compatibilidad sobre el proyecto nativo real antes de cualquier despliegue.
- La primera prueba real debe ser una sola solicitud nueva y explícitamente aprobada en el panel para un formato aprobado, no una recuperación del histórico: guitarra solista o dúo, coche, particular con IVA en la reserva. El documento y mensaje son de prueba interna, sin envío a cliente. La posibilidad de autorizar una sola prueba sin cambiar modos globales requiere un permiso acotado por cuenta, UUID, importe, destino y caducidad; los borradores actuales de emisión oficial no conceden por sí solos esa excepción. Mantener el numerador oficial intacto. No habilitar otros formatos por aproximación.
- La comprobación de aceptación es un PDF privado verificable en la carpeta corporativa, un solo registro enlazado y una sola copia en «PRES Y CONT AUTOM». Green aceptado no equivale por sí solo a entrega. Ante respuesta ambigua, consultar estado y diario; no volver a hacer clic, reenviar ni regenerar.
- El aviso de caducidad corre por separado tras registro, solo cuando el presupuesto sigue Enviado. No activarlo para documentos de prueba ni para registros anteriores.
