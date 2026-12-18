import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { MotorType, InvoiceStatus, InvoiceOrigin, ExpenseSection, ImportBatchStatus, ImportSourceType, Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { checkImportDuplicate, duplicateImportMessage, registerImportBatch } from "../importBatch";
import { diffImportItems } from "../../lib/ledger/importBatch";
import { decimalToCents } from "../../lib/ledger/cumulativeBalance";
import { evaluateReconciliation } from "../../lib/ledger/reconciliation";
import { mapStakeholderToSection } from "../../lib/ledger/dashboard";
import { parseCSV } from "../../lib/parsers/csvParser";
import { extractTextFromPDF } from "../../lib/parsers/pdfParser";
import { callGeminiJSON } from "../../lib/integrations/gemini";
import { NUBANK_RATEIO_SYSTEM_PROMPT, buildNubankPrompt } from "../../lib/ai/nubank-prompt";
import { SANTANDER_SYSTEM_PROMPT, buildSantanderPrompt } from "../../lib/ai/santander-prompt";
import { MAX_UPLOAD_CONTENT_CHARS, MAX_PDF_TEXT_CHARS, UPLOAD_RATE_LIMIT, truncateForStorage } from "../../lib/limits";
import { consumeRateLimit } from "../../lib/rateLimit";

export const invoiceRouter = createTRPCRouter({
  // 1. Receber upload e processar o parser
  uploadAndParse: protectedProcedure
    .input(
      z.object({
        motor: z.nativeEnum(MotorType),
        fileName: z.string().min(1).max(255),
        // Texto da fatura, CSV ou Base64 de PDF — com teto (antes: sem limite).
        content: z.string().min(1).max(MAX_UPLOAD_CONTENT_CHARS),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Mesmo balde do /api/upload-pdf: upload+IA por usuário.
      const rate = consumeRateLimit(`upload:${ctx.session.user.id}`, UPLOAD_RATE_LIMIT);
      if (!rate.allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Muitos uploads em pouco tempo. Aguarde e tente de novo.",
        });
      }
      // Idempotência (#10): mesmo conteúdo já importado bloqueia antes
      // de gastar parse/IA. PDF hasheia os bytes, texto hasheia normalizado.
      const isPdf = input.fileName.endsWith(".pdf");
      const hashContent = isPdf
        ? Buffer.from(input.content, "base64")
        : input.content;
      const duplicateCheck = await checkImportDuplicate(
        ctx.prisma,
        ctx.session.user.id,
        hashContent,
      );
      if (duplicateCheck.isDuplicate) {
        throw new TRPCError({
          code: "CONFLICT",
          message: duplicateImportMessage(duplicateCheck),
        });
      }

      let parsedData: Prisma.InputJsonValue | null = null;
      let status: InvoiceStatus = InvoiceStatus.PENDING;
      let errorMessage: string | null = null;

      try {
        if (input.motor === MotorType.SANTANDER && input.fileName.endsWith(".csv")) {
          parsedData = parseCSV(input.content) as unknown as Prisma.InputJsonValue;
          status = InvoiceStatus.PARSED;
        } else if (input.motor === MotorType.SANTANDER && input.fileName.endsWith(".pdf")) {
          const buffer = Buffer.from(input.content, 'base64');
          const pdfText = await extractTextFromPDF(buffer);
          
          const result = (await callGeminiJSON(SANTANDER_SYSTEM_PROMPT, buildSantanderPrompt(pdfText))) as { items?: unknown[] } | null;
          if (result?.items) {
            parsedData = result.items as unknown as Prisma.InputJsonValue;
            status = InvoiceStatus.PARSED;
          } else {
            status = InvoiceStatus.ERROR;
            errorMessage = "A IA não retornou conteúdo para o Santander";
          }
        } else if (input.motor === MotorType.NUBANK_RATEIO) {
          let textToParse = input.content;
          
          if (input.fileName.endsWith(".pdf")) {
            const buffer = Buffer.from(input.content, 'base64');
            textToParse = await extractTextFromPDF(buffer);
          }

          const result = (await callGeminiJSON(NUBANK_RATEIO_SYSTEM_PROMPT, buildNubankPrompt(textToParse))) as { itens?: unknown[] } | null;
          if (result && result.itens) {
            parsedData = result as unknown as Prisma.InputJsonValue; // Store the ENTIRE object (totals, items, report)
            status = InvoiceStatus.PARSED;
          } else {
            status = InvoiceStatus.ERROR;
            errorMessage = "A IA não retornou o esquema JSON esperado";
          }
        }
      } catch (err: unknown) {
        status = InvoiceStatus.ERROR;
        errorMessage = err instanceof Error ? err.message : String(err);
      }

      const batch = await registerImportBatch(ctx.prisma, {
        userId: ctx.session.user.id,
        sourceType: isPdf ? ImportSourceType.PDF : ImportSourceType.MANUAL,
        fileName: input.fileName,
        contentSha256: duplicateCheck.contentSha256,
        motor: input.motor,
        status:
          status === InvoiceStatus.ERROR
            ? ImportBatchStatus.FAILED
            : ImportBatchStatus.COMPLETED,
      });

      const created = await ctx.prisma.invoice.create({
        data: {
          userId: ctx.session.user.id,
          motor: input.motor,
          fileName: input.fileName,
          rawContent: truncateForStorage(input.content, MAX_PDF_TEXT_CHARS),
          status,
          errorMessage,
          importBatchId: batch.id,
          parsedData: parsedData ? parsedData : undefined,
        },
        // Sem rawContent na resposta (pode ter até o teto de caracteres).
        select: {
          id: true,
          motor: true,
          fileName: true,
          status: true,
          errorMessage: true,
          parsedData: true,
          createdAt: true,
        },
      });
      return created;
    }),

  // 2. Buscar invoice pendente
  getParsedInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.string() }))
    .query(async ({ ctx, input }) => {
      const invoice = await ctx.prisma.invoice.findUnique({
        where: { id: input.invoiceId },
        // Sem rawContent: telas de revisão usam parsedData/status.
        select: {
          id: true,
          userId: true,
          motor: true,
          fileName: true,
          status: true,
          errorMessage: true,
          parsedData: true,
          totalAmount: true,
          userAmount: true,
          dueDate: true,
          billingPeriod: true,
          createdAt: true,
        },
      });
      if (invoice && invoice.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: esta fatura não pertence ao usuário informado.");
      }
      return invoice;
    }),

  // 3. Confirmar a listagem (transformar em transações reais)
  confirmInvoice: protectedProcedure
    .input(
      z.object({
        invoiceId: z.string(),
        targetMonth: z.number().optional(), // 0 a 11
        targetYear: z.number().optional(),
        transactions: z.array(
          z.object({
            date: z.string().max(32),
            description: z.string().max(500),
            amount: z.number(),
            categoryName: z.string().optional(), // Stakeholder name
            vaultId: z.string().optional(),
          })
        ).max(1_000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const invoice = await ctx.prisma.invoice.findUnique({
        where: { id: input.invoiceId }
      });

      if (!invoice) throw new Error("Invoice não encontrada");

      // 🔒 LGPD Security Gate: verificar propriedade da invoice
      if (invoice.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: esta fatura não pertence ao usuário informado.");
      }

      // Idempotência (#10): confirmar de novo duplicaria as transações.
      if (
        invoice.status === InvoiceStatus.CONFIRMED ||
        invoice.status === InvoiceStatus.RECONCILED
      ) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "Esta fatura já foi confirmada; confirmar de novo duplicaria os lançamentos.",
        });
      }

      // Ownership das caixinhas: vaultId vem do cliente; sem esta checagem,
      // dava para abater (e vincular transação) na caixinha de outro usuário.
      const requestedVaultIds = [
        ...new Set(
          input.transactions
            .map((t) => t.vaultId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      if (requestedVaultIds.length > 0) {
        const ownedVaults = await ctx.prisma.vault.findMany({
          where: { id: { in: requestedVaultIds }, userId: ctx.session.user.id },
          select: { id: true },
        });
        if (ownedVaults.length !== requestedVaultIds.length) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Acesso negado: caixinha não pertence ao usuário.",
          });
        }
      }

      // Use a Prisma transaction to ensure Vault deductions are ACID
      return ctx.prisma.$transaction(async (tx) => {
        const createdTxs = [];
        
        for (const t of input.transactions) {
          // Parse data
          let dateObj = new Date();
          if (t.date.includes("/")) {
            const parts = t.date.split("/");
            if (parts.length === 3) {
              dateObj = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
            } else if (parts.length === 2) {
              dateObj = new Date(new Date().getFullYear(), parseInt(parts[1]) - 1, parseInt(parts[0]));
            }
          } else if (t.date.includes(" ")) {
            // Nubank format "10 AGO"
            const parts = t.date.split(" ");
            const months: Record<string, number> = { JAN: 0, FEV: 1, MAR: 2, ABR: 3, MAI: 4, JUN: 5, JUL: 6, AGO: 7, SET: 8, OUT: 9, NOV: 10, DEZ: 11 };
            if (parts.length === 2 && months[parts[1]] !== undefined) {
              dateObj = new Date(new Date().getFullYear(), months[parts[1]], parseInt(parts[0]));
            }
          }

          // Use target date if provided (forces all items to e.g. Sep 1st 2026), else use parsed date
          if (input.targetMonth !== undefined && input.targetYear !== undefined) {
            dateObj = new Date(Date.UTC(input.targetYear, input.targetMonth, 1, 12, 0, 0));
          }

          const sectionVal = mapStakeholderToSection(t.categoryName) as ExpenseSection;

          // Create transaction
          const createdTx = await tx.transaction.create({
            data: {
              userId: ctx.session.user.id,
              motor: invoice.motor,
              section: sectionVal,
              rawDescription: t.description,
              normalizedDescription: t.description,
              amount: t.amount,
              occurredAt: dateObj,
              invoiceId: invoice.id,
              vaultId: t.vaultId,
            }
          });
          createdTxs.push(createdTx);

          // Se escolheu abater da caixinha, reduz o saldo (note que expense normalmente é positiva ou negativa, dependendo da convenção. Assumindo que expenses são POSITIVAS no Nubank, diminuímos o balance)
          // Se for Santander, amount é negativo, então SOMAMOS o amount negativo no saldo (diminui).
          if (t.vaultId) {
            const amountToDeduct = t.amount < 0 ? Math.abs(t.amount) : t.amount;
            // Defesa em profundidade: decremento escopado ao dono;
            // count 0 aborta a transação inteira (rollback).
            const deducted = await tx.vault.updateMany({
              where: { id: t.vaultId, userId: ctx.session.user.id },
              data: { balance: { decrement: amountToDeduct } }
            });
            if (deducted.count !== 1) {
              throw new TRPCError({
                code: "FORBIDDEN",
                message: "Acesso negado: caixinha não pertence ao usuário.",
              });
            }
          }
        }

        // Atualiza Invoice
        await tx.invoice.update({
          where: { id: input.invoiceId },
          data: { status: InvoiceStatus.CONFIRMED },
        });

        return createdTxs;
      });
    }),

  // 4. Faturas recentes com resumo de conciliação
  listRecent: protectedProcedure
    .input(z.object({ limit: z.number().min(1).max(50).default(10) }).optional())
    .query(async ({ ctx, input }) => {
      const invoices = await ctx.prisma.invoice.findMany({
        where: { userId: ctx.session.user.id },
        orderBy: { createdAt: "desc" },
        take: input?.limit ?? 10,
        include: {
          transactions: { select: { amount: true } },
          importBatch: {
            select: { sourceType: true, fileName: true, contentSha256: true, createdAt: true },
          },
        },
      });
      return invoices.map((invoice) => ({
        id: invoice.id,
        motor: invoice.motor,
        fileName: invoice.fileName,
        billingPeriod: invoice.billingPeriod,
        dueDate: invoice.dueDate,
        origin: invoice.origin,
        status: invoice.status,
        importBatch: invoice.importBatch
          ? {
              sourceType: invoice.importBatch.sourceType,
              fileName: invoice.importBatch.fileName,
              contentSha256Short: invoice.importBatch.contentSha256.slice(0, 8),
              importedAt: invoice.importBatch.createdAt,
            }
          : null,
        reconciliation: evaluateReconciliation({
          statementTotalCents:
            invoice.totalAmount === null ? null : decimalToCents(invoice.totalAmount),
          lineAmountsCents: invoice.transactions.map((t) => decimalToCents(t.amount)),
          origin: invoice.origin,
        }),
      }));
    }),

  // 5. Atualizar metadados da fatura (vencimento, total oficial, origem)
  updateMeta: protectedProcedure
    .input(
      z.object({
        invoiceId: z.string(),
        dueDate: z.string().datetime().nullable().optional(),
        totalAmount: z.number().nullable().optional(),
        origin: z.nativeEnum(InvoiceOrigin).optional(),
        billingPeriod: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const invoice = await ctx.prisma.invoice.findUnique({
        where: { id: input.invoiceId },
      });
      if (!invoice) throw new Error("Invoice não encontrada");
      if (invoice.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: esta fatura não pertence ao usuário informado.");
      }
      return ctx.prisma.invoice.update({
        where: { id: input.invoiceId },
        data: {
          dueDate:
            input.dueDate === undefined
              ? undefined
              : input.dueDate === null
                ? null
                : new Date(input.dueDate),
          totalAmount: input.totalAmount,
          origin: input.origin,
          billingPeriod: input.billingPeriod,
        },
      });
    }),

  // 6. Vincular transações existentes à fatura
  linkTransactions: protectedProcedure
    .input(
      z.object({
        invoiceId: z.string(),
        transactionIds: z.array(z.string()).min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const invoice = await ctx.prisma.invoice.findUnique({
        where: { id: input.invoiceId },
      });
      if (!invoice) throw new Error("Invoice não encontrada");
      if (invoice.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: esta fatura não pertence ao usuário informado.");
      }
      const result = await ctx.prisma.transaction.updateMany({
        where: { id: { in: input.transactionIds }, userId: ctx.session.user.id },
        data: { invoiceId: invoice.id },
      });
      return { linked: result.count };
    }),

  // 7. Conciliar: só com divergência zero e origem ORIGINAL
  reconcile: protectedProcedure
    .input(z.object({ invoiceId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const invoice = await ctx.prisma.invoice.findUnique({
        where: { id: input.invoiceId },
        include: { transactions: { select: { amount: true } } },
      });
      if (!invoice) throw new Error("Invoice não encontrada");
      if (invoice.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: esta fatura não pertence ao usuário informado.");
      }
      const reconciliation = evaluateReconciliation({
        statementTotalCents:
          invoice.totalAmount === null ? null : decimalToCents(invoice.totalAmount),
        lineAmountsCents: invoice.transactions.map((t) => decimalToCents(t.amount)),
        origin: invoice.origin,
      });
      if (!reconciliation.canReconcile) {
        const messages = {
          RECONSTRUCTED_ORIGIN:
            "Fatura reconstruída sem documento original nunca pode ser conciliada.",
          MISSING_STATEMENT_TOTAL:
            "Informe o total oficial da fatura antes de conciliar.",
          DIVERGENCE: `Divergência de ${reconciliation.divergenceCents} centavos entre as linhas e o total oficial; conciliação bloqueada.`,
        } as const;
        throw new Error(messages[reconciliation.blockReason ?? "DIVERGENCE"]);
      }
      const updated = await ctx.prisma.invoice.update({
        where: { id: input.invoiceId },
        data: { status: InvoiceStatus.RECONCILED },
      });
      return { invoice: updated, reconciliation };
    }),

  // 8. Preview de importação: novos x duplicados x sem dono (#10)
  previewDuplicates: protectedProcedure
    .input(
      z.object({
        transactions: z.array(
          z.object({
            date: z.string(),
            description: z.string(),
            amount: z.number(),
            categoryName: z.string().optional(),
          }),
        ),
      }),
    )
    .query(async ({ ctx, input }) => {
      const existing = await ctx.prisma.transaction.findMany({
        where: { userId: ctx.session.user.id },
        select: {
          normalizedDescription: true,
          amount: true,
          occurredAt: true,
          installmentIndex: true,
          installmentCount: true,
        },
      });
      const diff = diffImportItems(
        input.transactions.map((t) => ({
          description: t.description,
          amountCents: Math.round(t.amount * 100),
          // dd/mm/yyyy -> ISO para casar com occurredAt; outros formatos
          // (ex. "10 AGO") ficam como estão e podem não casar no diff.
          date: /^\d{2}\/\d{2}\/\d{4}$/.test(t.date)
            ? `${t.date.slice(6)}-${t.date.slice(3, 5)}-${t.date.slice(0, 2)}`
            : t.date,
          categoryName: t.categoryName ?? null,
        })),
        existing.map((t) => ({
          description: t.normalizedDescription,
          amountCents: decimalToCents(t.amount),
          date: t.occurredAt.toISOString().slice(0, 10),
          installmentIndex: t.installmentIndex,
          installmentCount: t.installmentCount,
        })),
      );
      return {
        newCount: diff.newItems.length,
        duplicateCount: diff.duplicateItems.length,
        pendingOwnerCount: diff.pendingOwnerItems.length,
        duplicateItems: diff.duplicateItems,
        pendingOwnerItems: diff.pendingOwnerItems,
      };
    }),
});
