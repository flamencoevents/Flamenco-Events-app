# Registro comercial del PDF del Panel (borrador, no desplegar solo)

- Aplicar esta revisión junto con las migraciones de claim y seguimiento; los archivos de seguimiento de la propuesta #30 son idénticos y no se aplican dos veces.
- El POST firmado hacia Apps Script usa el mismo UUID de solicitud cuyo permiso se consumió en Edge. Para registrar se requieren ese UUID, el del borrador, el personal, el hash y el total exacto revisado. La ficha comercial se deriva del borrador sellado, no de texto aportado por el callback.
- El callback aún debe autenticar al proveedor nativo con una firma separada, fijar carpeta/usuario de servicio y modo del proyecto, y comprobar en Drive ID, parent único, privacidad, SHA-256 y hora de creación real. Solo entonces invoca `panel_pdf_registry` con credenciales de servidor. Ningún token de servidor se comparte con el navegador o Apps Script.
- `read` no registra. `register` inserta una sola fila nueva, en Pendiente de envío y sin fecha de envío al cliente. La vigencia usa la creación de Drive y 15 días naturales de Madrid. Un segundo borrador, un PDF distinto o una colisión con histórico no se adoptan. Antes de WhatsApp se requiere el recibo exacto y `copyAllowed`, también después de un retraso. El registro no envía mensajes.
- Mantener los modos globales sin cambiar y la ruta sin activar hasta probar extremo a extremo desde el Panel. Sin destinatarios externos, reintentos de WhatsApp o estados antiguos tocados.

Prueba: solo en PostgreSQL desechable y vacío: `psql -v ON_ERROR_STOP=1 -d quote_fixture -f supabase/tests/panel-pdf-registry-isolated.sql`. También se verificó con PGlite 0.3.14 y catálogo/base aislados.
