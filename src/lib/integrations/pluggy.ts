import { PluggyClient } from 'pluggy-sdk';

let pluggyClientInstance: PluggyClient | null = null;

/**
 * Cliente Pluggy preguiçoso: só exige as credenciais quando usado de fato.
 * Importar este módulo (ex.: coleta de page data no build/CI) não pode
 * quebrar sem PLUGGY_CLIENT_ID/SECRET no ambiente.
 */
export function getPluggyClient(): PluggyClient {
  if (!pluggyClientInstance) {
    const clientId = process.env.PLUGGY_CLIENT_ID;
    const clientSecret = process.env.PLUGGY_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new Error("PLUGGY_CLIENT_ID or PLUGGY_CLIENT_SECRET is missing in .env");
    }
    pluggyClientInstance = new PluggyClient({ clientId, clientSecret });
  }
  return pluggyClientInstance;
}

/**
 * Cria um Token de Conexão para o Widget frontend
 */
export async function createConnectToken(itemId?: string) {
  try {
    const data = await getPluggyClient().createConnectToken(itemId);
    return data.accessToken;
  } catch (error) {
    console.error("Erro ao gerar Connect Token do Pluggy:", error);
    throw error;
  }
}

/**
 * Busca um Item conectado pelo ID
 */
export async function getItem(itemId: string) {
  const item = await getPluggyClient().fetchItem(itemId);
  return item;
}

/**
 * Busca as contas de um Item
 */
export async function getAccounts(itemId: string) {
  const accounts = await getPluggyClient().fetchAccounts(itemId);
  return accounts;
}

/**
 * Busca as transações de uma conta
 */
export async function getTransactions(accountId: string) {
  const transactions = await getPluggyClient().fetchTransactions(accountId);
  return transactions;
}

/**
 * Busca investimentos (Ex: Caixinhas) de um Item
 */
export async function getInvestments(itemId: string) {
  const investments = await getPluggyClient().fetchInvestments(itemId);
  return investments;
}
