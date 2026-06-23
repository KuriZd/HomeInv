# Inventario Casa

App de inventario doméstico **multi-usuario** con escaneo de código de barras.

- **Backend**: Node.js + TypeScript + Fastify + Supabase + Zod (Open Food Facts para lookup).
- **Frontend**: Next.js 14 (App Router) + Tailwind + `@supabase/ssr` + ZXing (cámara).
- **Auth**: Supabase Auth (email/password) + JWT.
- **Aislamiento**: Row Level Security (RLS) — cada usuario ve solo sus propios datos.

---

## 1. Arquitectura

```
┌──────────────┐    JWT (Bearer)     ┌──────────────┐    JWT-scoped     ┌──────────────┐
│  Next.js UI  │ ──────────────────► │  Fastify API │ ────────────────► │   Supabase   │
│  (web/)      │                     │  (src/)      │                   │ (Postgres+RLS)│
└──────────────┘                     └──────────────┘                   └──────────────┘
     ▲                                       │
     │ session cookies                       │ service-role solo para verificar JWT
     │ (@supabase/ssr)                       │ (`supabase.auth.getUser(token)`)
     └───────────────────────────────────────┘
```

- El cliente Supabase del **frontend** usa la `anon key` (segura para exponer).
- El **backend** verifica el JWT con la `service role key` (privada, solo servidor) y luego crea un cliente Supabase **scoped al usuario** que pasa el JWT como `Authorization`. Las políticas RLS hacen el resto.
- Las inserciones usan `default auth.uid()` a nivel DB, así que el backend no inyecta `user_id`.

---

## 2. Requisitos

- Node.js 18+
- Proyecto Supabase con:
  - Auth habilitado (email + password).
  - Tablas `products`, `locations`, `inventory_items`, `inventory_movements` con columnas `user_id` y políticas RLS (ver `schema_additions.sql`).

---

## 3. Setup de la base de datos

1. Abre el SQL editor de Supabase.
2. Pega y ejecuta el contenido de `schema_additions.sql`.
3. Verifica que `auth.users` exista y que las 4 tablas tengan RLS habilitado.

El script es **aditivo e idempotente**: solo añade columnas, índices y políticas que falten. Elimina **únicamente** los `unique(barcode)` y `unique(name)` globales antiguos para reemplazarlos por `unique(user_id, barcode)` y `unique(user_id, name)`.

---

## 4. Backend (`/`)

### Variables de entorno

`.env` en la raíz (ver `.env.example`):

| Variable | Descripción |
|---|---|
| `PORT` | Puerto del backend (default `3000`) |
| `HOST` | Host bind (default `0.0.0.0`) |
| `NODE_ENV` | `development` / `production` |
| `SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **Service role** (solo servidor — nunca exponer) |
| `SUPABASE_ANON_KEY` | Anon key (necesaria para crear clientes JWT-scoped) |
| `OPENFOODFACTS_BASE_URL` | `https://world.openfoodfacts.org` |
| `CORS_ORIGIN` | Origen del frontend (ej. `http://localhost:3001`) |

### Comandos

```bash
npm install
cp .env.example .env   # rellena con tus credenciales
npm run dev            # tsx watch en :3000
npm run build          # compila a dist/
npm start              # ejecuta dist/server.js
npm run typecheck
```

### Autenticación

Todos los endpoints (excepto `/health`) requieren:

```
Authorization: Bearer <jwt>
```

El JWT lo obtiene el cliente tras `supabase.auth.signInWithPassword`. El middleware de auth (`src/middleware/auth.ts`) lo valida y adjunta `req.user` y `req.supabase` (cliente Supabase JWT-scoped) a la request.

### Endpoints

Todos devuelven el envelope:

