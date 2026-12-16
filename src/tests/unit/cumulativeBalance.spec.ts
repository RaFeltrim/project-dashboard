import { describe, it, expect } from 'vitest';
import {
  cumulativeBalance,
  decimalToCents,
  splitEqualCents,
  type AllocationEntry,
  type SettlementEntry,
} from '../../lib/ledger/cumulativeBalance';

// ===================================================
// Saldo cumulativo por contraparte (issues #8/#9)
// Fixtures fictícias. Convenção: saldo positivo =
// stakeholder deve ao usuário; negativo = crédito dele.
// ===================================================

const MAE = 'stakeholder-mae';
const RAFA = 'stakeholder-rafa';
const ROOMMATE = 'stakeholder-roommate';

describe('cumulativeBalance — estorno à vista com parcelas mantidas', () => {
  // Compra parcelada na parte do stakeholder: parcela de R$ 378,00/mês.
  // Em dez, além da parcela, entra estorno à vista de R$ 748,00 na parte
  // dele, sem cancelar as parcelas futuras.
  const allocations: AllocationEntry[] = [
    { stakeholderId: MAE, month: '2026-12', amountCents: -46000 }, // devido dez (parcelas)
    { stakeholderId: MAE, month: '2026-12', amountCents: 74800 }, // estorno à vista
    { stakeholderId: MAE, month: '2027-01', amountCents: -37800 }, // parcela jan
    { stakeholderId: MAE, month: '2027-02', amountCents: -37800 }, // parcela fev
  ];

  it('dezembro zera o acerto e sobra crédito residual', () => {
    const dez = cumulativeBalance(MAE, '2026-12', allocations, []);
    expect(dez.dueInMonthCents).toBe(-28800);
    expect(dez.finalBalanceCents).toBe(-28800); // crédito de R$ 288,00
  });

  it('crédito residual abate janeiro', () => {
    const jan = cumulativeBalance(MAE, '2027-01', allocations, []);
    expect(jan.previousBalanceCents).toBe(-28800);
    expect(jan.dueInMonthCents).toBe(37800);
    expect(jan.finalBalanceCents).toBe(9000); // só R$ 90,00 a acertar
  });

  it('depois do crédito, volta o valor cheio da parcela', () => {
    const fev = cumulativeBalance(MAE, '2027-02', allocations, []);
    expect(fev.finalBalanceCents).toBe(9000 + 37800);
  });
});

describe('splitEqualCents — rateio 50/50 com centavo ímpar', () => {
  it('soma exata com resíduo explícito na primeira parte', () => {
    const [a, b] = splitEqualCents(289795, 2);
    expect(a).toBe(144898);
    expect(b).toBe(144897);
    expect(a + b).toBe(289795);
  });

  it('total par divide igual e negativo mantém sinal', () => {
    expect(splitEqualCents(10000, 2)).toEqual([5000, 5000]);
    expect(splitEqualCents(-101, 2)).toEqual([-51, -50]);
  });

  it('saldo do roommate usa a metade exata', () => {
    const [rafaShare, roommateShare] = splitEqualCents(289795, 2);
    const allocations: AllocationEntry[] = [
      { stakeholderId: RAFA, month: '2026-12', amountCents: -rafaShare },
      { stakeholderId: ROOMMATE, month: '2026-12', amountCents: -roommateShare },
    ];
    expect(cumulativeBalance(ROOMMATE, '2026-12', allocations, []).finalBalanceCents).toBe(144897);
  });
});

describe('cumulativeBalance — compensação (OFFSET) quita o mês', () => {
  it('settlement OFFSET zera o devido', () => {
    const allocations: AllocationEntry[] = [
      { stakeholderId: MAE, month: '2026-11', amountCents: -10102 },
    ];
    const settlements: SettlementEntry[] = [
      { fromStakeholderId: MAE, toStakeholderId: RAFA, month: '2026-11', amountCents: 10102 },
    ];
    const nov = cumulativeBalance(MAE, '2026-11', allocations, settlements);
    expect(nov.settledInMonthCents).toBe(10102);
    expect(nov.finalBalanceCents).toBe(0);
  });

  it('pagamento do usuário ao stakeholder aumenta o saldo dele', () => {
    const settlements: SettlementEntry[] = [
      { fromStakeholderId: RAFA, toStakeholderId: MAE, month: '2026-12', amountCents: 5000 },
    ];
    // Usuário pagou R$ 50 à mãe: saldo dela fica -50 (crédito dela / ele deve menos depois)
    expect(cumulativeBalance(MAE, '2026-12', [], settlements).finalBalanceCents).toBe(5000);
  });
});

describe('cumulativeBalance — mês sem movimento carrega saldo', () => {
  it('saldo atravessa meses vazios', () => {
    const allocations: AllocationEntry[] = [
      { stakeholderId: ROOMMATE, month: '2026-10', amountCents: -20000 },
    ];
    const dez = cumulativeBalance(ROOMMATE, '2026-12', allocations, []);
    expect(dez.previousBalanceCents).toBe(20000);
    expect(dez.dueInMonthCents).toBe(0);
    expect(dez.finalBalanceCents).toBe(20000);
  });

  it('ignora allocations e settlements de outros stakeholders', () => {
    const allocations: AllocationEntry[] = [
      { stakeholderId: MAE, month: '2026-12', amountCents: -99900 },
    ];
    expect(cumulativeBalance(ROOMMATE, '2026-12', allocations, []).finalBalanceCents).toBe(0);
  });
});

describe('decimalToCents', () => {
  it('converte Decimal/string/number sem erro de float', () => {
    expect(decimalToCents('2897.95')).toBe(289795);
    expect(decimalToCents('-747.77')).toBe(-74777);
    expect(decimalToCents('90.3')).toBe(9030);
    expect(decimalToCents(0.1 + 0.2)).toBe(30);
    expect(decimalToCents({ toString: () => '101.02' })).toBe(10102);
  });
});
