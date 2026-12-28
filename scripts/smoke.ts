import { SCENARIO_STABLE } from '../src/engine/scenario';
import { simulateQuarter } from '../src/engine/simulate';

let state = SCENARIO_STABLE;

const steps = [
  { label: 'Квартал 1: без решений', decisions: {} },
  {
    label: 'Квартал 2: повышаем КС до 16%, выпускаем 300 млрд ОФЗ на 5 лет, покупаем золото на 2 млрд USD',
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
    },
  },
  {
    label: 'Квартал 3: откупаем 5% ОФЗ-0001',
    decisions: {
      bondBuybacks: [{ bondId: 'ОФЗ-0001', amount: 200 }],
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
  console.log('Золото:', state.reservesState.goldOzMln.toFixed(2), 'млн унций @ $', state.reservesState.goldPriceUsd.toFixed(0));
  console.log('Лог:', res.log);
  for (const e of res.explanations) {
    console.log(`  ${e.metric}: ${e.delta.toFixed(2)} ${e.unit}`);
  }
}
