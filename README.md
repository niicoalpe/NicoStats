# NicoStats — Footbar Personal Analytics

**NicoStats** es una aplicación web progresiva (**PWA**) de analítica personal de rendimiento futbolístico conectada al sensor **Footbar Meteor** mediante su API oficial v2. Combina ingestión resiliente de telemetría, ciencia deportiva aplicada (**Workload** y **ACWR**) y un motor híbrido de análisis con **Gemini** + cálculo determinista en TypeScript.

Incluye un **Modo Demo** completamente funcional y offline respaldado por `localStorage`, lo que permite explorar todas las visualizaciones, filtros, objetivos y comparativas sin necesidad de configurar credenciales de Supabase ni de Footbar.

---

## Aspectos técnicos destacados

### 1. Integración oficial Footbar API v2 vía OAuth 2.0
- Implementada en **Supabase Edge Functions (Deno)** mediante `footbar-auth` y `footbar-sync`.
- Los tokens (`access_token`, `refresh_token`, `expires_at`) se almacenan exclusivamente en el servidor en la tabla `oauth_tokens` con **Row Level Security (RLS)** habilitado y **sin políticas públicas**, accesibles únicamente mediante `service_role`.
- Rotación inmediata y persistencia atómica de los *refresh tokens* de un solo uso de Footbar, con margen preventivo de expiración y reintento automático ante `401 Unauthorized`.

### 2. Pipeline ETL resiliente y no destructivo
- **Extracción paginada:** recorre todas las páginas del historial de sesiones de Footbar.
- **Enriquecimiento por lotes:** consulta `/v2/session/detail/` con concurrencia controlada (`DETAIL_CONCURRENCY`), pausas entre lotes y *backoff* exponencial respetando `Retry-After` ante respuestas `429` y `503`.
- **Upserts no destructivos:** sincroniza por `footbar_session_id` recalculando `workload_score` a partir del `rpe` previo, pero **sin sobrescribir** las anotaciones manuales del jugador (`opponent`, `position`, `is_starter`, `surface`, `goals`, `assists`, `rpe`, `notes`) ni el resultado de `ai_analysis`.

### 3. Análisis híbrido IA + cálculo determinista (`supabase/functions/_shared/gemini.ts`)
- Normaliza las series de telemetría cada 5 minutos (`distance_5min`, `sprints_count_5min`, `balls_played_5min`) extraídas del sensor.
- Utiliza **Gemini** para segmentar de forma semántica las fases reales del partido (*Calentamiento*, *1.ª Parte*, *Descanso*, *2.ª Parte*, *Final*) y generar recomendaciones tácticas y de recuperación contextualizadas con el historial reciente.
- Calcula de forma **100 % determinista en TypeScript** las métricas de juego real (`real_metrics`) y la comparativa 1.ª vs 2.ª parte (`halves_comparison`), evitando depender de la aritmética del LLM y garantizando precisión reproducible.

### 4. Ciencia deportiva y visualización interactiva
- **Carga de trabajo y ACWR:** cálculo del *Workload* por sesión y del ratio **ACWR** (*Acute:Chronic Workload Ratio*) con clasificación de zonas de riesgo de lesión (*Infratrabajo*, *Zona óptima*, *Precaución*, *Alto riesgo*).
- **Evolución temporal:** gráficas interactivas con media móvil construidas con **Recharts** y selector de modo de métricas (*Juego real* vs *Sensor completo*).
- **Comparativa lado a lado:** contraste directo entre cualquier par de sesiones con diferenciales automáticos y desglose por mitades.
- **Objetivos dinámicos:** seguimiento de metas de temporada con progreso calculado en tiempo real.
- **Carta de Jugador estilo FIFA:** cálculo dinámico de atributos y exportación directa a **PNG** mediante `html-to-image` con compresión de imagen en cliente.

---

## Stack tecnológico

| Capa | Tecnologías |
| :--- | :--- |
| **Frontend & PWA** | React 19, Vite, Tailwind CSS v4, React Router, `vite-plugin-pwa` |
| **Visualización & UI** | Recharts, Lucide React, `html-to-image` |
| **Backend & Datos** | Supabase (PostgreSQL, Row Level Security, Edge Functions en Deno) |
| **IA & Telemetría** | Google Gemini API, Footbar API v2 (OAuth 2.0) |

---

## Arquitectura del proyecto

