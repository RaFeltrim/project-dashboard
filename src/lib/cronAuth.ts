import { timingSafeEqual } from "crypto";

type CronRequestLike = { headers: { get(name: string): string | null } };

/** Autorizacao /api/cron/* fail-closed: aceita header ou Request. */
export function isAuthorizedCronRequest(
  input: string | null | undefined | CronRequestLike,
  secret: string | undefined = process.env.CRON_SECRET,
): boolean {
  if (!secret) return false;
  const header =
    typeof input === "string" || input == null
      ? input
      : input.headers.get("authorization");
  if (!header) return false;
  const expected = Buffer.from("Bearer " + secret);
  const received = Buffer.from(header);
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
