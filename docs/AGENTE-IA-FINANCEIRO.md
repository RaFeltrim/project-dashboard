# Agente IA financeiro (por usuário)

Análise de gastos do mês vs limite mensal configurável, isolada por
usuário (tenant). UI em `/agente-ia` (uma coisa por vez: limite →
gasto vs limite → análise).

## Estado: DESLIGADO por padrão ⚠️

A feature nasce atrás da flag `FINANCE_AI_AGENT_ENABLED` (só liga com
o valor exato `true`). **Não ativar antes do merge da frente P0 de
segurança (cron/tenant/IDOR)** — a ordem definida é segurança primeiro,
agente por último. Com a flag desligada, a tela mostra só o aviso e
`setLimit`/`summary`/`analyze` retornam `FORBIDDEN`.

## Isolamento por tenant

- `userId` vem **sempre da sessão** (`ctx.session.user.id`); nenhum
  procedimento aceita `userId` no input/body (anti-IDOR).
- Todas as queries filtram por esse `userId` (transações, limite, uso).
- Tabelas novas: `MonthlySpendingLimit` (1 por usuário) e
  `AiAgentUsage` (contador de chamadas por usuário/mês), ambas com FK
  `userId` + `onDelete: Cascade`. Migration
  `20261218180000_agente_ia_limite_mensal` (só cria tabelas).

## Privacidade / dados enviados à IA

Ao Gemini vão **apenas agregados** do mês: receitas, despesas, nº de
lançamentos, limite, % usado, restante, projeção e top-5 categorias
(nome da categoria + total). **Não** vão descrições de lançamentos,
nomes de pessoas, e-mails, ids nem dados de outros usuários.

## Custo (explícito)

- Reaproveita o Gemini **já usado no projeto**: mesma
  `GEMINI_API_KEY` e `GEMINI_MODEL` (padrão atual `gemini-3.6-flash`).
  Nenhuma chave nova, nenhuma contratação nova neste PR.
- Preço de referência do modelo padrão (paid tier, dez/2026):
  US$ 0,75 / 1M tokens de entrada e US$ 3,75 / 1M de saída, dobrando
  para US$ 1,50 / US$ 7,50 em 01/01/2027. Existe free tier com limites
  por projeto (ver AI Studio) — **atenção**: no free tier o Google pode
  usar o conteúdo enviado para melhorar produtos; decidir o tier antes
  de ativar, mesmo enviando só agregados.
- Cada análise é um prompt pequeno (agregados, ~centenas de tokens):
  custo por chamada na casa de frações de centavo de dólar no paid tier.
- Teto de custo embutido: `FINANCE_AI_MONTHLY_CALL_LIMIT` chamadas
  IA por usuário/mês (padrão **20**, máximo 500), contado no mês
  corrente da chamada. Teto atingido, sem chave ou erro do provedor ⇒
  análise determinística local (custo zero), sinalizada na UI.
- A chamada só acontece sob demanda (botão "Analisar meu mês"); o
  resumo gasto-vs-limite é determinístico e não chama API.

## Ativação (depois do merge da frente de segurança)

1. Merge deste PR + migration aplicada no banco (Neon/Vercel).
2. Confirmar que a frente P0 (cron/tenant/IDOR) está mergeada e no ar.
3. Decidir free tier vs paid tier do Gemini (privacidade/custo acima).
4. Na Vercel (Production): `FINANCE_AI_AGENT_ENABLED=true` e, se quiser
   outro teto, `FINANCE_AI_MONTHLY_CALL_LIMIT=<n>`. Redeploy.
5. Testar com 2 usuários: cada um só vê o próprio limite/gastos/uso;
   tentar `userId` no body não muda nada (campo ignorado/rejeitado).
6. Para desligar: remover a flag (ou valor ≠ `true`) e redeploy.

## Limitações conhecidas

- Projeção é linear (gasto/dia × dias do mês); não prevê faturas futuras.
- Contador de chamadas usa transação simples; sob concorrência extrema
  pode passar 1 chamada do teto (impacto: fração de centavo).
- Análise é consultiva sobre gasto vs limite; não é recomendação de
  investimento.
