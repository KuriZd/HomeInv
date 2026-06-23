# Database Context — Inventario Doméstico

Este documento describe el contexto de la base de datos usada por el proyecto de inventario doméstico. La base de datos está alojada en **Supabase**, usando **PostgreSQL**.

El objetivo es que cualquier asistente de código o desarrollador entienda la estructura actual de la base de datos antes de crear la API, servicios, consultas o lógica de negocio.

---

## 1. Objetivo del sistema

El sistema sirve para controlar un inventario doméstico.

Debe permitir:

- Registrar productos mediante código de barras.
- Buscar el nombre del producto asociado a un código de barras.
- Guardar productos comprados.
- Controlar cantidades disponibles.
- Saber en qué ubicación de la casa está cada producto.
- Registrar productos consumidos, agotados o rotos.
- Generar una lista de compras automática.
- Mantener historial de movimientos del inventario.

La interfaz todavía no es prioridad. Primero se debe construir una API funcional.

---

## 2. Stack esperado

Base de datos:

- Supabase
- PostgreSQL

Backend esperado:

- Node.js
- TypeScript
- Express o Fastify
- Supabase JS Client
- Zod para validación
- dotenv para variables de entorno

Proveedor externo para códigos de barras:

- Open Food Facts

URL base sugerida:

```txt
https://world.openfoodfacts.org
```

Endpoint sugerido para consultar productos:

```txt
GET https://world.openfoodfacts.org/api/v2/product/{barcode}.json
```

---

## 3. Variables de entorno

El backend debe usar variables de entorno. No se deben escribir llaves directamente en el código.

Variables esperadas:

```env
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
OPENFOODFACTS_BASE_URL=https://world.openfoodfacts.org
PORT=3000
```

Notas importantes:

- `SUPABASE_SERVICE_ROLE_KEY` solo debe usarse en backend.
- Nunca debe exponerse en frontend.
- No usar la service role key en componentes de cliente.
- Si después se construye frontend, se usará otra estrategia con auth/RLS.

---

## 4. Convenciones generales

### Código de barras

El código de barras debe guardarse como texto, no como número.

Correcto:

```sql
barcode text
```

Incorrecto:

```sql
barcode bigint
barcode integer
```

Razón:

- Algunos códigos pueden iniciar con cero.
- Algunos formatos pueden contener caracteres especiales.
- Es un identificador, no una cantidad matemática.

---

## 5. Tablas principales

La base de datos trabaja con estas tablas principales:

```txt
products
locations
inventory_items
inventory_movements
```

---

# 6. Tabla: products

Tabla para guardar el catálogo local de productos.

Un producto representa el artículo identificado por código de barras, por ejemplo:

- Leche Lala 1L
- Jabón Zote
- Arroz Verde Valle 1kg
- Pasta dental Colgate
- Producto manual sin proveedor externo

## Campos esperados

| Campo      | Tipo esperado | Descripción                                        |
| ---------- | ------------- | -------------------------------------------------- |
| id         | uuid          | Identificador único del producto                   |
| barcode    | text          | Código de barras del producto                      |
| name       | text          | Nombre del producto                                |
| brand      | text          | Marca del producto                                 |
| category   | text          | Categoría del producto                             |
| image_url  | text          | URL de imagen del producto                         |
| source     | text          | Origen del dato: manual, openfoodfacts, etc.       |
| raw_data   | jsonb         | Respuesta original o parcial del proveedor externo |
| created_at | timestamptz   | Fecha de creación                                  |
| updated_at | timestamptz   | Fecha de última actualización                      |

## Reglas

- `barcode` debe ser único.
- Si un producto ya existe con ese barcode, no debe duplicarse.
- Si el producto no existe localmente, la API puede buscarlo en Open Food Facts.
- Si Open Food Facts lo encuentra, debe guardarlo localmente.
- Si no lo encuentra, debe permitir captura manual.

## Ejemplo de registro

```json
{
  "id": "uuid",
  "barcode": "7501234567890",
  "name": "Producto ejemplo",
  "brand": "Marca ejemplo",
  "category": "Despensa",
  "image_url": "https://example.com/image.jpg",
  "source": "openfoodfacts",
  "raw_data": {},
  "created_at": "2026-06-23T00:00:00Z",
  "updated_at": "2026-06-23T00:00:00Z"
}
```

