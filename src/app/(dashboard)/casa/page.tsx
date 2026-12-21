"use client";

import { useEffect, useRef, useState } from "react";
import { trpc } from "../../../lib/trpc";

function brl(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const inputCls =
  "w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm text-slate-100";
const btnCls =
  "inline-flex min-h-[44px] items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300";
const cardCls = "bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-4";

export default function CasaPage() {
  const utils = trpc.useUtils();
  const household = trpc.household.myHousehold.useQuery();
  const householdId = household.data?.id;
  const month = trpc.household.monthDashboard.useQuery(
    { householdId: householdId ?? "" },
    { enabled: !!householdId },
  );
  const sources = trpc.fundingSource.getAll.useQuery();
  const householdPix = trpc.household.householdPixKeys.useQuery(undefined, {
    enabled: !!householdId,
  });

  const [houseName, setHouseName] = useState("Casa");
  const [memberEmail, setMemberEmail] = useState("");
  // Pré-preenchimento vindo do checklist (?item=&sugestao=), lido 1x.
  const [prefill] = useState(() => {
    if (typeof window === "undefined") return { item: "", sugestao: "", due: "" };
    const params = new URLSearchParams(window.location.search);
    const item = params.get("item") ?? "";
    const now = new Date();
    return {
      item,
      sugestao: params.get("sugestao") ?? "",
      due: item
        ? new Date(now.getFullYear(), now.getMonth(), 5).toISOString().slice(0, 10)
        : "",
    };
  });
  const [billTitle, setBillTitle] = useState(prefill.item);
  const [billTotal, setBillTotal] = useState(prefill.sugestao);
  const [billDue, setBillDue] = useState(prefill.due);
  // Competência (mês da conta) separada do vencimento: conta de novembro
  // pode vencer dia 5 de dezembro e continua sendo de novembro.
  const [billPeriod, setBillPeriod] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  // Confirmação própria (sem window.confirm): quem/quanto aguardando OK.
  const [pendingConfirm, setPendingConfirm] = useState<{
    shareId: string;
    name: string;
    amountCents: number;
    billTitle: string;
  } | null>(null);
  const cancelConfirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pendingConfirm) cancelConfirmRef.current?.focus();
  }, [pendingConfirm]);
  useEffect(() => {
    if (!pendingConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingConfirm(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingConfirm]);
  const [payBankByShare, setPayBankByShare] = useState<Record<string, string>>({});
  const [pixBank, setPixBank] = useState("");
  const [pixType, setPixType] = useState<"CPF" | "CNPJ" | "EMAIL" | "PHONE" | "RANDOM">("EMAIL");
  const [pixKey, setPixKey] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const invalidate = () => {
    utils.household.myHousehold.invalidate();
    utils.household.monthDashboard.invalidate();
    utils.household.householdPixKeys.invalidate();
    utils.household.notifications.invalidate();
  };

  const onError = (e: { message: string }) => setMsg(e.message);

  const createHousehold = trpc.household.createHousehold.useMutation({
    onSuccess: invalidate,
    onError,
  });
  const addMember = trpc.household.addMemberByEmail.useMutation({
    onSuccess: () => {
      setMemberEmail("");
      invalidate();
    },
    onError,
  });
  const createBill = trpc.household.createBill.useMutation({
    onSuccess: () => {
      setBillTitle("");
      setBillTotal("");
      setBillDue("");
      invalidate();
    },
    onError,
  });
  const markPaid = trpc.household.markMySharePaid.useMutation({ onSuccess: invalidate, onError });
  const unmarkPaid = trpc.household.unmarkMySharePaid.useMutation({
    onSuccess: invalidate,
    onError,
  });
  const upsertPix = trpc.household.upsertMyPixKey.useMutation({
    onSuccess: () => {
      setPixKey("");
      setMsg("Chave Pix salva (criptografada).");
      invalidate();
    },
    onError,
  });
  const revealPix = trpc.household.revealPixKey.useMutation({ onError });
  const markOtherPaid = trpc.household.markSharePaidByOwner.useMutation({
    onSuccess: invalidate,
    onError,
  });
  const unmarkOtherPaid = trpc.household.unmarkSharePaidByOwner.useMutation({
    onSuccess: invalidate,
    onError,
  });

  if (household.isLoading) return <p className="text-slate-400 text-sm">Carregando…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-100">Casa</h1>
        <p className="text-slate-400 mt-1">
          Contas compartilhadas do mês. Seus dados pessoais continuam só seus.
        </p>
      </div>
      {msg && <p className="text-sm text-amber-300">{msg}</p>}

      {!household.data ? (
        <section className={cardCls}>
          <h2 className="text-lg font-semibold text-slate-100">Criar minha casa</h2>
          <label className="block text-sm text-slate-300">
            Nome da casa
            <input className={inputCls} value={houseName} onChange={(e) => setHouseName(e.target.value)} />
          </label>
          <button
            className={btnCls}
            disabled={createHousehold.isPending}
            onClick={() => createHousehold.mutate({ name: houseName })}
          >
            Criar casa
          </button>
        </section>
      ) : (
        <>
          <section className={cardCls}>
            <h2 className="text-lg font-semibold text-slate-100">{household.data.name}</h2>
            <ul className="text-sm text-slate-300 space-y-1">
              {household.data.members.map((m) => (
                <li key={m.userId}>
                  {m.name ?? "Sem nome"} {m.isMe ? "(você)" : ""} — {m.role === "OWNER" ? "dono" : "membro"}
                </li>
              ))}
            </ul>
            {household.data?.myRole === "OWNER" && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  className={inputCls}
                  type="email"
                  placeholder="E-mail do login dele (já criado)"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                />
                <button
                  className={btnCls}
                  disabled={addMember.isPending || !memberEmail}
                  onClick={() =>
                    addMember.mutate({ householdId: household.data!.id, email: memberEmail })
                  }
                >
                  Adicionar
                </button>
              </div>
            )}
          </section>

          <section className={cardCls}>
            <h2 className="text-lg font-semibold text-slate-100">
              Contas do mês {month.data ? `(${month.data.billingPeriod})` : ""}
            </h2>
            {month.data && (
              <p className="text-sm text-slate-300">
                Total da casa {brl(month.data.totals.totalCents)} · pago{" "}
                {brl(month.data.totals.paidCents)} · pendente{" "}
                {brl(month.data.totals.pendingCents)} · minha parte pendente{" "}
                {brl(month.data.myTotals.pendingCents)}
              </p>
            )}
            {pendingConfirm && (
              <div
                role="alertdialog"
                aria-modal="false"
                aria-labelledby="confirm-pagamento-titulo"
                aria-describedby="confirm-pagamento-texto"
                className="rounded-lg border border-blue-800 bg-slate-950 p-4 space-y-3"
              >
                <p id="confirm-pagamento-titulo" className="font-medium text-slate-100">
                  Registrar pagamento de {pendingConfirm.name}?
                </p>
                <p id="confirm-pagamento-texto" className="text-sm text-slate-300">
                  {pendingConfirm.billTitle}: {brl(pendingConfirm.amountCents)}. Use quando ele
                  já pagou, ex.: no Pix. Dá para desfazer depois.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={btnCls}
                    disabled={markOtherPaid.isPending}
                    onClick={() => {
                      markOtherPaid.mutate({ shareId: pendingConfirm.shareId });
                      setPendingConfirm(null);
                    }}
                  >
                    Confirmar registro
                  </button>
                  <button
                    ref={cancelConfirmRef}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                    onClick={() => setPendingConfirm(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {month.data?.bills.length === 0 && (
              <p className="text-sm text-slate-400">Nenhuma conta da casa neste mês.</p>
            )}
            {month.data?.bills.map((bill) => (
              <div key={bill.id} className="rounded-lg border border-slate-800 p-4 space-y-2">
                <p className="font-medium text-slate-100">
                  {bill.title} — {brl(bill.totalCents)}
                  {bill.summary.fullyPaid ? " ✓ paga" : ""}
                </p>
                <ul className="text-sm text-slate-300 space-y-2">
                  {bill.shares.map((share) => (
                    <li key={share.id} className="flex flex-wrap items-center gap-2">
                      <span>
                        {share.name ?? "Sem nome"}: {brl(share.amountDueCents)}{" "}
                        {share.paidAt
                          ? `— pago${share.paidFromBankName ? ` via ${share.paidFromBankName}` : ""}${
                              share.paidRecordedByName && !share.paidRecordedByMe
                                ? ` (registrado por ${share.paidRecordedByName})`
                                : ""
                            }`
                          : "— pendente"}
                      </span>
                      {share.isMe && !share.paidAt && (
                        <>
                          <select
                            className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1 text-sm"
                            aria-label="Banco de origem do meu pagamento"
                            value={payBankByShare[share.id] ?? ""}
                            onChange={(e) =>
                              setPayBankByShare((prev) => ({ ...prev, [share.id]: e.target.value }))
                            }
                          >
                            <option value="">Banco de origem…</option>
                            {sources.data?.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                          <button
                            className={btnCls}
                            disabled={markPaid.isPending}
                            onClick={() =>
                              markPaid.mutate({
                                shareId: share.id,
                                fundingSourceId: payBankByShare[share.id] || undefined,
                              })
                            }
                          >
                            Marcar minha parte paga
                          </button>
                        </>
                      )}
                      {share.isMe && share.paidAt && (
                        <button
                          className="inline-flex min-h-[44px] items-center text-sm text-slate-400 underline"
                          onClick={() => unmarkPaid.mutate({ shareId: share.id })}
                        >
                          Desmarcar
                        </button>
                      )}
                      {!share.isMe && household.data?.myRole === "OWNER" && !share.paidAt && (
                        <button
                          className={btnCls}
                          disabled={markOtherPaid.isPending}
                          onClick={() =>
                            setPendingConfirm({
                              shareId: share.id,
                              name: share.name ?? "membro",
                              amountCents: share.amountDueCents,
                              billTitle: bill.title,
                            })
                          }
                        >
                          Registrar pagamento de {share.name ?? "membro"}
                        </button>
                      )}
                      {!share.isMe &&
                        household.data?.myRole === "OWNER" &&
                        share.paidAt &&
                        share.paidRecordedByMe && (
                          <button
                            className="inline-flex min-h-[44px] items-center text-sm text-slate-400 underline"
                            onClick={() => unmarkOtherPaid.mutate({ shareId: share.id })}
                          >
                            Desfazer registro
                          </button>
                        )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div className="grid gap-2 sm:grid-cols-4">
              <input
                className={inputCls}
                placeholder="Nova conta (ex.: Aluguel)"
                value={billTitle}
                onChange={(e) => setBillTitle(e.target.value)}
              />
              <label className="block text-sm text-slate-300">
                Competência (mês da conta)
                <input
                  className={inputCls}
                  type="month"
                  aria-label="Competência (mês da conta)"
                  value={billPeriod}
                  onChange={(e) => setBillPeriod(e.target.value)}
                />
              </label>
              <input
                className={inputCls}
                type="number"
                min="0"
                step="0.01"
                placeholder="Total R$"
                value={billTotal}
                onChange={(e) => setBillTotal(e.target.value)}
              />
              <input
                className={inputCls}
                type="date"
                aria-label="Vencimento"
                value={billDue}
                onChange={(e) => setBillDue(e.target.value)}
              />
            </div>
            <button
              className={btnCls}
              disabled={createBill.isPending || !billTitle || !billTotal || !billDue || !billPeriod}
              onClick={() =>
                createBill.mutate({
                  householdId: household.data!.id,
                  title: billTitle,
                  totalAmount: Number(billTotal),
                  dueDate: new Date(`${billDue}T12:00:00`),
                  billingPeriod: billPeriod,
                })
              }
            >
              Adicionar conta (rateio igual)
            </button>
          </section>

          <section className={cardCls}>
            <h2 className="text-lg font-semibold text-slate-100">Chaves Pix da casa</h2>
            <p className="text-sm text-slate-400">
              Guardadas criptografadas por banco; na tela só aparece mascarada.
              {!household.data.pixCryptoConfigured &&
                " ⚠️ PIX_ENCRYPTION_KEY ainda não configurada no servidor."}
            </p>
            <ul className="text-sm text-slate-300 space-y-2">
              {householdPix.data?.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-2">
                  <span>
                    {k.ownerName ?? "Sem nome"} · {k.bankName} · {k.type} · {k.maskedValue}
                  </span>
                  {revealed[k.id] ? (
                    <span className="break-all text-slate-100">{revealed[k.id]}</span>
                  ) : (
                    <button
                      className="text-sm text-blue-300 underline"
                      onClick={async () => {
                        const r = await revealPix.mutateAsync({ id: k.id });
                        setRevealed((prev) => ({ ...prev, [k.id]: r.key }));
                      }}
                    >
                      Mostrar
                    </button>
                  )}
                </li>
              ))}
              {householdPix.data?.length === 0 && (
                <li className="text-slate-400">Nenhuma chave Pix cadastrada ainda.</li>
              )}
            </ul>
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                className={inputCls}
                aria-label="Meu banco"
                value={pixBank}
                onChange={(e) => setPixBank(e.target.value)}
              >
                <option value="">Meu banco…</option>
                {sources.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                className={inputCls}
                aria-label="Tipo da chave Pix"
                value={pixType}
                onChange={(e) => setPixType(e.target.value as typeof pixType)}
              >
                <option value="EMAIL">E-mail</option>
                <option value="CPF">CPF</option>
                <option value="CNPJ">CNPJ</option>
                <option value="PHONE">Telefone</option>
                <option value="RANDOM">Aleatória</option>
              </select>
              <input
                className={inputCls}
                type="password"
                autoComplete="off"
                placeholder="Minha chave Pix"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
              />
            </div>
            <button
              className={btnCls}
              disabled={upsertPix.isPending || !pixBank || !pixKey}
              onClick={() =>
                upsertPix.mutate({ fundingSourceId: pixBank, type: pixType, key: pixKey })
              }
            >
              Salvar minha chave Pix
            </button>
          </section>
        </>
      )}
    </div>
  );
}
