# Casa compartilhada (household) + Pix + Gustavo

Camada da casa para Rafael + Gustavo, cada um com login próprio.
Dados pessoais (transações, fontes, caixinhas) continuam isolados por
usuário — o household só compartilha as **contas da casa** e as chaves
Pix mascaradas dos membros.

## O que existe

- Tabelas novas (migration `20261220030000_household_pix`, só cria):
  `Household`, `HouseholdMember` (OWNER/MEMBER), `HouseholdBill`
  (conta do mês, total + vencimento), `HouseholdBillShare` (parte de
  cada um: valor devido, pago, quando, banco de origem) e `PixKey`
  (uma por banco do usuário).
- Tela `/casa`: membros, dashboard do mês (total/pago/pendente/minha
  parte), nova conta com rateio igual (centavos fecham exato), cada um
  marca **só a própria parte** como paga informando o próprio banco,
  e chaves Pix da casa mascaradas com botão Mostrar.
- Router `household`: `userId` sempre da sessão; conta da casa só para
  membros; banco de origem precisa ser do próprio usuário; só o OWNER
  adiciona membro (usuário já precisa existir).

## Chave Pix (criptografada/mascarada)

- Guardada com AES-256-GCM; a chave de criptografia é a env
  `PIX_ENCRYPTION_KEY` (base64 de 32 bytes), fora do banco.
  Gerar uma: `openssl rand -base64 32` e cadastrar na Vercel/cofre —
  **nunca** no código, chat ou log. Sem ela, salvar Pix falha fechado.
- Listagens mostram só a máscara (ex.: `r***@dominio`, `***01`).
- O valor puro só sai no `revealPixKey`, para o dono ou co-membro da
  mesma casa (uso: pagar a parte dele). Nunca é logado.
- Trocar `PIX_ENCRYPTION_KEY` invalida as chaves gravadas (re-cadastrar).

## Gustavo (seed seguro)

Nada de senha/e-mail literal. Com os valores só no ambiente/cofre:

```bash
GUSTAVO_EMAIL=<email-real-do-gustavo> \
GUSTAVO_PASSWORD=<senha-12+-chars> \
npx tsx scripts/seed-users.ts
```

- Cria/atualiza o Gustavo (login próprio) e garante o household
  Rafael (OWNER) + Gustavo (MEMBER), idempotente.
- `ADMIN_PASSWORD` é opcional: sem ela, a senha do Rafael **não** é
  alterada. Com ela, redefine (mínimo 12 caracteres).
- Pré-requisito em produção: migration aplicada (`prisma migrate
  deploy` manual — o build da Vercel não roda migrations).

## Checklist de ativação (Rafael)

1. Merge com CI verde + ok do Rafael.
2. `prisma migrate deploy` no Neon de produção + conferir tabelas novas.
3. `PIX_ENCRYPTION_KEY` na Vercel (Production) + redeploy.
4. Seed do Gustavo com e-mail/senha via cofre (acima).
5. Testar com os 2 logins: cada um vê só os próprios dados pessoais;
   os dois veem a mesma conta da casa; cada um só marca a própria parte.