```json
{ "success": true,  "data": ..., "error": null, "meta": { ... } }
{ "success": false, "data": null, "error": { "message": "...", "code": "...", "details": {...} } }
```

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/health` | Salud (público) |
| GET | `/products` | Lista productos (filtros: `search`, `barcode`, `limit`, `offset`) |
| GET | `/products/barcode/:barcode` | Busca local → OFF → guarda |
| POST | `/products` | Crea producto manual |
| GET | `/locations` | Lista ubicaciones |
| POST | `/locations` | Crea/reutiliza ubicación |
| POST | `/inventory/scan` | Escanea/agrega al inventario |
| GET | `/inventory` | Lista (filtros: `location`, `status`, `lowStock`, `barcode`, `search`) |
| GET | `/inventory/:id` | Detalle |
| POST | `/inventory/:id/consume` | Consume cantidad (bloqueado si `broken/expired/discarded`) |
| POST | `/inventory/:id/broken` | Marca como roto |
| PATCH | `/inventory/:id` | Ajusta cantidad / ubicación / estado / etc. |
| GET | `/inventory/:id/movements` | Historial inmutable de movimientos |
| GET | `/shopping-list` | Items con `quantity <= min_quantity` o `out_of_stock` |

`movement_type` válidos: `add`, `purchase`, `consume`, `adjust`, `broken`, `expired`, `discarded`, `manual_update`.
`status` válidos: `available`, `out_of_stock`, `broken`, `expired`, `discarded`.

---

## 5. Frontend (`web/`)

### Variables de entorno

`web/.env.local` (ver `web/.env.example`):

| Variable | Descripción |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key (segura de exponer) |
| `NEXT_PUBLIC_API_URL` | URL del backend (ej. `http://localhost:3000`) |

### Comandos

```bash
cd web
npm install
cp .env.example .env.local
npm run dev            # next dev en :3001
npm run build
npm start
npm run typecheck
```

### Páginas

- `/login`, `/signup` — Auth con email/password.
- `/` — Inventario con filtros (status, ubicación, lowStock, búsqueda).
- `/inventory/[id]` — Detalle (consumir / romper / editar / historial).
- `/scan` — Escaneo por cámara (ZXing) o entrada manual.
- `/shopping-list` — Items a reponer.
- `/locations` — Gestión de ubicaciones.

El middleware (`web/middleware.ts`) redirige a `/login` si no hay sesión y a `/` si ya estás autenticado.

---

## 6. Flujo de prueba end-to-end

1. Ejecuta `schema_additions.sql` en Supabase.
2. Levanta backend: `npm run dev` (puerto 3000).
3. Levanta frontend: `cd web && npm run dev` (puerto 3001).
4. Abre `http://localhost:3001/signup`, crea cuenta, confirma email si está activado.
5. Login → `/scan` → captura un barcode (o tipéalo) → completa el form → guarda.
6. `/` → verifica que aparezca el item.
7. Entra al detalle → consume, edita, marca como roto.
8. `/shopping-list` → debería listarse cuando `quantity <= min_quantity`.
9. Crea una segunda cuenta en otro navegador / incógnito → verifica que **no ve** los items de la primera (RLS funciona).

---

## 7. Estructura del proyecto

```
inventario casa/
├─ src/                       Backend (Fastify)
│  ├─ app.ts                  app + CORS + error handler + auth gate
│  ├─ server.ts               bootstrap
│  ├─ config/
│  │  ├─ env.ts               Zod schema de variables
│  │  └─ supabase.ts          supabaseAdmin + getUserSupabaseClient(token)
│  ├─ middleware/
│  │  └─ auth.ts              preHandler que valida JWT
│  ├─ types/fastify.d.ts      augmenta FastifyRequest con user/supabase
│  ├─ utils/                  errors + envelope
│  └─ modules/
│     ├─ barcode/             Open Food Facts
│     ├─ products/            routes/service/schemas
│     ├─ locations/           routes/service
│     └─ inventory/           routes/service/schemas
├─ web/                       Frontend (Next.js 14)
│  ├─ app/                    App Router (pages)
│  ├─ components/             nav, status-badge, barcode-scanner
│  ├─ lib/                    api fetch wrapper, supabase clients, types
│  └─ middleware.ts           auth gate
├─ schema_additions.sql       SQL aditivo idempotente
├─ database-context.md        Contrato de la DB (fuente de verdad)
└─ .env.example               Variables del backend
```

---

## 8. Seguridad

- `SUPABASE_SERVICE_ROLE_KEY` **nunca** en el frontend. Solo en `.env` del backend.
- `.env` y `web/.env.local` están en `.gitignore`.
- Las políticas RLS son la última línea de defensa: aun si el backend tuviera un bug, Postgres rechaza accesos cruzados.
- Los movimientos son **append-only** (no hay políticas de UPDATE/DELETE).
- `CORS_ORIGIN` debe limitarse al dominio del frontend en producción.
- Los inputs se validan con Zod antes de tocar la DB.
