import { NextRequest, NextResponse } from "next/server";
import { GmailService } from "../../../../server/services/gmailService";
import { extractTextFromPDF } from "../../../../lib/parsers/pdfParser";
import { PrismaClient, MotorType, InvoiceStatus, ImportBatchStatus, ImportSourceType, Prisma } from "@prisma/client";
import { checkImportDuplicate, registerImportBatch } from "../../../../server/importBatch";
import { callGeminiJSON } from "../../../../lib/integrations/gemini";
import { NUBANK_RATEIO_SYSTEM_PROMPT, buildNubankPrompt, NUBANK_SCHEMA } from "../../../../lib/ai/nubank-prompt";
import { SANTANDER_SYSTEM_PROMPT, buildSantanderPrompt, SANTANDER_SCHEMA } from "../../../../lib/ai/santander-prompt";
import { CRON_TIME_BUDGET_MS, MAX_UPLOAD_BYTES, truncateForStorage } from "../../../../lib/limits";
import { isAuthorizedCronRequest } from "../../../../lib/cronAuth";

const prisma = new PrismaClient();

// Vercel Cron Functions max duration
export const maxDuration = 60; 

export async function GET(req: NextRequest) {
  // Fail-closed: sem CRON_SECRET válido, não dispara Gmail/Gemini/faturas.
  if (!isAuthorizedCronRequest(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const gmailService = new GmailService();

    // 1. Pegar o usuário admin (assumindo rafael@financehub.local)
    const adminUser = await prisma.user.findUnique({
      where: { email: 'rafael@financehub.local' },
    });

    if (!adminUser) {
      return NextResponse.json({ error: "Admin user not found" }, { status: 404 });
    }

    const processedLogs: string[] = [];
    // Orçamento de tempo: para antes dos 60s do maxDuration e deixa o
    // resto para a próxima execução (checkpoint = invoice já criada /
    // e-mail marcado como lido; nada é processado pela metade sem registro).
    const deadline = Date.now() + CRON_TIME_BUDGET_MS;
    let partial = false;

    // ============================================
    // PROCESSAR NUBANK (Mãe: gislainefeltrim@gmail.com)
    // ============================================
    const nubankEmails = await gmailService.listMessages('from:gislainefeltrim@gmail.com has:attachment');
    for (const msg of nubankEmails) {
      if (Date.now() >= deadline) { partial = true; break; }
      if (!msg.id) continue;

      const fileName = `Nubank_Gmail_${msg.id}.pdf`;
      const existing = await prisma.invoice.findFirst({ where: { fileName } });
      if (existing) continue; // Pula se já importou

      const fullMsg = await gmailService.getMessageDetails(msg.id);
      const pdfBuffer = await gmailService.getPdfAttachment(fullMsg.id!, fullMsg.payload!);
      if (pdfBuffer && pdfBuffer.length > MAX_UPLOAD_BYTES) {
        processedLogs.push(`Ignorado (PDF acima do limite): ${fileName}`);
      } else if (pdfBuffer) {
        // Idempotência (#10): mesmo PDF já importado é pulado.
        const duplicateCheck = await checkImportDuplicate(prisma, adminUser.id, pdfBuffer);
        if (duplicateCheck.isDuplicate) continue;
        const pdfText = await extractTextFromPDF(pdfBuffer);
        
        let parsedData: unknown = null;
        let status: InvoiceStatus = InvoiceStatus.PENDING;
        let errorMessage: string | null = null;

        if (!pdfText || pdfText.trim().length < 10) {
          status = InvoiceStatus.ERROR;
          errorMessage = "Não foi possível extrair texto do PDF Nubank via Gmail.";
        } else {
          try {
            const userPrompt = buildNubankPrompt(pdfText, undefined); // Personal expenses opcional aqui
            const result = (await callGeminiJSON(NUBANK_RATEIO_SYSTEM_PROMPT, userPrompt, NUBANK_SCHEMA)) as Record<string, unknown>;
            if (Array.isArray(result?.itens)) {
              parsedData = result;
              status = InvoiceStatus.PARSED;
            } else {
              status = InvoiceStatus.ERROR;
              errorMessage = "IA não retornou itens válidos para Nubank.";
            }
          } catch (err) {
            status = InvoiceStatus.ERROR;
            errorMessage = "Erro na IA (Nubank): " + (err instanceof Error ? err.message : String(err));
          }
        }

        const batch = await registerImportBatch(prisma, {
          userId: adminUser.id,
          sourceType: ImportSourceType.PDF,
          fileName,
          contentSha256: duplicateCheck.contentSha256,
          motor: MotorType.NUBANK_RATEIO,
          status: status === InvoiceStatus.ERROR ? ImportBatchStatus.FAILED : ImportBatchStatus.COMPLETED,
        });
        await prisma.invoice.create({
          data: {
            userId: adminUser.id,
            motor: MotorType.NUBANK_RATEIO,
            fileName,
            rawContent: truncateForStorage(pdfText || "(Sem texto extraído)"),
            status,
            errorMessage,
            importBatchId: batch.id,
            parsedData: parsedData ? (parsedData as Prisma.InputJsonValue) : undefined,
          },
        });

        // Marcar como lido
        await gmailService.markAsRead(msg.id!);
        processedLogs.push(`Processado Nubank MsgID: ${msg.id}`);
      }
    }

    // ============================================
    // PROCESSAR SANTANDER
    // ============================================
    const santanderEmails = partial
      ? []
      : await gmailService.listMessages('from:faturaporemail@santander.com.br has:attachment');
    for (const msg of santanderEmails) {
      if (Date.now() >= deadline) { partial = true; break; }
      if (!msg.id) continue;

      const fileName = `Santander_Gmail_${msg.id}.pdf`;
      const existing = await prisma.invoice.findFirst({ where: { fileName } });
      if (existing) continue; // Pula se já importou

      const fullMsg = await gmailService.getMessageDetails(msg.id);
      const pdfBuffer = await gmailService.getPdfAttachment(fullMsg.id!, fullMsg.payload!);
      if (pdfBuffer && pdfBuffer.length > MAX_UPLOAD_BYTES) {
        processedLogs.push(`Ignorado (PDF acima do limite): ${fileName}`);
      } else if (pdfBuffer) {
        const duplicateCheck = await checkImportDuplicate(prisma, adminUser.id, pdfBuffer);
        if (duplicateCheck.isDuplicate) continue;
        // Usa a senha definida no ENV (o CPF)
        const password = process.env.SANTANDER_INVOICE_PASSWORD; 
        const pdfText = await extractTextFromPDF(pdfBuffer, password);
        
        let parsedData: unknown = null;
        let status: InvoiceStatus = InvoiceStatus.PENDING;
        let errorMessage: string | null = null;

        if (!pdfText || pdfText.trim().length < 10) {
          status = InvoiceStatus.ERROR;
          errorMessage = "Não foi possível extrair texto do PDF Santander. Senha incorreta?";
        } else {
          try {
            const userPrompt = buildSantanderPrompt(pdfText);
            const result = (await callGeminiJSON(SANTANDER_SYSTEM_PROMPT, userPrompt, SANTANDER_SCHEMA)) as Record<string, unknown>;
            if (Array.isArray(result?.items)) {
              parsedData = result.items;
              status = InvoiceStatus.PARSED;
            } else {
              status = InvoiceStatus.ERROR;
              errorMessage = "IA não retornou itens válidos para Santander.";
            }
          } catch (err) {
            status = InvoiceStatus.ERROR;
            errorMessage = "Erro na IA (Santander): " + (err instanceof Error ? err.message : String(err));
          }
        }

        const batch = await registerImportBatch(prisma, {
          userId: adminUser.id,
          sourceType: ImportSourceType.PDF,
          fileName,
          contentSha256: duplicateCheck.contentSha256,
          motor: MotorType.SANTANDER,
          status: status === InvoiceStatus.ERROR ? ImportBatchStatus.FAILED : ImportBatchStatus.COMPLETED,
        });
        await prisma.invoice.create({
          data: {
            userId: adminUser.id,
            motor: MotorType.SANTANDER,
            fileName,
            rawContent: truncateForStorage(pdfText || "(Sem texto extraído)"),
            status,
            errorMessage,
            importBatchId: batch.id,
            parsedData: parsedData ? (parsedData as Prisma.InputJsonValue) : undefined,
          },
        });

        // Marcar como lido
        await gmailService.markAsRead(msg.id!);
        processedLogs.push(`Processado Santander MsgID: ${msg.id}`);
      }
    }

    return NextResponse.json({ success: true, partial, processedLogs });

  } catch (error) {
    console.error("[cron/process-invoices] Error:", error);
    return NextResponse.json({ error: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
