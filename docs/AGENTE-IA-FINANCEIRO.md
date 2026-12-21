# Agente IA financeiro (por usuário)

Análise de gastos do mês vs limite mensal configurável, isolada por
usuário (tenant). UI em `/agente-ia` (uma coisa por vez: limite →
gasto vs limite → análise).

## Estado: DESLIGADO por padrão ⚠️ (dois gates)

1. `FINANCE_AI_AGENT_ENABLED=true` liga a tela/resumo/análise **local**
   (determinística, custo zero). Com a flag desligada, a tela mostra só
   o aviso e `setLimit`/`summary`/`analyze` retornam `FORBIDDEN`.
2. `FINANCE_AI_GEMINI_COST_ACK=true` é o **ok explícito de
   custo/privacidade** do Rafael para chamar o Gemini (decisão free
   tier vs paid tier abaixo). Sem ele, mesmo com a flag ligada e chave
   presente, **nenhuma chamada ao Gemini acontece** — a análise cai
   para a local e a UI avisa. A frente P0 de segurança já foi mergeada
   (#34); o que falta para o Gemini é só este ok de custo.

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

## Ativação

1. Merge com CI verde + ok do Rafael; migration do agente já aplicada
   em produção (conferir antes: build da Vercel não roda migrations).
2. **Decisão do Rafael (custo/privacidade): free tier** (grátis, mas o
   Google pode usar o conteúdo — só agregados — para melhorar produtos)
   **vs paid tier** (frações de centavo/chamada nos preços acima, sem
   uso para treino). Sem essa decisão, não setar o ack.
3. Na Vercel (Production): `FINANCE_AI_AGENT_ENABLED=true` (libera
   tela + análise local). Para o Gemini, somar
   `FINANCE_AI_GEMINI_COST_ACK=true` e, se quiser outro teto,
   `FINANCE_AI_MONTHLY_CALL_LIMIT=<n>` (padrão 20/usuário/mês).
   Redeploy.
4. Testar com 2 usuários: cada um só vê o próprio limite/gastos/uso;
   tentar `userId` no body não muda nada (campo ignorado/rejeitado).
5. Para desligar o Gemini mantendo o local: remover o ack. Para
   desligar tudo: remover `FINANCE_AI_AGENT_ENABLED`. Redeploy.

## Limitações conhecidas

- Projeção é linear (gasto/dia × dias do mês); não prevê faturas futuras.
- Contador de chamadas usa transação simples; sob concorrência extrema
  pode passar 1 chamada do teto (impacto: fração de centavo).
- Análise é consultiva sobre gasto vs limite; não é recomendação de
  investimento.

## Chave do usuário (BYOK) — decisão Rafael 21/12/2026

Rafael autorizou ligar a IA com a chave inserida por ele ao utilizar.
Provedores: **Gemini** e **Groq** (tier gratuito com limites),
**OpenRouter** e **OpenAI** (podem cobrar por uso — conta/decisão do
usuário, aviso de custo na tela antes de salvar, app não compra nada).

- Na tela `/agente-ia`: escolher provedor → colar chave (campo
  password) → confirmar ciência do custo → Salvar. Status mascarado
  `••••1234`, testar conexão e remover disponíveis.
- Produção: chave criptografada em repouso no banco (AES-256-GCM,
  `PIX_ENCRYPTION_KEY` já existente), por usuário — Gustavo não usa a
  chave do Rafael nem vice-versa. Nunca retornada/logada.
- Local: alternativa `.env.local` com `GEMINI_API_KEY`,
  `GROQ_API_KEY`, `OPENROUTER_API_KEY` ou `OPENAI_API_KEY` (nunca
  commitar). Env de produção não é gravável pelo app, por isso o
  banco cifrado é o equivalente seguro do "env local".
- Sem chave salva: fail-closed, análise local e mensagem pedindo
  inserir a chave. Migration `20261221190000_ia_chave_usuario`
  (build Vercel não roda migration: `prisma migrate deploy` manual
  pós-merge) + `FINANCE_AI_AGENT_ENABLED=true` na Vercel e redeploy.
