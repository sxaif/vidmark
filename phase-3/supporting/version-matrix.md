# Vidmark Version Matrix (Phase 3 Baseline)

Date: 2026-12-18. Scope: frozen stack baseline for Phase 3. This file records the versions validated in `01-technology-validation.md` and the policy for re-resolution. It is not a claim that no newer release exists.

## 1. Backend

| Component | Baseline | Evidence | Notes |
|---|---|---|---|
| Java | 21 LTS | `[V]` Spring Initializr metadata | Supported by Spring Boot 4.2; Java 25/27 optional later |
| Spring Boot | 4.2.0 | `[V]` GA | Spring Framework 7 / Jakarta EE 11 baseline |
| Build | Maven (wrapper) | `[D]` | Exact Maven/wrapper version pinned in repo at kickoff |
| Persistence | Spring Data JPA + Hibernate (Boot BOM) | `[D]` | Hibernate version follows the Boot BOM; do not override casually |
| PostgreSQL | 18.7 | `[V]` | 19.0 published but not baseline |
| PostgreSQL JDBC | 42.7.15 | `[V]` Maven Central | Runtime driver |
| Flyway | 13.15.0 | `[V]` Maven Central | Forward-only migrations |
| Testcontainers | 1.21.4 | `[V]` Maven Central | PostgreSQL/Redis integration tests |
| JUnit / Mockito | Boot-managed | `[D]` | Use Boot BOM versions |

## 2. Frontend

| Component | Baseline | Evidence | Notes |
|---|---|---|---|
| React | 19.3.1 | `[V]` npm | Extension + dashboard |
| Vite | 8.4.4 | `[V]` npm | Separate builds |
| TypeScript | 7.0.2 | `[V]` npm | Strict mode |
| `@vitejs/plugin-react` | 6.3.1 | `[V]` npm | |
| MV3 packaging | custom small build or `@crxjs/vite-plugin` after S4 | `[D]` | CRXJS not assumed |
| Node.js (build) | resolve at kickoff | `[U]` | Must satisfy Vite 8/TypeScript 7 tooling; pin in `.nvmrc`/CI |
| Chrome (reference) | 159 observed | `[C]` | Supported family: Chrome/Edge/Brave/Comet desktop |

## 3. AI edge

| Component | Baseline | Evidence | Notes |
|---|---|---|---|
| Python | 3.14.11 | `[V]` PyPI/endoflife | Edge only; added Stage 4+ |
| FastAPI | 0.168.2 | `[V]` PyPI | |
| Uvicorn | 0.58.0 | `[V]` PyPI | |
| Pydantic | 2.14.4 | `[V]` PyPI | |
| faster-whisper | 1.2.1 | `[V]` PyPI | ASR adapter; model artifacts operator-supplied |
| piper-tts | 1.9.2 | `[V]` PyPI | TTS adapter; voices operator-supplied |
| Python packaging | `uv` + hash-locked lockfile (or pip-tools) | `[D]` | Reproducible installs |
| Local model runtimes | Ollama / vLLM / llama.cpp (OpenAI-compatible), Argos/LibreTranslate | `[U]` per deployment | Optional; licensing checked per model |

## 4. Data and infrastructure

| Component | Baseline | Evidence | Notes |
|---|---|---|---|
| PostgreSQL | 18.7 | `[V]` | Durable store |
| Redis | 8.12.2 | `[V]` | Ephemeral only; Valkey-compatible path allowed |
| Object storage | S3-compatible or local filesystem adapter | `[D]` | MinIO/FS acceptable; private access |
| SMTP | operator-provided relay | `[D]` | Required for verification/reset; dev logs link |
| Google OAuth | Google Identity | `[C]` | Optional login method |
| Reverse proxy / TLS | operator choice | `[D]` | TLS 1.2+, HSTS, SSE-safe (no buffering) |

## 5. Contract/tooling versions

| Tool | Baseline | Notes |
|---|---|---|
| OpenAPI | 3.1 | `supporting/openapi.yaml` |
| Docker / Compose | resolve at kickoff | Local + CI |
| GitHub Actions | resolve at kickoff | Pin actions by SHA where practical |
| Playwright | resolve at kickoff | Chromium channels for E2E |
| axe-core | resolve at kickoff | Accessibility gate |

## 6. Compatibility and support matrix

| Target | Support | Constraint |
|---|---|---|
| Chrome desktop (MV3) | Supported | Reference browser |
| Edge desktop (Chromium) | Supported | Same MV3 APIs |
| Brave desktop | Supported with caveat | Vault requires `brave://flags/#file-system-access-api` |
| Comet desktop (Chromium) | Supported | Verify capture/vault during smoke |
| Firefox | Not supported at launch | File System Access/MV3 differences |
| Safari | Not supported at launch | Same |
| Mobile browsers | Not supported | Desktop extension product |

## 7. Re-resolution policy

1. At each stage kickoff, re-resolve exact patch/minor versions within the frozen major lines and update lockfiles/BOMs.
2. Run the full unit/contract/integration suite after any version change; record the change and result.
3. Do not silently take a new major version. A major upgrade needs a superseding decision in `10-architecture-decisions.md` and a compatibility test plan.
4. AI model artifacts are not bundled. Record the exact model identifier/revision used by an operator deployment; model licensing is checked before adoption.
5. A version marked `[U]` blocks only the dependent stage, not unrelated work; resolve it before that stage's gate.

## 8. Explicit non-claims

- No provider price, plan or quota is asserted here.
- No browser version beyond the observed Chrome 159 is claimed as tested.
- No AI model quality/benchmark claim is made; adapters are provider-independent and quality varies.
- No claim is made that these are the latest releases on any future date.
