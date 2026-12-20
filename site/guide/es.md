# Guía de instalación

Esta guía te lleva de cero a tu propio trefolio, paso a paso. No hace falta ser programador: si sabes copiar y pegar, puedes hacerlo. Cada parte explica para qué sirve, así que puedes parar cuando tengas lo que necesitas.

> **Resumen:** con los pasos 1 y 2 ya tienes un tracker de cartera funcionando. Todo lo demás es opcional.

## Qué necesitas antes de empezar {#before-you-start}

| Necesitas | Para qué | Coste |
|---|---|---|
| **Docker Desktop** (recomendado) | Ejecuta trefolio en sus propios contenedores, aislado | Gratis para uso personal — [docker.com](https://www.docker.com/products/docker-desktop/) |
| **Node.js** | Ejecuta el asistente de instalación (y trefolio, si no usas Docker) | Gratis — [nodejs.org](https://nodejs.org) (elige la versión que empieza por 22) |
| Una cuenta de **GitHub** | Para descargar el código y tener tu propia copia | Gratis — [github.com](https://github.com) |
| Una cuenta de **Vercel** | Para publicar trefolio en internet | El plan gratuito alcanza — [vercel.com](https://vercel.com) |
| Una cuenta de **Turso** | Tu base de datos (donde se guarda tu cartera) | El plan gratuito alcanza — [turso.tech](https://turso.tech) |

Todo lo demás (IA, sincronización con brókers, email, dispositivos…) es opcional y tiene su propia sección.

**Cómo abrir una terminal:** en Mac, abre la app *Terminal*. En Windows, abre *PowerShell*. Cada caja gris con comandos de esta guía va ahí: cópiala, pégala y pulsa Enter.

## 1. Instálalo en tu ordenador (5 minutos) {#run-locally}

Un solo comando te hace unas preguntas y deja trefolio funcionando en tu ordenador con su propia base de datos. No hacen falta cuentas ni claves.

```bash
git clone https://github.com/kyberis/stocktracker.git
cd stocktracker
./setup.sh
```

(En Windows: `node scripts/setup.mjs`.)

La primera pregunta es **cómo ejecutarlo**:

- **En Docker (recomendado).** trefolio, Clara, Will y su base de datos corren cada uno en su propio contenedor, aislados del resto de tu ordenador. No se instala nada más y tus datos quedan en volúmenes de Docker. La primera construcción tarda entre 5 y 15 minutos.
- **Directamente con Node.js 22.** Arranca más rápido y es lo mejor si quieres modificar el código.

Después el asistente te pide el email y la contraseña del administrador, si quieres una cartera de ejemplo, qué IA usar (o ninguna), claves opcionales de datos de mercado, si quieres enviar emails y si quieres instalar también **Clara** y **Will**. Crea la base de datos desde cero, crea tu cuenta y arranca trefolio. Pulsa Enter para aceptar la respuesta sugerida en cualquier pregunta.

Abre **http://localhost:3010** e inicia sesión con el email y la contraseña que elegiste.

| | Con Docker | Directamente con Node.js |
|---|---|---|
| Tus datos | Volumen de Docker `trefolio_trefolio-data` | Archivo `data/trefolio.db` |
| Arrancar | `docker compose up -d` | `npm run dev` (`npm run dev:selfhost` con Clara y Will) |
| Parar | `docker compose down` | Ctrl+C |
| Ver qué está haciendo | `docker compose logs -f` | En la terminal |
| Tras cambiar `.env.local` o actualizar el código | `docker compose up -d --build` | Reinícialo |

> **Planes y límites.** Todas las funciones están disponibles para todos los usuarios, pero los límites de almacenamiento dependen del plan de cada uno (por ejemplo, el plan Free permite hasta 100 posiciones y 1 cartera). Tu cuenta de administrador no tiene límites. Para subir los de otra persona, abre **Admin** (`/admin`) → **Users** y pon su plan en *Pro* o *Wealth*. No hay ningún pago.

>
> **¿Prefieres que lo haga una IA?** Abre la carpeta en Claude Code, Codex o Cursor y pide *"instala trefolio"*. El archivo `INSTALL_WITH_AI.md` le explica al agente todo lo que necesita.

> **¿"command not found: node"?** Node.js no está instalado. Instálalo desde [nodejs.org](https://nodejs.org) y abre una terminal nueva.
> **¿"Docker is not running"?** Abre Docker Desktop, espera a que diga que está funcionando y vuelve a ejecutar `./setup.sh`.
> **¿El asistente dice que tu Node.js es antiguo?** Mira tu versión con `node -v`. Tiene que empezar por `v22`.

¿Quieres saber todo lo que hace el asistente, o hacerlo a mano? Mira la [guía para desarrolladores](/es/develop/#install).

## 2. Publícalo en internet con Vercel {#deploy}

Así tienes tu propio trefolio en internet, en una dirección como `https://mi-trefolio.vercel.app`, que puedes abrir desde el móvil.

### 2.1 Haz tu propia copia del código

Entra en [github.com/kyberis/stocktracker](https://github.com/kyberis/stocktracker) y haz clic en **Fork** (arriba a la derecha). Ya tienes tu propia copia, que puedes cambiar sin afectar a nadie.

### 2.2 Crea tu base de datos (Turso)

1. Regístrate en [turso.tech](https://turso.tech) y crea una base de datos (cualquier nombre, por ejemplo `trefolio`). Elige la región más cercana.
2. En la página de la base de datos, copia la **URL**. Empieza por `libsql://`.
3. Crea un **token** (botón *Create token* o *Generate token*) y cópialo. Es un texto largo: guárdalo en secreto, es la llave de tu base de datos.

No tienes que crear tablas: trefolio las crea la primera vez que arranca.

### 2.3 Crea dos contraseñas secretas

trefolio necesita dos secretos aleatorios. Genera cada uno ejecutando esto en la terminal (ejecútalo dos veces, cada vez sale un valor distinto):

```bash
openssl rand -hex 32
```

En Windows sin `openssl`, usa cualquier generador de contraseñas y crea un texto aleatorio de 64 letras y números.

### 2.4 Adapta las tareas programadas al plan gratuito de Vercel

trefolio actualiza precios y envía alertas con tareas programadas ("crons"). El plan gratuito de Vercel (Hobby) solo permite tareas que se ejecuten **una vez al día**; la configuración por defecto tiene algunas cada 15 minutos y Vercel se niega a publicarla con el mensaje *"Hobby accounts are limited to daily cron jobs"*.

Si vas a usar el plan gratuito, ejecuta esto una vez en tu carpeta `stocktracker` y sube el cambio a tu fork:

```bash
node scripts/vercel-hobby-crons.mjs
git add vercel.json
git commit -m "Use daily crons for Vercel Hobby"
git push
```

Los precios se siguen actualizando cada vez que abres la app; solo la actualización en segundo plano pasa a ser diaria. Si tienes Vercel Pro, sáltate este paso.

### 2.5 Importa el proyecto en Vercel

1. En [vercel.com/new](https://vercel.com/new), elige tu fork de **stocktracker** y haz clic en *Import*.
2. Deja la configuración de build como está (Vercel detecta Next.js).
3. Abre **Environment Variables** y añade estas:

| Nombre | Valor |
|---|---|
| `STOCKTRACKER_TURSO_DATABASE_URL` | La URL de Turso (`libsql://…`) |
| `STOCKTRACKER_TURSO_AUTH_TOKEN` | El token de Turso |
| `APP_SESSION_SECRET` | Tu primer secreto del paso 2.3 |
| `CRON_SECRET` | Tu segundo secreto del paso 2.3 |
| `APP_BASE_URL` | Tu dirección de Vercel, p. ej. `https://mi-trefolio.vercel.app` (puedes corregirla después del primer deploy) |
| `REGISTRATION_REQUIRES_APPROVAL` | `false` |
| `TREFOLIO_ADMIN_EMAILS` | Tu email |

4. Haz clic en **Deploy** y espera unos minutos. Cuando termine, abre tu dirección, regístrate con tu email y listo.

> **Importante — no pongas `IDP_CLIENT_SECRET`** salvo que tengas tu propio servidor de cuentas (sección 7). Si está vacío, trefolio usa su propio login integrado, que es lo que quieres para una instalación personal.

**Tu propio dominio (opcional):** en el proyecto de Vercel ve a *Settings → Domains*, añade tu dominio y sigue las instrucciones. Luego cambia `APP_BASE_URL` a ese dominio y vuelve a publicar.

## 3. De dónde salen los datos de mercado {#market-data}

trefolio funciona desde el primer momento con fuentes gratuitas que no necesitan clave. Añade claves solo para los extras que quieras. Todas van en Vercel → *Settings → Environment Variables* (o en `.env.local` en tu ordenador). Después de añadir una variable en Vercel, **vuelve a publicar** (Deployments → ⋯ → Redeploy) para que se aplique.

| Si quieres… | Proveedor | Variable | ¿Hace falta clave? |
|---|---|---|---|
| Precios de acciones, ETFs y fondos, históricos, tipos de cambio | Yahoo Finance | — | No, funciona por defecto |
| Precios de cripto | CoinLore | — | No, funciona por defecto |
| Encontrar tickers a partir del ISIN | OpenFIGI | `OPENFIGI_API_KEY` | Opcional (más límite). Gratis en [openfigi.com](https://www.openfigi.com/api) |
| Noticias de tus posiciones | Finnhub | `FINNHUB_API_KEY` | Sí, gratis en [finnhub.io](https://finnhub.io) |
| Indicadores económicos (tipos, inflación…) | FRED | `FRED_API_KEY` | Sí, gratis en [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) |
| Fundamentales y calendarios de empresas | Financial Modeling Prep | `FMP_API_KEY` | Sí, plan gratuito en [financialmodelingprep.com](https://site.financialmodelingprep.com/developer) |
| Datos de mercado extra y calendario de dividendos | Alpha Vantage | `STOCKTRACKER_ALPHAVANTAGE_API_KEY` | Sí, clave gratis en [alphavantage.co](https://www.alphavantage.co/support/#api-key) |
| Búsqueda web para los resúmenes de resultados con IA | Tavily | `TAVILY_API_KEY` | Opcional, en [tavily.com](https://tavily.com) |

**Recomendado para la mayoría:** Finnhub + FRED. Son gratis y cubren noticias y economía.

## 4. Cómo importar tu cartera {#import}

Tienes tres formas de cargar tus posiciones. Ve a **Import** en la app.

### 4.1 Archivo CSV de tu bróker (gratis, recomendado)

Descarga la exportación de movimientos o posiciones desde la web de tu bróker y súbela en *Import*. trefolio reconoce estos formatos automáticamente:

Charles Schwab · DEGIRO · eToro · Fidelity · Firstrade · Freetrade · Interactive Brokers · MyInvestor · Nordnet · Questrade · Revolut · tastytrade · Trade Republic · Trading 212 · Wealthsimple.

Si tu bróker no está en la lista, usa *Download Excel template* en la página de importación, rellénala y súbela, o añade las posiciones a mano con *Add*.

### 4.2 Extractos en PDF (necesita IA)

Sube un extracto en PDF y la IA lee las posiciones por ti. Necesita la configuración de IA de la sección 5.

### 4.3 Sincronización automática con tu bróker por API (SnapTrade)

Si quieres que tus posiciones se actualicen solas, trefolio se conecta a más de 20 brókers a través de **SnapTrade**:

1. Crea una cuenta en [dashboard.snaptrade.com](https://dashboard.snaptrade.com) y abre la página **API key**.
2. Copia el **Client ID** y la **Consumer Key**.
3. Añádelos como variables: `SNAPTRADE_CLIENT_ID` y `SNAPTRADE_CONSUMER_KEY`. Vuelve a publicar.
4. En la app, ve a *Import*, haz clic en **Connect Brokerage** e inicia sesión en tu bróker en la ventana que se abre.

Revisa los precios de SnapTrade según cuántas conexiones vayas a usar. trefolio desconecta las conexiones que llevan 30 días sin usarse, para que las cuentas inactivas no te sigan costando.

## 5. Funciones de IA (Warren) {#ai}

El analista con IA (chat sobre tu cartera, importación de PDFs, resúmenes, screening) puede usar la IA que prefieras. El asistente te lo pregunta; también puedes configurarlo en `.env.local`.

- **Vercel AI Gateway** (modelos de OpenAI, Anthropic, Google y otros con una sola clave). En Vercel, abre tu panel → *AI Gateway* y actívalo: tu trefolio publicado se autentica solo. En tu ordenador, crea una clave en *AI Gateway → API Keys* y pon `AI_GATEWAY_API_KEY=…`. Vercel incluye un pequeño crédito gratis cada mes; después pagas por uso.
- **Tus propios modelos u otro proveedor:** cualquier servidor que hable la API de OpenAI, como Ollama o LM Studio en tu ordenador, OpenAI u OpenRouter:

```bash
AI_PROVIDER=openai-compatible
AI_BASE_URL=http://localhost:11434/v1   # Ollama
AI_MODEL=qwen3:14b
AI_API_KEY=                             # solo si tu proveedor la pide
```

Elige un modelo que soporte llamadas a herramientas (tool calling). La [guía para desarrolladores](/es/develop/#ai) tiene más ejemplos.

## 6. Email, opciones de login y notificaciones {#extras}

Todo opcional. trefolio funciona sin esto.

| Función | Qué hacer | Variables |
|---|---|---|
| **Emails** (verificación, alertas de precio, resúmenes) | Crea una cuenta en [resend.com](https://resend.com), verifica tu dominio y crea una API key | `RESEND_API_KEY`, `RESEND_FROM_ADDRESS` (p. ej. `trefolio <noreply@tudominio.com>`) |
| **Entrar con Google** | En [Google Cloud Console](https://console.cloud.google.com/apis/credentials) crea un cliente OAuth. Redirect URI: `https://TU-DIRECCION/api/auth/google/callback` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| **Entrar con Apple** | En [Apple Developer](https://developer.apple.com) crea un Services ID. Redirect URI: `https://TU-DIRECCION/api/auth/apple/callback` | `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` |
| **Protección anti-bots en el registro** | Crea un widget en [Cloudflare Turnstile](https://dash.cloudflare.com/turnstile) | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |
| **Límite de peticiones más rápido** | Crea una base Redis gratis en [upstash.com](https://console.upstash.com) | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| **Warren en Telegram** | Crea un bot con [@BotFather](https://t.me/BotFather) y ejecuta `PUBLIC_BASE_URL=https://TU-DIRECCION npx tsx scripts/telegram-set-webhook.ts` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` |
| **Notificaciones push en el navegador** | Ejecuta `npx web-push generate-vapid-keys` y pega las dos claves | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (p. ej. `mailto:tu@ejemplo.com`) |

**Pagos (Stripe):** deja vacías todas las variables `STRIPE_*`. Son del antiguo servicio alojado; trefolio es gratis y funciona completo sin ellas.

La lista completa de variables, con comentarios, está en [`.env.local.example`](https://github.com/kyberis/stocktracker/blob/main/.env.local.example).

## 7. Un solo login para Warren, Clara y Will (cuentas unificadas) {#unified-accounts}

Haz esto solo si quieres usar **más de una** de las apps (Warren = trefolio, Clara, Will) con la misma cuenta en todas, más un token de IA que funcione en todas. Para un solo trefolio, sáltalo.

La pieza que lo hace posible es **trefolio accounts**, tu propio servidor de login ("proveedor de identidad"). Cada app te manda ahí para iniciar sesión, como "Entrar con Google", pero es tuyo.

### 7.1 Planifica tus direcciones

Decide dónde va a vivir cada app. Por ejemplo:

| App | Dirección |
|---|---|
| Accounts (login) | `https://login.tudominio.com` |
| Warren (trefolio) | `https://tudominio.com` |
| Clara | `https://clara.tudominio.com` |
| Will | `https://will.tudominio.com` |

### 7.2 Publica el servidor de cuentas

1. Haz fork de [github.com/kyberis/trefolio-accounts](https://github.com/kyberis/trefolio-accounts).
2. Crea una base de datos **Postgres** (por ejemplo gratis en [neon.tech](https://neon.tech)) y copia su URL de conexión. Usa la URL principal (lectura y escritura), no una réplica de lectura.
3. Crea las claves de firma del login en tu ordenador, dentro de la carpeta de tu fork:

```bash
npm install
node -e "
const { generateKeyPairSync } = require('crypto');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
require('fs').writeFileSync('idp-private.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }));
require('fs').writeFileSync('idp-public.pem', publicKey.export({ type: 'spki', format: 'pem' }));
"
```

4. **Dile cuáles son tus direcciones.** Abre `src/lib/oidc.ts` y busca `STATIC_CLIENTS`. Para `trefolio`, `clara` y `will`, cambia las direcciones de `redirectUris` por las tuyas:
   - trefolio: `https://tudominio.com/api/auth/oidc/callback`
   - Clara y Will: deja la ruta que ya está y cambia solo el dominio por el tuyo.

   Cambia todas las direcciones `https://` de esos tres clientes (las de `callback` y las de `idp-logout`). Deja las de `localhost` si también desarrollas en tu ordenador.

   El servidor de login solo devuelve a la gente a las direcciones exactas de esta lista (sin comodines). Haz commit y push.
5. Importa el fork en Vercel. Copia las variables de su `.env.example` y rellena: `DATABASE_URL`, `NEXT_PUBLIC_APP_URL` (la dirección de accounts), `IDP_PRIVATE_KEY_PEM` e `IDP_PUBLIC_KEY_PEM` (abre los dos archivos `.pem` que generaste y pega su contenido completo; los archivos no se suben a Vercel), `IDP_SERVICE_TOKEN` (un secreto nuevo, `openssl rand -hex 32`), un secreto de cliente por app (`IDP_CLIENT_SECRET_TREFOLIO`, `IDP_CLIENT_SECRET_CLARA`, `IDP_CLIENT_SECRET_WILL` — uno nuevo para cada una), `TREFOLIO_PAT_INTROSPECTION_SECRET` (otro secreto) e `IDP_ADMIN_EMAILS` (tu email). El `.env.example` y el [README](https://github.com/kyberis/trefolio-accounts#readme) explican cada una.

### 7.3 Conecta Warren (trefolio)

En tu proyecto de trefolio en Vercel, añade:

| Nombre | Valor |
|---|---|
| `IDP_BASE_URL` | La dirección de accounts, p. ej. `https://login.tudominio.com` |
| `IDP_CLIENT_ID` | `trefolio` |
| `IDP_CLIENT_SECRET` | El mismo valor que `IDP_CLIENT_SECRET_TREFOLIO` en el servidor de cuentas |
| `IDP_SERVICE_TOKEN` | El mismo valor que `IDP_SERVICE_TOKEN` en el servidor de cuentas |
| `TREFOLIO_PAT_INTROSPECTION_SECRET` | El mismo valor que en el servidor de cuentas |

Vuelve a publicar. El botón *Sign in* ahora te lleva a tu servidor de cuentas.

> **Nunca** dejes `IDP_CLIENT_SECRET` puesto con `IDP_BASE_URL` vacío: trefolio mandaría los logins al `user.trefolio.com` original, que no conoce a tus usuarios.

### 7.4 Clara

1. Haz fork de [github.com/kyberis/etracker](https://github.com/kyberis/etracker) y sigue su [Quick start](https://github.com/kyberis/etracker#readme) para publicarla en Vercel con una base Postgres.
2. Añade `IDP_BASE_URL` (dirección de accounts), `IDP_CLIENT_ID=clara`, `IDP_CLIENT_SECRET` (= `IDP_CLIENT_SECRET_CLARA`), `IDP_SERVICE_TOKEN` y `TREFOLIO_PAT_INTROSPECTION_SECRET`. Vuelve a publicar.
3. En tu proyecto de trefolio, pon `CLARA_BASE_URL` y `NEXT_PUBLIC_CLARA_URL` con la dirección de Clara para que trefolio enlace a ella.

### 7.5 Will

1. Haz fork de [github.com/kyberis/notetaker](https://github.com/kyberis/notetaker) y sigue su [Quick start](https://github.com/kyberis/notetaker#readme) (Postgres, `NEXTAUTH_SECRET`, clave de IA).
2. Añade `IDP_BASE_URL`, `IDP_CLIENT_ID=will`, `IDP_CLIENT_SECRET` (= `IDP_CLIENT_SECRET_WILL`), `IDP_SERVICE_TOKEN` y `TREFOLIO_PAT_INTROSPECTION_SECRET`. Vuelve a publicar.
3. En tu proyecto de trefolio, pon `WILL_BASE_URL` con la dirección de Will.

### 7.6 Un token de IA para las tres

Entra en tu servidor de cuentas, abre **Developer**, haz clic en *Generate token* y copia el valor `tfp_pat_…` (solo se muestra una vez). Ese token deja que Claude, Cursor o ChatGPT lean tus datos de Warren, Clara y Will. Mira la sección 8.

## 8. Usa Warren desde Claude, Cursor o ChatGPT (MCP) {#mcp}

trefolio incluye un servidor MCP, así tu asistente de IA puede leer tu cartera y hacer análisis.

No es lo mismo que `mcp.trefolio.com`, un servicio aparte con herramientas fiscales de pago por llamada. Ese no lee tu cartera, y es el que figura en `trefolio.com/.well-known/mcp.json`.

1. **Necesita el servidor de cuentas unificadas (sección 7)**: los tokens personales se crean y se comprueban ahí. Saca tu token `tfp_pat_…` desde *Developer* en tu servidor de cuentas (7.6).
2. Añade el servidor a tu asistente. Para **Claude Code**:

```bash
claude mcp add --transport http trefolio https://TU-DIRECCION/api/mcp/user/mcp --header "Authorization: Bearer tfp_pat_TU_TOKEN"
```

Para **Cursor**, añade a `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "trefolio": {
      "url": "https://TU-DIRECCION/api/mcp/user/mcp",
      "headers": { "Authorization": "Bearer tfp_pat_TU_TOKEN" }
    }
  }
}
```

3. Pregunta: *"Lista mis carteras y posiciones en trefolio."*

**Warren para Claude**, un agente de análisis de inversiones listo para usar en Claude Desktop y Claude Code basado en este MCP, se publicará pronto.

## 9. trefolio Leaf (dispositivo de escritorio) {#trefolio-leaf}

Una pequeña pantalla AMOLED que muestra tu cartera de trefolio. Habla con **tu** servidor de trefolio, así que haz primero la sección 2.

**Necesitas:** una placa [LilyGO T4-S3](https://lilygo.cc/en-us/products/t4-s3), un cable USB-C de datos y [VS Code](https://code.visualstudio.com) con la extensión [PlatformIO](https://platformio.org/install/ide?install=vscode) (o PlatformIO por línea de comandos).

1. Conecta la placa y flashéala:

```bash
cd lilygo-t4s3
pio run -e lilygo-t4-s3 --target upload
```

   Si no detecta la placa: mantén pulsado **BOOT**, pulsa y suelta **RESET**, suelta **BOOT** y vuelve a intentarlo.
2. Al arrancar por primera vez, el Leaf crea una red Wi-Fi llamada `trefolio-XXXX`. Conéctate desde el móvil y abre `http://192.168.4.1`. Elige tu Wi-Fi y escribe la **dirección de tu servidor de trefolio**: tu dirección de Vercel (`https://TU-DIRECCION`) o, si trefolio corre en tu ordenador, su dirección en tu red (por ejemplo `http://192.168.1.20:3010`, arrancado con `npm run dev -- -H 0.0.0.0`).
3. En trefolio, ve a **Perfil → Widget y dispositivos**, genera un código de vinculación y escríbelo en la misma página o en el dispositivo.

   Las direcciones HTTPS tienen que usar un certificado de Let's Encrypt, como las de Vercel (o actualiza `lilygo-t4s3/src/certs.h`).

**Actualizaciones de firmware por Wi-Fi (opcional):** el Leaf le pregunta a tu servidor si hay versiones nuevas. Para publicar una, pon `FIRMWARE_LATEST_VERSION`, `FIRMWARE_LATEST_URL`, `FIRMWARE_LATEST_SHA256` y `FIRMWARE_LATEST_SIZE` en Vercel. La [guía de OTA del firmware](https://github.com/kyberis/stocktracker/blob/main/docs/FIRMWARE_OTA_GUIDE.md) explica cómo.

## 10. Crypto Wallet Leaf (dispositivo cripto de escritorio) {#crypto-wallet-leaf}

Muestra tus wallets de BTC, ETH y SOL en la misma placa LilyGO T4-S3. Funciona **por su cuenta**: no necesita servidor de trefolio. Solo usa tus direcciones *públicas* — nunca escribas una clave privada ni una frase semilla en ningún sitio.

1. Flashea el firmware (con PlatformIO instalado como arriba):

```bash
git clone https://github.com/kyberis/cryptotracker.git
cd cryptotracker
pio run -e t4-s3 -t upload
```

   La pantalla mostrará *"Configura el dispositivo"*.
2. Abre el configurador (Chrome, Edge, Brave u Opera de escritorio — permiten USB desde el navegador):

```bash
cd configurator
node start.mjs
```

   Se abre `http://localhost:5177`. Haz clic en **Connect via USB** y elige la placa.
3. Escribe tu Wi-Fi (2,4 GHz), pega tus direcciones de BTC, ETH y SOL, elige tu moneda y guarda.

El [README del Crypto Wallet Leaf](https://github.com/kyberis/cryptotracker#readme) explica el staking, las alertas de precio y el bloqueo por Bluetooth.

**¿Prefieres el móvil?** El mismo tracker existe como widget de pantalla de inicio para iOS: [widget cripto para Scriptable](https://github.com/kyberis/scripteablecrypto).

## 11. Actualizar a versiones nuevas {#updating}

En GitHub, abre tu fork y haz clic en **Sync fork → Update branch**. Vercel vuelve a publicar solo. Los cambios de base de datos se aplican automáticamente cuando arranca la versión nueva.

Si pasaste los crons a diarios (paso 2.4) y la actualización trae de vuelta el `vercel.json` original, ejecuta otra vez `node scripts/vercel-hobby-crons.mjs` y haz push.

## 12. Algo salió mal {#troubleshooting}

| Problema | Solución |
|---|---|
| Vercel dice *"Hobby accounts are limited to daily cron jobs"* | Haz el paso 2.4. |
| Llegué a un límite (posiciones, carteras, alertas) | Como administrador, abre *Admin → Users* y pon el plan en *Pro* o *Wealth*. |
| Después de registrarme veo *"pending approval"* | Añade `REGISTRATION_REQUIRES_APPROVAL=false` y vuelve a publicar, o añade tu email a `TREFOLIO_ADMIN_EMAILS`, vuelve a publicar y entra de nuevo. |
| El build falla hablando de la base de datos | Revisa que `STOCKTRACKER_TURSO_DATABASE_URL` empiece por `libsql://` y que el token esté completo (sin espacios). |
| El login me lleva a `user.trefolio.com` | Quita `IDP_CLIENT_SECRET`, o termina la sección 7 y pon en `IDP_BASE_URL` tu propio servidor de cuentas. |
| No hay noticias o datos económicos | Añade `FINNHUB_API_KEY` o `FRED_API_KEY` (sección 3) y vuelve a publicar. |
| La IA dice que no está configurada | Activa AI Gateway en Vercel o pon `AI_GATEWAY_API_KEY` (sección 5). |
| El Leaf dice que no puede conectar | Revisa la dirección del servidor que escribiste en el portal: tu dirección completa con `http://` o `https://`. Para escribirla de nuevo, elige **Unlink** en los ajustes del dispositivo: se reinicia en modo configuración. |

¿Sigues atascado? [Abre un issue en GitHub](https://github.com/kyberis/stocktracker/issues/new) contando qué hiciste y el mensaje de error (quita antes cualquier clave o token).

## Apoya el proyecto {#donate}

trefolio es gratis. Si te resulta útil, puedes [hacer una donación](/es/donate/) en BTC, ETH o SOL, del importe que quieras.
