-- ExpenseSection: schema.prisma ja declara MAE e TERCEIROS, mas nenhuma
-- migration adicionou esses valores ao enum do Postgres (init so tem
-- PESSOAL/CASA/PROFISSIONAL). Sem isto, importar dados reais ou confirmar
-- fatura com item de mae/terceiros falha em producao.
ALTER TYPE "ExpenseSection" ADD VALUE IF NOT EXISTS 'MAE';
ALTER TYPE "ExpenseSection" ADD VALUE IF NOT EXISTS 'TERCEIROS';
