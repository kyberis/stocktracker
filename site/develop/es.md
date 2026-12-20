# Guía para desarrolladores

Esta página es para quien quiera ejecutar, cambiar o ampliar trefolio. Explica cómo está organizado el código, cómo instalarlo todo con un solo comando, con qué proveedores funciona y qué herramientas trae: IA con tus propios modelos, servidores MCP, feature flags, tests A/B, analítica, un panel de administración y el firmware de dos dispositivos de escritorio.

Si solo quieres usar trefolio, la [guía de instalación](/es/guide/) es más corta.

## Qué hay en el proyecto {#architecture}

trefolio es un conjunto de apps pequeñas que funcionan solas y mejor juntas. Todas son de código abierto.

| Proyecto | Qué hace | Tecnología | Repositorio |
|---|---|---|---|
| **trefolio** (con el analista de IA **Warren**) | Seguimiento de cartera: posiciones en varias monedas, importación desde 14 brokers, dividendos, informes fiscales, screener, alertas, análisis con IA | Next.js 14 (App Router), TypeScript, SQLite / Turso (libSQL) | [kyberis/stocktracker](https://github.com/kyberis/stocktracker) |
| **Clara** | Asistente de finanzas personales: presupuesto mensual, ingresos, gastos, ahorro | Next.js, Prisma, PostgreSQL | [kyberis/etracker](https://github.com/kyberis/etracker) |
| **Will** | Asistente de notas y recordatorios, también por voz | Next.js, Prisma, PostgreSQL | [kyberis/notetaker](https://github.com/kyberis/notetaker) |
| **Cuentas unificadas** | Un solo inicio de sesión y un solo token de acceso para todas las apps (OpenID Connect) | Next.js, SQLite | [kyberis/trefolio-accounts](https://github.com/kyberis/trefolio-accounts) |
| **agent-os** | El motor de IA que comparten las apps: elección de modelo, herramientas, cuotas | TypeScript, sin dependencias en ejecución | [kyberis/agent-os](https://github.com/kyberis/agent-os) |
| **trefolio Leaf** | Firmware de una pantalla AMOLED de escritorio que muestra tu cartera | C++, PlatformIO, LVGL | [`lilygo-t4s3/`](https://github.com/kyberis/stocktracker/tree/main/lilygo-t4s3) en el repositorio principal |
| **Crypto Wallet Leaf** | Firmware de una pantalla de escritorio que muestra tus wallets cripto, más un configurador por USB | C++, PlatformIO, LVGL | [kyberis/cryptotracker](https://github.com/kyberis/cryptotracker) |

Clara, Will y las cuentas unificadas están dentro del repositorio principal como submódulos de git en `external/`, así que con un solo clone tienes todo.

Dentro del repositorio principal:

```text
src/app/          páginas y rutas de la API (src/app/api/cron/* son las tareas programadas)
src/lib/          lógica: db/, ai/, broker-parsers/, api-providers/, mcp/, auth/
src/locales/      textos de la interfaz en 35 idiomas
scripts/          asistente de instalación, migraciones, scripts de mantenimiento
lilygo-t4s3/      firmware de trefolio Leaf y su simulador de escritorio
site/             esta web (estática, se compila aparte)
knowledge/        notas de diseño y una especificación por funcionalidad: empieza aquí antes de un cambio grande
external/         Clara, Will y cuentas unificadas (submódulos de git)
```

Algunas reglas valen en todo el código: el dinero se guarda en euros y solo se convierte al mostrarlo; los datos que vienen de fuera (proveedores, ficheros CSV) se validan con Zod al entrar; todo lo experimental va detrás de un feature flag.

## Instalar con el asistente {#install}

Necesitas **git** y **Node.js** (22 para ejecutar las apps directamente; con Docker basta cualquier versión desde la 18 para el asistente). Se recomienda **Docker Desktop**.

```bash
git clone https://github.com/kyberis/stocktracker.git
cd stocktracker
./setup.sh
```

En Windows, ejecuta `node scripts/setup.mjs` en lugar de `./setup.sh`.

El asistente hace una pregunta cada vez y explica cada una:

0. **Docker o directo.** Con Docker, cada app corre en su propio contenedor (mira [Docker](#docker) más abajo). Directo, las apps corren en tu ordenador con Node.js, que es mejor para modificar el código.
1. **Tu cuenta de administrador**: nombre, email y contraseña. El administrador puede usar todas las funciones sin límites.
2. **Cartera de ejemplo**: cargar una cartera de demostración o empezar vacío.
3. **Base de datos**: un fichero SQLite local (por defecto, no hay que configurar nada) o una base de datos Turso en la nube.
4. **IA**: Vercel AI Gateway, OpenAI, Ollama, LM Studio, OpenRouter, cualquier otro servidor compatible con OpenAI, o sin IA.
5. **Datos de mercado**: Yahoo Finance funciona sin clave. Puedes añadir claves de Alpha Vantage, Financial Modeling Prep y Finnhub ahora o más tarde.
6. **Email**: sin email o con Resend.
7. **Sincronización con brokers**: claves de SnapTrade, si las tienes.
8. **¿Clara?** y después **¿Will?**: instalar también los asistentes de finanzas y de notas. Necesitan PostgreSQL: con Docker viene en su propio contenedor; en la instalación directa, el asistente puede arrancar uno con Docker o usar una base de datos que le indiques.

Después hace el trabajo por ti:

- escribe `.env.local` (y `external/etracker/.env`, `external/notetaker/.env`) con secretos aleatorios nuevos, y guarda una copia con fecha de cualquier fichero que sustituya;
- instala las dependencias;
- **crea la base de datos desde cero** (`npm run db:migrate`) y tu cuenta de administrador (`npm run db:create-admin`);
- para Clara y Will, crea sus bases de datos y la misma cuenta de administrador;
- lo arranca todo.

| App | Dirección |
|---|---|
| trefolio | http://localhost:3010 |
| Clara | http://localhost:3001 |
| Will | http://localhost:3200 |
| PostgreSQL (Docker) | localhost:54329 |

Puedes volver a ejecutar `./setup.sh` cuando quieras para cambiar las respuestas. Guarda una copia de tu `.env.local` actual y reutiliza sus secretos, así las sesiones abiertas siguen siendo válidas.

**Opciones:**

| Comando | Qué hace |
|---|---|
| `./setup.sh --docker` / `--native` | Se salta la primera pregunta: en Docker, o directamente con Node.js |
| `./setup.sh --no-start` | Configura y crea las bases de datos, pero no arranca las apps |
| `./setup.sh --reset-db` | Solo instalación directa: borra la base de datos SQLite local y crea una vacía. Se pierden tus datos |
| `./setup.sh --yes` | Sin preguntas: toma las respuestas de variables de entorno `SETUP_*`, para scripts y CI. `./setup.sh --help` las lista |
| `npm run dev:selfhost` | Arranca trefolio, Clara y Will juntos más adelante |

### Docker {#docker}

`docker-compose.yml`, en la raíz, define cuatro servicios que se construyen desde el código en tu ordenador:

| Servicio | Imagen | Puerto | Datos |
|---|---|---|---|
| `trefolio` | `Dockerfile` | 3010 (abierto a tu red, para que llegue un Leaf) | SQLite en el volumen `trefolio-data` |
| `clara` (perfil `clara`) | `docker/clara.Dockerfile`, desde `external/etracker` | 127.0.0.1:3001 | PostgreSQL |
| `will` (perfil `will`) | `docker/will.Dockerfile`, desde `external/notetaker` | 127.0.0.1:3200 | PostgreSQL |
| `postgres` (con Clara o Will) | `postgres:16-alpine` | no publicado | volumen `postgres-data` |

Las apps corren como builds de producción (`next start`). Cada una pone al día el esquema de su base de datos al arrancar, así que actualizar es `git pull && git submodule update && docker compose up -d --build`.

La configuración son los mismos ficheros que en la instalación directa: `.env.local` para trefolio y `external/*/.env` para Clara y Will, que llegan a los contenedores con `env_file`. El asistente los escribe con direcciones de Docker: las apps se hablan por nombre de servicio (`http://clara:3001`) y llegan a un servidor de IA de tu ordenador por `host.docker.internal` (por ejemplo `http://host.docker.internal:11434/v1` para Ollama). Un fichero `.env` junto a `docker-compose.yml` indica las apps opcionales en `COMPOSE_PROFILES` y la dirección de Clara que abre tu navegador.

| Comando | Qué hace |
|---|---|
| `docker compose up -d` | Arranca todo |
| `docker compose down` | Para (los datos se conservan) |
| `docker compose logs -f trefolio` | Sigue el log de una app |
| `docker compose up -d --build` | Reconstruye tras cambiar `.env.local` o el código |
| `docker compose exec trefolio sh` | Abre una terminal dentro del contenedor de trefolio |
| `docker compose down -v` | Para y **borra todos los datos** |

**Sin el asistente:** copia `.env.local.example` a `.env.local`, rellénalo y ejecuta `npm install`, `npm run db:migrate`, `ADMIN_EMAIL=tu@ejemplo.com ADMIN_PASSWORD=… npm run db:create-admin` y `npm run dev`. Todas las variables están explicadas en [`.env.local.example`](https://github.com/kyberis/stocktracker/blob/main/.env.local.example).

> **Sin contraseña por defecto.** Una instalación hecha con el asistente pone `DISABLE_DEFAULT_ADMIN=true`, así que nunca se crea la antigua cuenta `admin` / `admin`.

## Usa tus propios modelos de IA {#ai}

Todas las funciones de IA (el chat de Warren, la importación desde PDF y fotos, los resúmenes, Clara y Will) pasan por una misma configuración. Puedes usar Vercel AI Gateway o cualquier servidor que hable la API de OpenAI: la propia OpenAI, OpenRouter, o modelos en tu ordenador con Ollama o LM Studio.

```bash
# Vercel AI Gateway (por defecto). En Vercel no hace falta clave; en tu ordenador:
AI_GATEWAY_API_KEY=...

# Cualquier servidor compatible con OpenAI:
AI_PROVIDER=openai-compatible
AI_BASE_URL=http://localhost:11434/v1   # Ollama. LM Studio: http://localhost:1234/v1
AI_API_KEY=                             # vacío para servidores locales
AI_MODEL=qwen3:14b                      # opcional: usar este modelo para todo
```

| Proveedor | `AI_BASE_URL` | Clave |
|---|---|---|
| Ollama | `http://localhost:11434/v1` | no |
| LM Studio | `http://localhost:1234/v1` | no |
| OpenAI | `https://api.openai.com/v1` | sí |
| OpenRouter | `https://openrouter.ai/api/v1` | sí |

Conviene saber:

- Elige un modelo que soporte **llamadas a herramientas** (tool calling). Warren usa herramientas para leer tu cartera.
- Sin `AI_MODEL`, cada función pide su modelo habitual (por ejemplo `openai/gpt-4o-mini`). OpenAI y OpenRouter entienden esos nombres; los servidores locales necesitan `AI_MODEL`.
- La voz (de voz a texto y de texto a voz) necesita un servidor con endpoints `/audio`, como OpenAI. Siempre usa el modelo de audio, no `AI_MODEL`.
- Las mismas cuatro variables sirven en trefolio, Clara y Will. El código compartido está en [agent-os](https://github.com/kyberis/agent-os) (`resolveLlmEndpoint`).

## Proveedores de datos {#providers}

**Datos de mercado.** trefolio usa **Yahoo Finance** por defecto para precios de acciones, ETF y fondos, históricos y tipos de cambio. Es gratis y no necesita clave. Si quieres más, estos ya están integrados y solo tienes que añadir una clave:

| Proveedor | Qué añade | Variable | Planes |
|---|---|---|---|
| **Alpha Vantage** | Cotizaciones extra y calendario de dividendos | `STOCKTRACKER_ALPHAVANTAGE_API_KEY` | Clave gratis con límites bajos, planes de pago |
| **Financial Modeling Prep** | Fundamentales de empresas, calendarios de resultados y económico, análisis de ventajas competitivas (moat) | `FMP_API_KEY` | Plan gratis, planes de pago |
| **Finnhub** | Noticias de tus posiciones | `FINNHUB_API_KEY` | Plan gratis, planes de pago |
| FRED | Indicadores económicos | `FRED_API_KEY` | Gratis |
| OpenFIGI | Encontrar tickers a partir del ISIN | `OPENFIGI_API_KEY` | Funciona sin clave; clave gratis para más límite |
| CoinLore | Precios de criptomonedas | no | Gratis |
| Tavily | Búsqueda web para los resúmenes de resultados con IA | `TAVILY_API_KEY` | Nivel gratis, planes de pago |

Cada proveedor está en su propio fichero en `src/lib/api-providers/`, detrás de una interfaz común. Para añadir uno, copia uno existente.

**Brokers.** La importación de CSV y PDF de 14 brokers (DEGIRO, Interactive Brokers, Trading 212, Revolut, Trade Republic, Nordnet y otros) está en `src/lib/broker-parsers/`, un parser por broker con sus tests. La sincronización automática con brokers usa **SnapTrade** (`SNAPTRADE_CLIENT_ID`, `SNAPTRADE_CONSUMER_KEY`).

**Otros servicios opcionales:** Turso (base de datos en la nube), Upstash Redis (límite de peticiones), Cloudflare Turnstile (protección contra bots en el registro), inicio de sesión con Google y Apple, Telegram (hablar con Warren desde Telegram), Web Push. La [guía de instalación](/es/guide/#extras) explica cada uno.

## El email es opcional {#email}

trefolio funciona completo sin email. Enviar emails o no es parte de la configuración:

- **Sin email** (lo que propone el asistente): el asistente desactiva los resúmenes semanal y de mercado. Tu cuenta de administrador se crea ya verificada. Activa `REGISTRATION_REQUIRES_APPROVAL` si se van a registrar otras personas, y apruébalas en el panel de administración.
- **Con email:** crea una clave en [Resend](https://resend.com), verifica tu dominio y define `RESEND_API_KEY` y `RESEND_FROM_ADDRESS`. trefolio enviará la verificación de cuenta, el cambio de contraseña, las alertas de precio y los resúmenes. Cada tipo de email se activa o desactiva en **Admin → Email flows**.

Las plantillas de email están en `src/lib/email-i18n/`, traducidas como el resto de la interfaz.

## MCP: cada app habla con tu IA, y entre ellas {#mcp}

Este es el servidor que alojas tú; `mcp.trefolio.com` es un servicio aparte con herramientas fiscales de pago por llamada.

Esta es una de las partes más potentes de trefolio. **trefolio, Clara y Will tienen cada uno un servidor MCP**, así que cualquier cliente MCP (Claude Desktop, Claude Code, Cursor, ChatGPT y otros) puede usar tus datos, y los agentes de las apps se consultan entre sí.

| App | Dirección MCP | Algunas herramientas |
|---|---|---|
| trefolio (Warren) | `/api/mcp/user/mcp` | `listPortfolios`, `listHoldings`, `getPortfolioSummary`, `getQuotes`, `listTransactions`, `getDividendSummary`, `screenStocks`, `getTaxReport`, `getMoatEvaluation`, `getPortfolioNews` |
| Clara | `/api/mcp/user/mcp` | `getOverview`, `getMonth`, `addExpenseToMonth`, `markLinePaid`, `getSavings`, `addSavingsMovement`, `getYearTimeline`, `createEvent` |
| Will | `/api/mcp/user/mcp` | `listRecentNotes`, `searchNotes`, `getNote`, `createNote` |

**Un token para las tres.** Con las cuentas unificadas (siguiente sección) creas un token de acceso personal (`tfp_pat_…`) y sirve en todas las apps. Añade las tres a Claude Code:

```bash
TOKEN=tfp_pat_TU_TOKEN
claude mcp add --transport http trefolio http://localhost:3010/api/mcp/user/mcp --header "Authorization: Bearer $TOKEN"
claude mcp add --transport http clara    http://localhost:3001/api/mcp/user/mcp --header "Authorization: Bearer $TOKEN"
claude mcp add --transport http will     http://localhost:3200/api/mcp/user/mcp --header "Authorization: Bearer $TOKEN"
```

Ahora una misma conversación puede combinarlas: *"¿Cuánto ahorré este mes en Clara, cuánto podría ir a mi cartera de trefolio? Y apunta en Will que compre el viernes."*

**Los agentes también hablan entre ellos.** En la **Oficina** de trefolio (`/office`), Warren puede pedir a Clara tu ahorro y a Will tus notas, y después proponerte un plan. Cada paso espera a que pulses *Confirmar*. Clara puede consultar a Warren sobre tus inversiones de la misma forma. Estas llamadas van de servidor a servidor (`/api/internal/office/*`), firmadas con `IDP_SERVICE_TOKEN`, y encuentran al usuario correcto gracias a las cuentas unificadas.

Las herramientas están en `src/lib/mcp/` (trefolio) y en `src/lib/mcp/` de cada app hermana. La [especificación del MCP](https://github.com/kyberis/stocktracker/blob/main/knowledge/product-specs/trefolio-mcp-user.md) tiene cada herramienta y sus permisos.

## Cuentas unificadas (avanzado) {#unified-accounts}

Las cuentas unificadas son un pequeño servidor OpenID Connect (`external/accounts`, puerto 3300). Dan a tus usuarios un solo inicio de sesión para trefolio, Clara y Will, y emiten los tokens personales que aceptan los servidores MCP. Solo hacen falta para el inicio de sesión único, el MCP y las consultas entre agentes. Cada app también funciona sola con su propio inicio de sesión.

Paso a paso: [guía de instalación, sección 7](/es/guide/#unified-accounts), y con más detalle la [nota de diseño de cuentas unificadas](https://github.com/kyberis/stocktracker/blob/main/knowledge/design-docs/unified-accounts-and-billing.md).

## Herramientas de producto incluidas {#product-tools}

trefolio trae las herramientas que un equipo de producto usa a diario. Todas funcionan en una instalación propia, sin servicios externos.

**Panel de administración** (`/admin`, solo para los emails de `TREFOLIO_ADMIN_EMAILS`): usuarios y sus planes, aprobación de registros, registros de uso y cuotas de IA, flujos de email, ejecuciones de tareas programadas, informes de uso.

**Feature flags.** Los flags se declaran en el código y el administrador los activa por usuario en **Admin → Feature flags**. En el código: `getFeatureFlag()` en el servidor, `useFeatureFlag()` en React. Lo nuevo y experimental va detrás de un flag.

**Tests A/B.** Los experimentos tienen dos o más variantes. Cada usuario con sesión recibe una variante y la mantiene. La página de resultados cruza cada variante con los eventos de conversión que elegiste. Crea uno desde la línea de comandos:

```bash
npx tsx scripts/create-experiment.ts --key nuevo_onboarding --name "Nuevo onboarding" \
  --variants control:50,treatment:50 --metrics holding_add,import_completed
```

Después arráncalo y mira los resultados en **Admin → Experiments**.

**Analítica y tracking.** Los eventos de producto se guardan en tu propia base de datos (`analytics_events`), sin datos personales, con una sola función `track(name, payload)`. **Admin → Analytics** muestra embudos y uso. Si además quieres Google Analytics, define `NEXT_PUBLIC_GA_MEASUREMENT_ID`. Si la dejas vacía, nada sale de tu servidor.

**Cuotas de IA.** Cada plan tiene un presupuesto mensual de IA, contado por usuario y por función. Los administradores no tienen límite. Cambia el plan de un usuario en **Admin → Users**; no hay pagos.

**Tareas programadas.** Actualización de precios, alertas, snapshots y resúmenes están en `src/app/api/cron/*`, registradas en `src/lib/cron-registry.ts` y programadas en `vercel.json`. En Vercel se ejecutan solas. En tu propio servidor, llámalas con cualquier programador de tareas y `Authorization: Bearer $CRON_SECRET`.

**Además:** notas de versión (`src/lib/release-notes.ts`), 35 idiomas en la interfaz, modo demo y apps para iOS y Android (Capacitor, en `ios/` y `android/`).

## Dispositivos: trefolio Leaf y Crypto Wallet Leaf (C++) {#devices}

Los dos dispositivos usan la placa **LilyGO T4-S3** (ESP32-S3 con pantalla AMOLED de 2,41"). El firmware está en C++ con el framework Arduino y la librería gráfica LVGL, y se compila con **PlatformIO**.

**Qué necesitas:** la placa, un cable USB-C *de datos* y [PlatformIO](https://platformio.org/install), como extensión de VS Code o por línea de comandos (`pip install platformio`).

### trefolio Leaf

Muestra tu cartera de trefolio. Necesita tu servidor de trefolio.

```bash
cd lilygo-t4s3
pio run -e lilygo-t4-s3 --target upload   # compilar y grabar
pio device monitor                         # ver los logs (115200 baudios)
```

Si no detecta la placa: mantén pulsado **BOOT**, pulsa y suelta **RESET**, suelta **BOOT** y vuelve a intentarlo.

**Apúntalo a tu servidor.** El dispositivo no trae servidor por defecto. Elige una de estas formas:

1. **Portal de configuración:** al arrancar por primera vez, el Leaf crea una red Wi-Fi llamada `trefolio-XXXX`. Conéctate, abre `http://192.168.4.1`, elige tu Wi-Fi y escribe la *trefolio server URL*. Usa la dirección de tu ordenador en tu red (por ejemplo `http://192.168.1.20:3010`) o tu dirección pública (`https://cartera.ejemplo.com`).
2. **Por USB:** mientras el dispositivo está en modo configuración, escribe `SERVER http://192.168.1.20:3010` en `pio device monitor`.
3. **Al compilar:** añade `-DTRE_API_BASE_URL=\"http://192.168.1.20:3010\"` a `build_flags` en `platformio.ini`.

Las direcciones `http://` funcionan en tu red local. Las `https://` se comprueban con el certificado raíz de Let's Encrypt que está en `src/certs.h`. Vercel y la mayoría de servicios lo usan; si el tuyo no, añade tu certificado raíz ahí.

> **¿trefolio corre en tu ordenador?** Arráncalo con `npm run dev -- -H 0.0.0.0` para que otros dispositivos de tu red puedan llegar a él.

Para cambiar la dirección más adelante, elige **Unlink** en los ajustes del dispositivo: se reinicia en modo configuración.

**Emparéjalo.** En trefolio, abre **Perfil → Widget y dispositivos**, crea un código de emparejamiento y escríbelo en el portal o en el dispositivo.

**Otros destinos de compilación** en `platformio.ini`:

| Destino | Para qué sirve |
|---|---|
| `lilygo-t4-s3` | El firmware real |
| `simulator` | Ejecuta la interfaz en una ventana de tu ordenador (necesita `brew install sdl2`). `pio run -e simulator && .pio/build/simulator/program --mock` usa datos de ejemplo. Usa `--token CÓDIGO` con un trefolio en marcha |
| `hello`, `display-test`, `display-cycle`, `text-demo` | Pruebas de hardware de la pantalla |
| `bare-serial`, `bare-serial-nopsram` | El programa mínimo, para una placa que no arranca |

**Wi-Fi sin el portal (desarrollo):** copia `src/wifi_preset_secret.example.h` a `src/wifi_preset_secret.h` y pon tu red. Git ignora ese fichero.

**Actualizaciones por Wi-Fi.** El Leaf pregunta a tu servidor si hay firmware nuevo. Publica una versión definiendo `FIRMWARE_LATEST_VERSION`, `FIRMWARE_LATEST_URL`, `FIRMWARE_LATEST_SHA256` y `FIRMWARE_LATEST_SIZE` en trefolio. Mira la [guía de actualización del firmware](https://github.com/kyberis/stocktracker/blob/main/docs/FIRMWARE_OTA_GUIDE.md).

### Crypto Wallet Leaf

Muestra tus wallets de BTC, ETH y SOL. Funciona solo, sin servidor de trefolio, y usa únicamente tus direcciones *públicas*.

```bash
git clone https://github.com/kyberis/cryptotracker.git
cd cryptotracker
pio run -e t4-s3 -t upload
cd configurator && node start.mjs        # abre http://localhost:5177
```

El configurador se conecta por USB desde Chrome, Edge, Brave u Opera en un ordenador. Ahí configuras el Wi-Fi, tus direcciones, la moneda, las alertas de precio y el bloqueo por Bluetooth que oculta los importes cuando tu móvil no está cerca. El [README](https://github.com/kyberis/cryptotracker#readme) tiene los detalles.

## Publicar {#deploy}

**En Vercel** (recomendado): importa tu fork, copia las variables de tu `.env.local` en *Settings → Environment Variables* y usa Turso como base de datos. Las tareas programadas y AI Gateway funcionan sin configurar nada más. Clara y Will son proyectos de Vercel aparte, cada uno con su PostgreSQL (Neon o similar). La [guía de instalación](/es/guide/#deploy) va paso a paso.

**En tu propio servidor:** `npm ci && npm run build && npm start` (Node.js 22). Usa Turso o guarda el fichero SQLite en un disco persistente, pon delante un proxy inverso con HTTPS (en `dev/` hay una configuración de Caddy) y llama a las tareas programadas con cron como se explica arriba.

## Contribuir {#contributing}

```bash
npm test             # tests unitarios (Vitest)
npm run prepr        # lint, comprobación de funcionalidades, de la base de conocimiento y de datos personales
npm run pii:check    # comprueba que no se suben emails reales ni carpetas personales
```

Antes de un cambio grande, lee [`AGENTS.md`](https://github.com/kyberis/stocktracker/blob/main/AGENTS.md) y la especificación de la funcionalidad en `knowledge/product-specs/`. Una funcionalidad nueva lleva una especificación nueva. Las pull requests son bienvenidas en GitHub.
