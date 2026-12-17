import {
  ImportBatchStatus,
  ImportSourceType,
  MotorType,
  PrismaClient,
} from "@prisma/client";
import { sha256ImportContent } from "../lib/ledger/importBatch";

type PrismaLike = Pick<PrismaClient, "importBatch">;

export interface ImportBatchCheck {
  contentSha256: string;
  /** Lote anterior com o mesmo conteúdo, se existir. */
  existing: {
    id: string;
    fileName: string | null;
    status: ImportBatchStatus;
    createdAt: Date;
  } | null;
  /** True quando o mesmo conteúdo já foi importado com sucesso. */
  isDuplicate: boolean;
}

/**
 * Consulta idempotência ANTES de parsear (economiza chamada de IA):
 * mesmo hash já COMPLETED = reimportação bloqueada. Lote FAILED pode
 * ser reprocessado.
 */
export async function checkImportDuplicate(
  prisma: PrismaLike,
  userId: string,
  content: string | Buffer,
): Promise<ImportBatchCheck> {
  const contentSha256 = sha256ImportContent(content);
  const existing = await prisma.importBatch.findUnique({
    where: { userId_contentSha256: { userId, contentSha256 } },
    select: { id: true, fileName: true, status: true, createdAt: true },
  });
  return {
    contentSha256,
    existing,
    isDuplicate: existing?.status === ImportBatchStatus.COMPLETED,
  };
}

/**
 * Registra (ou reutiliza, se era FAILED) o lote da importação.
 * Chamar junto da criação da Invoice, idealmente na mesma transação.
 */
export async function registerImportBatch(
  prisma: PrismaLike,
  input: {
    userId: string;
    sourceType: ImportSourceType;
    fileName?: string | null;
    contentSha256: string;
    billingPeriod?: string | null;
    motor?: MotorType | null;
    status: ImportBatchStatus;
  },
) {
  return prisma.importBatch.upsert({
    where: {
      userId_contentSha256: {
        userId: input.userId,
        contentSha256: input.contentSha256,
      },
    },
    create: input,
    update: {
      sourceType: input.sourceType,
      fileName: input.fileName,
      billingPeriod: input.billingPeriod,
      motor: input.motor,
      status: input.status,
    },
  });
}

export function duplicateImportMessage(check: ImportBatchCheck): string {
  const when = check.existing?.createdAt.toLocaleDateString("pt-BR");
  const file = check.existing?.fileName ? ` (${check.existing.fileName})` : "";
  return `Este conteúdo já foi importado${when ? ` em ${when}` : ""}${file}. Reimportação bloqueada para não duplicar lançamentos.`;
}
