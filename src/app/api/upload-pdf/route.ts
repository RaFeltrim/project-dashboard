import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../../../server/auth";
import { extractTextFromPDF } from "../../../lib/parsers/pdfParser";
import { PrismaClient, MotorType, InvoiceStatus, ImportBatchStatus, ImportSourceType, Prisma } from "@prisma/client";
import { checkImportDuplicate, duplicateImportMessage, registerImportBatch } from "../../../server/importBatch";
import { callGeminiJSON } from "../../../lib/integrations/gemini";
import { NUBANK_RATEIO_SYSTEM_PROMPT, buildNubankPrompt, NUBANK_SCHEMA } from "../../../lib/ai/nubank-prompt";
import { SANTANDER_SYSTEM_PROMPT, buildSantanderPrompt, SANTANDER_SCHEMA } from "../../../lib/ai/santander-prompt";
import { Schema } from "@google/generative-ai";
import { MAX_UPLOAD_BYTES, MAX_PDF_TEXT_CHARS, UPLOAD_RATE_LIMIT, truncateForStorage } from "../../../lib/limits";
import { consumeRateLimit } from "../../../lib/rateLimit";

const prisma = new PrismaClient();

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Rate limit por usuário: cada upload dispara parse + chamada de IA.
    const rate = consumeRateLimit(`upload:${userId}`, UPLOAD_RATE_LIMIT);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Muitos uploads em pouco tempo. Aguarde e tente de novo." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
      );
    }

    // Teto de tamanho antes de ler o body inteiro (multipart tem overhead).
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (contentLength > MAX_UPLOAD_BYTES + 64 * 1024) {
      return NextResponse.json(
        { error: `Arquivo muito grande. Limite de ${MAX_UPLOAD_BYTES / (1024 * 1024)} MiB por PDF.` },
        { status: 413 },
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const motor = formData.get("motor") as MotorType | null;
    const personalExpenses = formData.get("personalExpenses") as string | null;

    if (!file || !motor) {
      return NextResponse.json({ error: "Missing file or motor" }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "Arquivo vazio" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `Arquivo muito grande. Limite de ${MAX_UPLOAD_BYTES / (1024 * 1024)} MiB por PDF.` },
        { status: 413 },
      );
    }
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: "Envie um arquivo PDF" }, { status: 400 });
    }
    if (personalExpenses && personalExpenses.length > 2_000) {
      return NextResponse.json({ error: "Texto de gastos pessoais muito longo" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const fileName = file.name;

    // Idempotência (#10): mesmo PDF já importado bloqueia antes da IA.
    const duplicateCheck = await checkImportDuplicate(prisma, userId, buffer);
    if (duplicateCheck.isDuplicate) {
      return NextResponse.json(
        { error: duplicateImportMessage(duplicateCheck) },
        { status: 409 },
      );
    }
    
    let parsedData: unknown = null;
    let status: InvoiceStatus = InvoiceStatus.PENDING;
    let errorMessage: string | null = null;

    // Extract text from PDF
    const pdfText = await extractTextFromPDF(buffer);

    if (!pdfText || pdfText.trim().length < 10) {
      status = InvoiceStatus.ERROR;
      errorMessage = "Não foi possível extrair texto do PDF. O arquivo pode estar protegido ou ser um PDF de imagem.";
    } else if (pdfText.length > MAX_PDF_TEXT_CHARS) {
      // Não manda texto gigante p/ IA nem parseia parcial silenciosamente.
      status = InvoiceStatus.ERROR;
      errorMessage = `PDF com texto acima do limite (${MAX_PDF_TEXT_CHARS} caracteres). Envie só a fatura do mês.`;
    } else {
      // Choose prompt based on motor
      let systemPrompt: string;
      let userPrompt: string;
      let responseSchema: Schema | undefined = undefined;

      if (motor === MotorType.SANTANDER) {
        systemPrompt = SANTANDER_SYSTEM_PROMPT;
        userPrompt = buildSantanderPrompt(pdfText);
        responseSchema = SANTANDER_SCHEMA;
      } else if (motor === MotorType.NUBANK_RATEIO) {
        systemPrompt = NUBANK_RATEIO_SYSTEM_PROMPT;
        userPrompt = buildNubankPrompt(pdfText, personalExpenses || undefined);
        responseSchema = NUBANK_SCHEMA;
      } else {
        return NextResponse.json({ error: "Motor não suportado para PDF" }, { status: 400 });
      }

      try {
        const result = (await callGeminiJSON(systemPrompt, userPrompt, responseSchema)) as Record<string, unknown>;
        
        if (motor === MotorType.SANTANDER && Array.isArray(result?.items)) {
          parsedData = result.items;
          status = InvoiceStatus.PARSED;
        } else if (motor === MotorType.NUBANK_RATEIO && Array.isArray(result?.itens)) {
          parsedData = result; // Store entire object
          status = InvoiceStatus.PARSED;
        } else {
          status = InvoiceStatus.ERROR;
          errorMessage = "A IA não retornou o esquema JSON esperado";
        }
      } catch (aiErr) {
        status = InvoiceStatus.ERROR;
        const msg = aiErr instanceof Error ? aiErr.message : "Erro desconhecido";
        errorMessage = "Erro na IA: " + msg;
      }
    }

    const batch = await registerImportBatch(prisma, {
      userId,
      sourceType: ImportSourceType.PDF,
      fileName,
      contentSha256: duplicateCheck.contentSha256,
      motor,
      status:
        status === InvoiceStatus.ERROR
          ? ImportBatchStatus.FAILED
          : ImportBatchStatus.COMPLETED,
    });

    // Save to DB (store text extracted, not the raw binary)
    const invoice = await prisma.invoice.create({
      data: {
          userId,
          motor,
        fileName,
        rawContent: truncateForStorage(pdfText || "(PDF sem texto extraído)"),
        status,
        errorMessage,
        importBatchId: batch.id,
        parsedData: parsedData ? (parsedData as Prisma.InputJsonValue) : undefined,
      },
      // Sem rawContent na resposta: a UI usa id/parsedData/errorMessage.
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

    return NextResponse.json(invoice);
  } catch (err) {
    console.error("[upload-pdf] Error:", err);
    const message = err instanceof Error ? err.message : "Erro interno";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
