import { createTRPCRouter } from "../trpc";
import { recurringChargeRouter } from "./recurringCharge";
import { invoiceRouter } from "./invoice";
import { mercadoPagoRouter } from "./mercadoPago";
import { dashboardRouter } from "./dashboard";
import { fastChatRouter } from "./fastChat";
import { categoryRouter } from "./category";
import { transactionRouter } from "./transaction";
import { vaultRouter } from "./vault";
import { settlementRouter } from "./settlement";
import { fundingSourceRouter } from "./fundingSource";
import { tagRouter } from "./tag";
import { goalRouter } from "./goal";
import { backupRouter } from "./backup";
import { quickEntryRouter } from "./quickEntry";
import { kpisRouter } from "./kpis";
import { risksRouter } from "./risks";
import { insightRouter } from "./insight";
import { demoRouter } from "./demo";
import { financeAgentRouter } from "./financeAgent";
import { householdRouter } from "./household";

export const appRouter = createTRPCRouter({
  recurringCharge: recurringChargeRouter,
  invoice: invoiceRouter,
  mercadoPago: mercadoPagoRouter,
  dashboard: dashboardRouter,
  fastChat: fastChatRouter,
  category: categoryRouter,
  transaction: transactionRouter,
  vault: vaultRouter,
  settlement: settlementRouter,
  fundingSource: fundingSourceRouter,
  tag: tagRouter,
  goal: goalRouter,
  backup: backupRouter,
  quickEntry: quickEntryRouter,
  kpis: kpisRouter,
  risks: risksRouter,
  insight: insightRouter,
  demo: demoRouter,
  financeAgent: financeAgentRouter,
  household: householdRouter,
});

export type AppRouter = typeof appRouter;