---

# 7. Tabla: locations

Tabla para guardar ubicaciones dentro de la casa.

Ejemplos:

- Despensa
- Refrigerador
- Congelador
- Baño
- Cocina
- Bodega
- Cuarto de limpieza

## Campos esperados

| Campo       | Tipo esperado | Descripción                         |
| ----------- | ------------- | ----------------------------------- |
| id          | uuid          | Identificador único de la ubicación |
| name        | text          | Nombre de la ubicación              |
| description | text          | Descripción opcional                |

## Reglas

- `name` debe ser único.
- Si se escanea un producto con una ubicación que no existe, la API puede crearla automáticamente.
- La ubicación puede ser opcional en algunos casos, pero se recomienda guardarla.

## Ejemplo de registro

```json
{
  "id": "uuid",
  "name": "Despensa",
  "description": "Productos secos y de uso general"
}
```

---

# 8. Tabla: inventory_items

Tabla para guardar las existencias reales del inventario.

Esta tabla conecta un producto con una ubicación y una cantidad.

Ejemplo:

```txt
Producto: Arroz Verde Valle 1kg
Ubicación: Despensa
Cantidad: 2
Unidad: pieza
Estado: available
```

## Campos esperados

| Campo           | Tipo esperado | Descripción                                |
| --------------- | ------------- | ------------------------------------------ |
| id              | uuid          | Identificador único del item de inventario |
| product_id      | uuid          | Referencia a products.id                   |
| location_id     | uuid          | Referencia a locations.id                  |
| quantity        | numeric       | Cantidad disponible                        |
| unit            | text          | Unidad: pieza, kg, litros, paquete, etc.   |
| min_quantity    | numeric       | Cantidad mínima deseada                    |
| status          | text          | Estado del producto                        |
| purchase_date   | date          | Fecha de compra                            |
| expiration_date | date          | Fecha de caducidad                         |
| broken_at       | timestamptz   | Fecha en que se marcó como roto            |
| notes           | text          | Notas adicionales                          |
| created_at      | timestamptz   | Fecha de creación                          |
| updated_at      | timestamptz   | Fecha de última actualización              |

## Estados sugeridos

```txt
available
out_of_stock
broken
expired
discarded
```

## Reglas

- `product_id` debe apuntar a un producto existente.
- `location_id` debe apuntar a una ubicación existente.
- `quantity` no debe ser negativa.
- Si `quantity` llega a 0, el estado puede cambiar a `out_of_stock`.
- Si se marca como roto, el estado debe cambiar a `broken` y se debe llenar `broken_at`.
- Si `quantity <= min_quantity`, el producto debe aparecer en la lista de compras.

## Ejemplo de registro

```json
{
  "id": "uuid",
  "product_id": "uuid",
  "location_id": "uuid",
  "quantity": 3,
  "unit": "pieza",
  "min_quantity": 1,
  "status": "available",
  "purchase_date": "2026-06-23",
  "expiration_date": null,
  "broken_at": null,
  "notes": "Compra semanal",
  "created_at": "2026-06-23T00:00:00Z",
  "updated_at": "2026-06-23T00:00:00Z"
}
```

---

# 9. Tabla: inventory_movements

Tabla para guardar historial de movimientos.

Cada vez que se agrega, consume, rompe, ajusta o descarta un producto, se debe crear un movimiento.

## Campos esperados

| Campo             | Tipo esperado | Descripción                        |
| ----------------- | ------------- | ---------------------------------- |
| id                | uuid          | Identificador único del movimiento |
| product_id        | uuid          | Referencia a products.id           |
| inventory_item_id | uuid          | Referencia a inventory_items.id    |
| movement_type     | text          | Tipo de movimiento                 |
| quantity          | numeric       | Cantidad involucrada               |
| note              | text          | Nota opcional                      |
| created_at        | timestamptz   | Fecha del movimiento               |

## Tipos de movimiento sugeridos

```txt
add
purchase
consume
adjust
broken
expired
discarded
manual_update
```

## Reglas

- Cada cambio importante del inventario debe generar un movimiento.
- Si se consume producto, registrar `consume`.
- Si se escanea/agrega producto, registrar `add` o `purchase`.
- Si se cambia cantidad manualmente, registrar `adjust`.
- Si se marca como roto, registrar `broken`.

