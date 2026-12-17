import { createTRPCRouter, publicProcedure } from "../trpc";
import { buildDemoDataset, sanitizeForDemo } from "../../lib/ledger/demo";

/**
 * Demo pública somente-leitura (issue #4): dataset fictício determinístico,
 * sem tocar no banco nem em dados de usuário. Decisão pendente do Rafael:
 * expor rota pública /demo no site (hoje só o card autenticado consome).
 */
export const demoRouter = createTRPCRouter({
  dataset: publicProcedure.query(() => sanitizeForDemo(buildDemoDataset())),
});