```text
├── public/
│   └── logo.png                  # Icono principal y assets PWA
├── src/
│   ├── components/               # Layout, EvolutionChart, PlayerCardFifa, SessionDetailModal, GoalsManager...
│   ├── data/                     # Datasets de demostración (mockSessions, mockGoals)
│   ├── hooks/                    # useSessions, useGoals (abstracción Supabase / localStorage)
│   ├── lib/                      # Cliente Supabase y utilidades OAuth de Footbar
│   ├── pages/                    # Dashboard, Sessions, Progress, Settings, FootbarCallback
│   └── utils/                    # Motor de métricas deportivas, ACWR y análisis local
└── supabase/
    ├── functions/
    │   ├── _shared/              # cors.ts, footbar.ts, gemini.ts, supabaseAdmin.ts
    │   ├── analyze-session/      # Análisis IA + cálculo determinista bajo demanda
    │   ├── footbar-auth/         # Intercambio OAuth 2.0 authorization_code -> tokens
    │   └── footbar-sync/         # Sincronización ETL paginada + enriquecimiento + auto-análisis
    └── migrations/               # Esquema PostgreSQL (001 a 005)
```

---

## Instalación y puesta en marcha

### Requisitos previos
- Node.js 20+ y npm.
- *(Opcional)* Cuenta de Supabase, credenciales de desarrollador de Footbar y API key de Google Gemini si se desea ejecutar fuera del Modo Demo.

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/<tu-usuario>/NicoStats.git
cd NicoStats
npm install
```

### 2. Ejecutar en Modo Demo (sin backend)

No hace falta crear `.env`. Al iniciar el servidor de desarrollo sin credenciales de Supabase, la aplicación activa automáticamente el **Modo Demo Local** con sesiones y objetivos precargados en `localStorage`:

```bash
npm run dev
```

Abre `http://localhost:5173`.

### 3. Ejecutar conectado a Supabase + Footbar + Gemini

1. Copia `.env.example` a `.env` y completa las variables públicas del frontend:

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-anon-key-publica

# Footbar OAuth 2.0 (públicos para el frontend; el Client Secret va SOLO en Supabase Secrets)
VITE_FOOTBAR_CLIENT_ID=tu-footbar-client-id
VITE_FOOTBAR_REDIRECT_URI=http://localhost:5173/auth/footbar/callback
```

2. Aplica las migraciones SQL de `supabase/migrations/` (`001_footbar_schema.sql` hasta `005_ai_session_analysis.sql`) en tu proyecto de Supabase.

3. Configura los secretos en Supabase Edge Functions:

```bash
supabase secrets set \
  FOOTBAR_CLIENT_ID="tu-client-id" \
  FOOTBAR_CLIENT_SECRET="tu-client-secret" \
  FOOTBAR_REDIRECT_URI="https://tu-dominio.com/auth/footbar/callback" \
  GEMINI_API_KEY="tu-gemini-api-key" \
  ALLOWED_ORIGINS="https://tu-dominio.com,http://localhost:5173"
```

| Secreto | Descripción |
| :--- | :--- |
| `FOOTBAR_CLIENT_ID` | Client ID de tu aplicación OAuth en Footbar. |
| `FOOTBAR_CLIENT_SECRET` | Client Secret de Footbar (exclusivo de servidor). |
| `FOOTBAR_REDIRECT_URI` | URI de callback registrada exactamente igual en Footbar y `.env`. |
| `GEMINI_API_KEY` | Clave de API de Google Gemini para segmentación y análisis IA. |
| `ALLOWED_ORIGINS` | Lista separada por comas de orígenes permitidos para CORS (por defecto `http://localhost:5173,http://127.0.0.1:5173`). |

4. Despliega las Edge Functions:

```bash
supabase functions deploy footbar-auth footbar-sync analyze-session
```

5. Compila para producción:

```bash
npm run build
npm run preview
```

---

## Nota sobre arquitectura y seguridad (*Single-User*)

**NicoStats** está diseñada como una aplicación **single-user** para analítica personal:
- La tabla `oauth_tokens` está protegida con RLS sin políticas públicas y solo se manipula desde las Edge Functions con `service_role`.
- Las políticas RLS actuales de las tablas `sessions` y `goals` (`supabase/migrations/002_rls_policies.sql`) están pensadas para **uso personal/privado** o para demostración en **Modo Demo** sin backend. Para un escenario multiusuario en producción sería necesario incorporar Supabase Auth y filtrar todas las políticas RLS por `auth.uid()`.

---

## Licencia

Este proyecto se distribuye bajo la licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
