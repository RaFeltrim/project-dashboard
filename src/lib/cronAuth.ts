import { timingSafeEqual } from "crypto";

/**
 * Autorização dos crons (Vercel Cron envia `Authorization: Bearer $CRON_SECRET`).
 *
 * Fail-closed: sem CRON_SECRET configurado, NENHUMA requisição passa.
 * Antes, comparar com 'Bearer ' + CRON_SECRET aceitava
 * literalmente "Bearer undefined" quando a env faltava (fail-open), e o
 * cron process-invoices nem checava header — qualquer um disparava
 * Gmail + Gemini + criação de faturas.
 */
export function isAuthorizedCronRequest(
  authorizationHeader: string | null,
  cronSecret: string | undefined = process.env.CRON_SECRET,
): boolean {
  if (!cronSecret) return false;
  if (!authorizationHeader) return false;
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  const received = Buffer.from(authorizationHeader);
  if (received.length !== expected.length) return false;
  return timingSafeEqual(received, expected);
}
