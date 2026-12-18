# Limites, rate limit e teste de carga local

Frente LIMITES. Constantes em `src/lib/limits.ts`, rate limit em
`src/lib/rateLimit.ts`, timeouts em `src/lib/timeout.ts`.

## O que passou a ter teto

| Superfície | Antes | Agora |
|---|---|---|
| `POST /api/upload-pdf` | sem limite de tamanho/rate | 4 MiB (413), só PDF, 10 uploads/10 min por usuário (429 + `Retry-After`), texto extraído > 200 mil caracteres vira erro explícito (não vai para a IA), resposta sem `rawContent` |
| `invoice.uploadAndParse` (tRPC) | `content` sem limite | teto de caracteres equivalente a 4 MiB em base64, mesmo rate limit do upload, resposta sem `rawContent` |
| `invoice.getParsedInvoice` | devolvia `rawContent` inteiro | `select` sem `rawContent` (telas usam `parsedData`) |
| `invoice.confirmInvoice` | array sem teto | máx. 1.000 itens, descrição ≤ 500 caracteres |
| Login (Credentials/bcrypt) | tentativas ilimitadas | 5 falhas/15 min por e-mail+IP bloqueiam antes do bcrypt; sucesso zera; e-mail/senha com teto de tamanho |
| Dashboard `getConsolidatedData` | histórico inteiro + invoices com `rawContent`/`parsedData` | transações com `select` mínimo e teto de 5.000 (retorna `transactionsTruncated: true` se cortar), faturas pendentes ≤ 50 sem `rawContent`, próximos débitos ≤ 50, histórico ≤ 60 meses/20 anos, Pluggy só com saldos |
| Cron `process-invoices` | sequencial até estourar 60s | orçamento de 50s com checkpoint (para e marca `partial: true`; resto fica para a próxima rodada), máx. 20 e-mails por fonte, anexo > 4 MiB ignorado com log, `rawContent` truncado com marca |
| Cron `sync-open-finance` | todos os itens, sem orçamento | máx. 50 itens/rodada, orçamento de 50s, `partial: true` se cortar |
| Gemini | sem timeout, prompt sem teto | timeout 45s, prompt > 250 mil caracteres recusado |
| Pluggy | sem timeout | timeout 15s por chamada |
| Mercado Pago | `fetch` sem timeout/sem `limit` | `AbortSignal.timeout` 10s, `limit=100` |
| Gmail | sem timeout, lista sem `maxResults` | timeout 15s por chamada, `maxResults` limitado |
| OpenAI (deprecado/sem uso) | sem timeout | `timeout: 15s`, `maxRetries: 1` se um dia religar |
| `fastChat.process` | mensagem sem teto | ≤ 200 caracteres |
| `next.config` serverActions | `bodySizeLimit: 10mb` | `4mb` (alinhado ao upload) |

## Limitação conhecida do rate limit (serverless)

O contador é **em memória da instância** da função: cada instância
(cold start/escala) tem o seu e ele zera quando a instância morre.
Freia brute force/flood óbvio numa instância quente, mas **não** é
limite global/distribuído. Evolução, se um dia precisar: store
compartilhado (Upstash Redis/Vercel KV — serviço externo, avaliar
custo antes; nada contratado aqui).

Idem `withTimeout`: libera a função no prazo, mas não cancela a
requisição dentro do SDK do provedor (Gemini/Pluggy/Gmail). No
`fetch` direto (Mercado Pago) o cancelamento é real via
`AbortSignal.timeout`.

## Smoke de carga com k6 (só local)

Nunca rodar contra produção/Vercel/Neon — o script recusa qualquer
`BASE_URL` fora de `localhost`/`127.0.0.1`.

Pré-requisito: [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)
(gratuito/open-source; instalar por fora, não é dependência do projeto).

```bash
# 1) app local com banco local/mock (nunca a DATABASE_URL de produção)
npm run dev

# 2) em outro terminal
k6 run tests/load/smoke.js
# ou: npm run test:load:smoke
# ou: BASE_URL=http://localhost:3000 k6 run tests/load/smoke.js
```

Perfil: 2 VUs por 30s batendo em `/login`, `/api/auth/csrf` e `/`
(sem sessão). Thresholds: erro < 5%, p95 < 2s. É smoke para pegar
regressão grosseira, não teste de estresse — subir VUs/duração só
contra ambiente local descartável, nunca contra produção.
