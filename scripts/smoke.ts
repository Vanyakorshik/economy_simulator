import { SCENARIO_STABLE } from '../src/engine/scenario';
import { simulateQuarter } from '../src/engine/simulate';

let state = SCENARIO_STABLE;

const steps = [
  { label: 'Квартал 1: без решений', decisions: {} },
  {
    label: 'Квартал 2: КС 16%, ОФЗ на 300, золото на 2 млрд USD, агитация 40 млрд на бюджетников',
    decisions: {
      keyRate: 0.16,
      bondIssuances: [
        {
          currency: 'local' as const,
          amount: 300,
          maturityYears: 5,
          couponType: 'fixed' as const,
          couponRate: 0.15,
          couponFrequency: 'semiannual' as const,
        },
      ],
      goldTrade: { action: 'buy' as const, amountUsd: 2 },
      agitationCampaigns: [
        { targetType: 'stratum' as const, targetId: 'public_workers', budget: 40 },
      ],
    },
  },
  {
    label: 'Квартал 3: откупаем ОФЗ-0001 + общественная агитация 60 млрд + налог на прибыль 30%',
    decisions: {
      profitTaxRate: 0.30,
      bondBuybacks: [{ bondId: 'ОФЗ-0001', amount: 200 }],
      agitationCampaigns: [
        { targetType: 'all_society' as const, budget: 60 },
      ],
    },
  },
];

for (const step of steps) {
  const res = simulateQuarter(state, step.decisions);
  state = res.state;
  console.log('\n=== ' + step.label + ' ===');
  console.log('ВВП:', state.macro.gdpReal.toFixed(1), '| Инфляция (год):', (state.macro.inflation * 100).toFixed(1) + '%');
  console.log('КС:', (state.monetary.keyRate * 100).toFixed(1) + '%', '| Кредит:', (state.monetary.creditRate * 100).toFixed(1) + '%');
  console.log('Долг/ВВП:', (state.debt.debtToGdp * 100).toFixed(1) + '%', '| Всего долг:', state.debt.totalDebt.toFixed(1));
  console.log('Стабфонд:', state.fiscal.stabilizingFund.toFixed(1), '| Баланс:', state.fiscal.balance.toFixed(1));
  console.log('Одобрение:', state.society.approval.toFixed(1), '| Напряжение:', state.society.socialTension.toFixed(1), '| Усталость агитации:', state.society.propagandaFatigue.toFixed(1));
  console.log('Золото:', state.reservesState.goldOzMln.toFixed(2), 'млн унций @ $', state.reservesState.goldPriceUsd.toFixed(0));
  console.log('Лояльность олигархов:', state.society.elites.oligarchs.loyalty.toFixed(1), '| Бюрократии:', state.society.elites.bureaucracy.loyalty.toFixed(1));
  console.log('Лог:', res.log);
  for (const e of res.explanations) {
    console.log(`  ${e.metric}: ${e.delta.toFixed(2)} ${e.unit}`);
  }
}
