/**
 * Autenticação dos endpoints de cron (/api/cron/*).
 *
 * A Vercel envia `Authorization: Bearer $CRON_SECRET` nas chamadas de
 * cron quando a env CRON_SECRET está definida no projeto.
 *
 * Fail-closed: sem CRON_SECRET definido, ninguém entra — antes, a
 * comparação com o template `Bearer ${undefined}` aceitaria o header
 * literal "Bearer undefined".
 */
export function isAuthorizedCronRequest(req: {
  headers: { get(name: string): string | null };
}): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}
