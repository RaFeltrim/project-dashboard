# Testes no CI

## O que roda no CI (`.github/workflows/ci.yml`)

| Job | O que faz |
| --- | --- |
| `test` | `tsc --noEmit`, ESLint, Vitest (`npm test`) e build de produção |
| `e2e-smoke` | Postgres 16 efêmero → `prisma migrate deploy` → seed fictício → build → Playwright smoke |

## Unitários (Vitest)

`npm test` executa `src/tests/unit/**/*.spec.ts`, incluindo:

- `cronSecurity.spec.ts` — segurança dos endpoints `/api/cron/*`
  (401 sem/com secret errado, fail-closed sem `CRON_SECRET`, secret
  correto passa da autenticação). Prisma mockado, sem banco real.
  Substitui o antigo `tests/api/cron.test.ts`, que ficava fora do
  `include` do Vitest e nunca executava.
- `dashboard.spec.ts` / `installments.spec.ts` — testam a lógica real
  extraída para `src/lib/ledger/dashboard.ts` e
  `src/lib/ledger/installments.ts` (usada pelos routers tRPC). Antes
  esses arquivos reimplementavam a lógica inline no próprio teste
  (tautológicos: passavam mesmo com a produção quebrada).

## E2E smoke hermético

`npm run test:e2e:smoke` roda só `src/tests/e2e/smoke.spec.ts`
(+ `auth.setup.ts`): login pelo perfil rápido
`rafael@financehub.local`, Home/Visão Geral + card Caixinhas,
`/fontes`, `/categorias` e `/gestao/caixinhas`, conferindo os dados
do seed fictício (`prisma/seed.ts`: 6 fontes, 23 categorias).

Credenciais vêm do ambiente — nunca hardcoded:

- `E2E_EMAIL` (default `rafael@financehub.local`)
- `E2E_PASSWORD` (obrigatória; no CI é fictícia e igual ao
  `ADMIN_PASSWORD` usado no seed do job)

Para rodar localmente contra um banco de dev:

```bash
DATABASE_URL=... DIRECT_URL=... ADMIN_PASSWORD=dev npx prisma migrate deploy
DATABASE_URL=... DIRECT_URL=... ADMIN_PASSWORD=dev npx prisma db seed
E2E_PASSWORD=dev npm run test:e2e:smoke
```

## Fora do CI (restante documentado)

Os outros specs em `src/tests/e2e/` (`suite_completa`,
`rodadas_*`, `dashboard*`, `nubank_rateio`, `santander_target_month`)
**não** rodam no CI: eles assumem dados reais já cadastrados
(faturas, motores, caixinhas existentes) e vários fazem mutações
(criar caixinha, aportar, criar parcelas). Rodá-los no CI exigiria
seed específico por fluxo + limpeza entre testes. Até lá, são suíte
manual/local contra ambiente de dev (`E2E_PASSWORD=... npm run test:e2e`),
nunca contra produção.
