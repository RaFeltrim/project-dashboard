/**
 * Extrai texto de um buffer PDF usando pdf-parse v2.
 * Import dinâmico: pdf-parse referencia DOMMatrix na carga do módulo e
 * quebra em runtime serverless; só carregar quando um PDF for processado,
 * para não derrubar o appRouter tRPC inteiro.
 */
export async function extractTextFromPDF(buffer: Buffer, password?: string): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const options: { data: Uint8Array; password?: string } = { data: new Uint8Array(buffer) };
  if (password) options.password = password;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const parser: any = new PDFParse(options);
  await parser.load();
  const result = await parser.getText();
  parser.destroy();
  return result?.text || "";
}