## Ejemplo de registro

```json
{
  "id": "uuid",
  "product_id": "uuid",
  "inventory_item_id": "uuid",
  "movement_type": "consume",
  "quantity": 1,
  "note": "Usado para comida",
  "created_at": "2026-06-23T00:00:00Z"
}
```

---

# 10. Relaciones entre tablas

Relaciones principales:

```txt
products.id → inventory_items.product_id
locations.id → inventory_items.location_id
products.id → inventory_movements.product_id
inventory_items.id → inventory_movements.inventory_item_id
```

Explicación:

- Un producto puede existir en varias ubicaciones.
- Una ubicación puede tener varios productos.
- Un producto puede tener muchos movimientos.
- Un item de inventario puede tener muchos movimientos.

Ejemplo:

```txt
products
  ↓
inventory_items
  ↓
inventory_movements

locations
  ↓
inventory_items
```

---

# 11. Flujo principal: escanear producto

Endpoint sugerido:

```txt
POST /inventory/scan
```

Body esperado:

```json
{
  "barcode": "7501234567890",
  "quantity": 1,
  "unit": "pieza",
  "location": "Despensa",
  "min_quantity": 1,
  "expiration_date": null,
  "notes": ""
}
```

Flujo esperado:

1. Recibir código de barras.
2. Buscar producto en `products` por `barcode`.
3. Si existe, usar ese producto.
4. Si no existe, consultar Open Food Facts.
5. Si Open Food Facts lo encuentra, guardarlo en `products`.
6. Si no lo encuentra, devolver respuesta indicando que debe capturarse manualmente.
7. Buscar ubicación en `locations`.
8. Si no existe, crear ubicación.
9. Buscar si ya existe un `inventory_item` con el mismo `product_id` y `location_id`.
10. Si existe, aumentar `quantity`.
11. Si no existe, crear nuevo `inventory_item`.
12. Registrar movimiento en `inventory_movements`.
13. Devolver producto e inventario actualizado.

---

# 12. Flujo: buscar producto por código de barras

Endpoint sugerido:

```txt
GET /products/barcode/:barcode
```

Flujo esperado:

1. Buscar en tabla `products`.
2. Si existe, devolver producto local.
3. Si no existe, buscar en Open Food Facts.
4. Si Open Food Facts encuentra el producto, guardarlo localmente y devolverlo.
5. Si no lo encuentra, devolver:

```json
{
  "found": false,
  "message": "Producto no encontrado. Se requiere captura manual.",
  "barcode": "7501234567890"
}
```

---

# 13. Flujo: crear producto manual

Endpoint sugerido:

```txt
POST /products
```

Body esperado:

```json
{
  "barcode": "7501234567890",
  "name": "Producto manual",
  "brand": "Marca",
  "category": "Despensa",
  "image_url": null
}
```

Reglas:

- Validar que `barcode` y `name` existan.
- Evitar duplicados por `barcode`.
- Guardar `source = manual`.
- Devolver producto creado.

---

# 14. Flujo: consumir producto

Endpoint sugerido:

```txt
POST /inventory/:id/consume
```

Body esperado:

```json
{
  "quantity": 1,
  "note": "Usado en comida"
}
```

Reglas:

- Buscar item por `id`.
- Validar que exista.
- Restar cantidad.
- No permitir cantidad negativa.
- Si la cantidad llega a 0, cambiar `status` a `out_of_stock`.
- Registrar movimiento `consume`.
- Devolver item actualizado.

---

# 15. Flujo: marcar producto como roto

Endpoint sugerido:

```txt
POST /inventory/:id/broken
```

Body esperado:

```json
{
  "note": "Se rompió el envase"
}
```

Reglas:

- Buscar item por `id`.
- Cambiar `status` a `broken`.
- Guardar fecha en `broken_at`.
- Registrar movimiento `broken`.
- Devolver item actualizado.

---

# 16. Flujo: lista de compras

Endpoint sugerido:

```txt
GET /shopping-list
```

Debe devolver productos donde:

```txt
quantity <= min_quantity
```

O donde:

```txt
status = out_of_stock
```

Respuesta sugerida:

```json
[
  {
    "product_name": "Leche",
    "brand": "Marca",
    "barcode": "7501234567890",
    "current_quantity": 0,
    "min_quantity": 1,
    "suggested_quantity": 1,
    "unit": "pieza",
    "location": "Refrigerador"
  }
]
```

