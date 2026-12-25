# Vidmark

Vidmark is a local-first video study toolkit. This repository currently contains the approved architecture and delivery planning documents, the Spring Boot backend foundation, and the Manifest V3 playback-speed extension.

## Prerequisites

- **JDK 21** for the backend. Set `JAVA_HOME` to a JDK 21 installation; newer JDKs on `PATH` do not replace this requirement.
- **Docker Engine or Docker Desktop** with Docker Compose for the local PostgreSQL service and the Testcontainers-backed `VidmarkApplicationIT`. If Docker is unavailable, that integration test is reported as skipped.
- **Node.js 24.19.0** for the extension. The version is recorded in `.nvmrc`.
- **Chrome 120 or newer** for manually loading the extension.

## PostgreSQL

Start the local database from the repository root:

```sh
docker compose up -d postgres
docker compose ps
```

The default service listens on `127.0.0.1:5432` with database `vidmark` and user/password `vidmark` / `vidmark`. Its data is stored in the `postgres-data` named volume, mounted at `/var/lib/postgresql` as required by the PostgreSQL 18 image.

Copy `.env.example` to `.env` only when you need to change defaults:

- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_PORT` configure Compose.
- `VIDMARK_DB_URL`, `VIDMARK_DB_USER`, `VIDMARK_DB_PASSWORD`, and `PORT` configure the backend.

The backend reads the `VIDMARK_DB_*` and `PORT` variables from its process environment; it does not load the root `.env` file. Export those variables in your shell or IDE configuration if you override the defaults, and keep them consistent with Compose. Do not commit a real `.env` file.

## Backend

From `backend/`, on macOS or Linux:

```sh
./mvnw verify
./mvnw -pl vidmark-app -am install -DskipTests
./mvnw -pl vidmark-app spring-boot:run
```

In Windows PowerShell, point Maven at JDK 21 and use the wrapper command:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
.\mvnw.cmd verify
.\mvnw.cmd -pl vidmark-app -am install -DskipTests
.\mvnw.cmd -pl vidmark-app spring-boot:run
```

`verify` runs Surefire unit tests and the Failsafe integration phase. `VidmarkApplicationIT` uses Testcontainers with `postgres:18.7`; it is skipped when Docker is unavailable. Start the Compose database before running the application so Flyway can apply the migrations.

With the backend running and the database healthy, check the exposed endpoints:

```sh
curl http://localhost:8080/api/v1/meta/version
curl http://localhost:8080/actuator/health
```

All other routes are denied by the current stateless security configuration.

## Extension

From `extension/`:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Load `extension/dist` as an unpacked extension from `chrome://extensions` with Developer mode enabled. The build produces `content.js`, `background.js`, and `manifest.json`.

The playback-speed controls on supported video sites are:

- `V`: show the current speed
- `]`: increase speed by `0.25x`
- `[`: decrease speed by `0.25x`
- `\`: reset to `1x`

Speed is clamped to `0.1x`–`16x`. The content script also monitors external rate changes and shows a brief speed indicator. Shortcuts are ignored in form fields and editable content, with Ctrl/Alt/Meta modifiers, and for Shift+V; YouTube's `Shift+.`/`Shift+,` speed controls pass through.

## Continuous Integration

`.github/workflows/ci.yml` runs on pushes to `master` and on pull requests:

- **Backend:** Temurin JDK 21 with Maven caching, then `verify` with Docker available for `VidmarkApplicationIT`; test reports are uploaded as workflow artifacts.
- **Extension:** Node from `.nvmrc` with npm caching, then `npm ci`, lint, typecheck, tests, and the production build.

The GitHub Actions steps are pinned to commit SHAs.

## Project Documentation

- `PHASE-4-PROGRESS.md`: current implementation and verification status
- `phase-2/`: product and design baseline
- `phase-3/`: architecture, contracts, version matrix, and delivery plan