---

# 17. Endpoints sugeridos para la API

## Salud

```txt
GET /health
```

## Productos

```txt
GET /products/barcode/:barcode
POST /products
GET /products
```

## Inventario

```txt
POST /inventory/scan
GET /inventory
GET /inventory/:id
PATCH /inventory/:id
POST /inventory/:id/consume
POST /inventory/:id/broken
GET /inventory/:id/movements
```

## Ubicaciones

```txt
GET /locations
POST /locations
```

## Lista de compras

```txt
GET /shopping-list
```

---

# 18. Consultas esperadas

## Obtener inventario completo

Debe traer información combinada de:

- inventory_items
- products
- locations

Información deseada:

```txt
inventory_items.id
products.name
products.brand
products.barcode
products.category
products.image_url
inventory_items.quantity
inventory_items.unit
inventory_items.min_quantity
inventory_items.status
inventory_items.expiration_date
inventory_items.notes
locations.name
```

## Filtros sugeridos

```txt
GET /inventory?location=Despensa
GET /inventory?status=available
GET /inventory?lowStock=true
GET /inventory?barcode=7501234567890
```

---

# 19. Comportamiento esperado al usar Supabase

Usar el cliente de Supabase en backend:

```ts
import { createClient } from "@supabase/supabase-js";
```

La conexión debe centralizarse en un archivo similar a:

```txt
src/config/supabase.ts
```

No crear clientes de Supabase repetidos en cada archivo.

---

# 20. Reglas para Claude Code

Antes de modificar el proyecto, considerar estas reglas:

1. No crear interfaz todavía.
2. No borrar tablas existentes.
3. No modificar destructivamente la base de datos.
4. No aplicar migraciones automáticamente sin confirmación.
5. Si detectas que faltan columnas o tablas, crear un archivo llamado:

```txt
schema_additions.sql
```

6. El archivo `schema_additions.sql` debe contener solo sugerencias SQL.
7. El backend debe asumir que la base ya existe en Supabase.
8. Validar inputs con Zod.
9. Manejar errores de forma limpia.
10. Mantener el proyecto organizado por módulos.
11. No exponer llaves privadas.
12. No guardar la service role key en frontend.
13. No asumir que todos los códigos de barras existirán en Open Food Facts.
14. Permitir captura manual de productos no encontrados.
15. Registrar movimientos cada vez que cambie el inventario.

---

# 21. Respuestas JSON sugeridas

## Respuesta exitosa

```json
{
  "success": true,
  "data": {}
}
```

## Respuesta con error

```json
{
  "success": false,
  "error": {
    "message": "Mensaje claro del error",
    "code": "ERROR_CODE"
  }
}
```

## Producto no encontrado por barcode

```json
{
  "success": false,
  "found": false,
  "barcode": "7501234567890",
  "message": "Producto no encontrado. Captura manual requerida."
}
```

---

# 22. Prioridad de desarrollo

Construir primero estos endpoints:

```txt
GET /health
GET /products/barcode/:barcode
POST /products
POST /inventory/scan
GET /inventory
GET /shopping-list
```

Después agregar:

```txt
POST /inventory/:id/consume
POST /inventory/:id/broken
PATCH /inventory/:id
GET /inventory/:id/movements
GET /locations
POST /locations
```

---

# 23. Resultado esperado

Al final, el backend debe poder hacer este flujo desde Postman o Thunder Client:

1. Probar API:

```txt
GET /health
```

2. Escanear producto:

```txt
POST /inventory/scan
```

3. Si el código existe, guardar producto e inventario.

4. Si el código no existe, responder que se requiere captura manual.

5. Crear producto manual:

```txt
POST /products
```

6. Volver a escanear el producto.

7. Consultar inventario:

```txt
GET /inventory
```

8. Consultar lista de compras:

```txt
GET /shopping-list
```

---

# 24. Notas de diseño para futuro

Más adelante se puede construir una interfaz con:

- React
- Next.js
- Tailwind CSS
- Shadcn UI
- Scanner de código de barras con cámara
- Dashboard de inventario
- Alertas de caducidad
- Lista de compras
- Historial de movimientos
- Edición manual de productos

Pero por ahora el objetivo principal es tener una API funcional y estable.
