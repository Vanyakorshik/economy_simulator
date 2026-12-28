// src/engine/society.ts
import {
  WorldState, Decisions, StratumId, EliteId,
} from './types';
import { RNG } from './rng';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

interface MacroDeltas {
  prevInflation: number;
  prevUnemployment: number;
  prevRealIncome: number;
  prevGdpGap: number;
  prevKeyRate: number;
  prevVatRate: number;
  prevProfitTaxRate: number;
  prevSocialSpending: number;
  prevHealthcareSpending: number;
  prevEducationSpending: number;
  prevDefenseSpending: number;
  prevInfrastructureSpending: number;
  prevSubsidies: number;
  prevExchangeRate: number;
  printedMoney: number;
}

const STRATUM_SENSITIVITY: Record<StratumId, {
  unemployment: number;
  inflation: number;
  income: number;
  social: number;
  health: number;
  education: number;
  fairness: number;
}> = {
  formal_workers:    { unemployment: -35, inflation: -30, income: 3.0, social: 0.15, health: 0.1,  education: 0.05, fairness: 0.3 },
  public_workers:    { unemployment: -20, inflation: -25, income: 2.2, social: 0.25, health: 0.35, education: 0.35, fairness: 0.3 },
  informal:          { unemployment: -25, inflation: -45, income: 2.5, social: 0.25, health: 0.15, education: 0.05, fairness: 0.4 },
  rural:             { unemployment: -30, inflation: -40, income: 2.5, social: 0.2,  health: 0.15, education: 0.05, fairness: 0.35 },
  youth_students:    { unemployment: -55, inflation: -25, income: 2.0, social: 0.1,  health: 0.1,  education: 0.4,  fairness: 0.35 },
  pensioners:        { unemployment: -10, inflation: -60, income: 2.4, social: 0.3,  health: 0.45, education: 0.0,  fairness: 0.3 },
  unemployed:        { unemployment: -70, inflation: -40, income: 2.8, social: 0.35, health: 0.15, education: 0.05, fairness: 0.45 },
  migrants:          { unemployment: -30, inflation: -35, income: 2.0, social: 0.15, health: 0.1,  education: 0.05, fairness: 0.5 },
  rich_non_elite:    { unemployment: -5,  inflation: -15, income: 2.0, social: -0.05, health: 0.0, education: 0.05, fairness: -0.3 },
};

export function updateSocietyAndElites(
  state: WorldState,
  decisions: Decisions,
  rng: RNG,
  deltas: MacroDeltas,
  log: string[],
): void {
  const m = state.macro;
  const f = state.fiscal;
  const soc = state.society;
  const elites = soc.elites;
  const strata = soc.strata;

  soc.lastTurnEvents = [];

  const repression = clamp(decisions.repressionLevel ?? 0, 0, 100);
  const antiCorruption = clamp(decisions.antiCorruptionDrive ?? 0, 0, 100);
  const gdpPot = Math.max(1, m.gdpPotential);

  // 1. Обновляем настроение, доверие, обиду и мобилизацию страт
  const deltaIncomePct = ((m.realIncomeIndex - deltas.prevRealIncome) / Math.max(1, deltas.prevRealIncome)) * 100;
  const deltaInflation = m.inflation - deltas.prevInflation;
  const deltaUnemp = m.unemployment - deltas.prevUnemployment;

  // Штраф за несправедливость: субсидии фирмам vs соцрасходы
  const socialGapProxy =
    (f.spending.social + f.spending.healthcare + f.spending.education) / gdpPot;
  const subsidyProxy = f.spending.subsidies / gdpPot;
  const unfairness = clamp(
    0.2 * (m.corruption / 100) +
      0.15 * (subsidyProxy - 0.05) +
      0.1 * (0.04 - socialGapProxy) -
      antiCorruption / 500,
    -0.2,
    0.6,
  );

  for (const id of Object.keys(strata) as StratumId[]) {
    const s = strata[id];
    const sens = STRATUM_SENSITIVITY[id];

    const spendingDeltaEff =
      (f.spending.social - deltas.prevSocialSpending) * sens.social +
      (f.spending.healthcare - deltas.prevHealthcareSpending) * sens.health +
      (f.spending.education - deltas.prevEducationSpending) * sens.education;
    const spendingEffNorm = (spendingDeltaEff / gdpPot) * 100; // в п.п. настроения

    const moodTarget = clamp(
      sens.income * deltaIncomePct +
        sens.unemployment * deltaUnemp +
        sens.inflation * deltaInflation +
        spendingEffNorm -
        35 * unfairness +
        (100 - deltas.prevVatRate * 100 * (id === 'informal' || id === 'rich_non_elite' ? -1 : 1)) * 0.02,
      -100,
      100,
    );

    s.mood = clamp(s.mood + 0.25 * (moodTarget - s.mood), -100, 100);

    const targetTrust = clamp(
      50 + 0.45 * s.mood - 0.25 * m.corruption + (repression > 50 ? 5 : 0),
      0,
      100,
    );
    s.trust = clamp(s.trust + 0.1 * (targetTrust - s.trust), 0, 100);

    // Обида
    if (s.mood < 0) {
      s.grievance = clamp(
        s.grievance + (-s.mood) * 0.003 + unfairness * 0.05,
        0,
        100,
      );
    } else if (s.mood > 10) {
      s.grievance = clamp(s.grievance * 0.96, 0, 100);
    }

    // Мобилизация
    const baseMob = id === 'formal_workers' || id === 'public_workers' ? 25 : id === 'migrants' ? 5 : 12;
    const targetMob = clamp(
      baseMob + 0.35 * s.grievance - 0.3 * repression + (m.unemployment > 0.1 ? 10 : 0),
      0,
      100,
    );
    s.mobilization = clamp(s.mobilization + 0.15 * (targetMob - s.mobilization), 0, 100);

    // Реальный доход страты (упрощённая привязка к общему индексу + перераспределение)
    const incomeShift =
      deltaIncomePct +
      (id === 'pensioners' || id === 'unemployed' || id === 'informal' ? (f.spending.social - deltas.prevSocialSpending) / 200 : 0) -
      (id === 'rich_non_elite' ? Math.max(0, f.profitTaxRate - deltas.prevProfitTaxRate) * 20 : 0);
    s.realIncome = Math.max(30, s.realIncome * (1 + incomeShift / 100));
  }

  // 2. Агитационные кампании
  const campaigns = decisions.agitationCampaigns ?? [];
  const totalCampaignBudget = campaigns.reduce((acc, c) => acc + Math.max(0, c.budget), 0);
  f.spending.agitation = totalCampaignBudget;

  // Усталость от пропаганды
  if (totalCampaignBudget > 0) {
    soc.propagandaFatigue = clamp(soc.propagandaFatigue + totalCampaignBudget / 25, 0, 100);
  } else {
    soc.propagandaFatigue = clamp(soc.propagandaFatigue * 0.85, 0, 100);
  }

  const mediaLoyalty = elites.media_intelligentsia.loyalty / 100;
  const corruptionLeak = clamp(1 - m.corruption / 150, 0.25, 1);
  const mediaFactor = 0.5 + 0.5 * mediaLoyalty;

  // Кредит доверия к агитации: падает, если в реальности плохо
  let credibility = 1;
  if (m.inflation > 0.12) credibility *= clamp(1 - (m.inflation - 0.12) * 3, 0.4, 1);
  if (m.unemployment > 0.1) credibility *= clamp(1 - (m.unemployment - 0.1) * 2, 0.5, 1);
  if (deltaIncomePct < -1) credibility *= 0.8;

  for (const camp of campaigns) {
    const budget = Math.max(0, camp.budget);
    if (budget <= 0) continue;

    const baseEff = budget / (budget + 25); // 25 млрд = 50% насыщения
    const fatigueFactor = 1 / (1 + soc.propagandaFatigue / 50);
    const eff = clamp(
      baseEff * corruptionLeak * mediaFactor * credibility * fatigueFactor * rng.range(0.85, 1.15),
      0,
      1,
    );

    if (eff <= 0.01) {
      log.push(`Кампания (${camp.targetType}) провалилась: нет доверия/эффективности.`);
      continue;
    }

    // Обратный эффект при низком доверии и большом бюджете
    const backfire = credibility < 0.45 && budget > 60 && rng.chance(0.35);

    if (backfire) {
      if (camp.targetType === 'stratum' && camp.targetId) {
        const s = strata[camp.targetId as StratumId];
        if (s) {
          s.mood = clamp(s.mood - 6, -100, 100);
          s.trust = clamp(s.trust - 5, 0, 100);
          s.grievance = clamp(s.grievance + 6, 0, 100);
        }
      } else {
        for (const s of Object.values(strata)) {
          s.mood = clamp(s.mood - 2, -100, 100);
          s.grievance = clamp(s.grievance + 2, 0, 100);
        }
      }
      log.push(`Агитация дала обратный эффект (бюджет ${budget.toFixed(0)} млрд).`);
      soc.lastTurnEvents.push('agitation_backfire');
      continue;
    }

    if (camp.targetType === 'all_society') {
      for (const s of Object.values(strata)) {
        s.mood = clamp(s.mood + 12 * eff, -100, 100);
        s.trust = clamp(s.trust + 6 * eff, 0, 100);
        s.grievance = clamp(s.grievance - 5 * eff, 0, 100);
      }
      log.push(`Общественная кампания: эффект ${(eff * 100).toFixed(0)}%.`);
    } else if (camp.targetType === 'stratum' && camp.targetId) {
      const s = strata[camp.targetId as StratumId];
      if (s) {
        s.mood = clamp(s.mood + 24 * eff, -100, 100);
        s.trust = clamp(s.trust + 10 * eff, 0, 100);
        s.grievance = clamp(s.grievance - 8 * eff, 0, 100);
        log.push(`Кампания для «${s.name}»: эффект ${(eff * 100).toFixed(0)}%.`);
      }
    } else if (camp.targetType === 'elite' && camp.targetId) {
      const e = elites[camp.targetId as EliteId];
      if (e) {
        e.loyalty = clamp(e.loyalty + 15 * eff, 0, 100);
        e.mood = clamp(e.mood + 10 * eff, -100, 100);
        log.push(`Кампания для элиты «${e.name}»: лояльность +${(15 * eff).toFixed(1)}.`);
      }
    } else if (camp.targetType === 'investors') {
      m.investmentShare = clamp(m.investmentShare + 0.015 * eff, 0.05, 0.4);
      elites.industrialists.loyalty = clamp(elites.industrialists.loyalty + 6 * eff, 0, 100);
      elites.foreign_capital.loyalty = clamp(elites.foreign_capital.loyalty + 6 * eff, 0, 100);
      log.push(`Инвестиционная кампания: эффект ${(eff * 100).toFixed(0)}%.`);
    }
  }

  // 3. Обновление элит (лояльность и страх)
  const deltaKeyRate = m.inflation !== undefined ? state.monetary.keyRate - deltas.prevKeyRate : 0;
  const realRate = state.monetary.keyRate - m.inflationExpectations;
  const deltaSpendTotal =
    (f.spending.defense - deltas.prevDefenseSpending) +
    (f.spending.infrastructure - deltas.prevInfrastructureSpending);

  const oligarchDelta =
    -25 * Math.max(0, f.profitTaxRate - deltas.prevProfitTaxRate) -
    15 * Math.max(0, f.propertyTaxRate - 0) +
    (decisions.firmActions?.some((a) => a.type === 'subsidy') ? 5 : 0) -
    (decisions.firmActions?.some((a) => a.type === 'audit' || a.type === 'nationalize') ? 12 : 0);

  elites.oligarchs.loyalty = clamp(elites.oligarchs.loyalty + 0.2 * oligarchDelta, 0, 100);

  const industrialistDelta =
    -20 * Math.max(0, f.profitTaxRate - deltas.prevProfitTaxRate) +
    (realRate < 0.06 ? 5 : -4) +
    (f.importTariffRate > deltas.prevVatRate ? 0 : 3) +
    (deltaSpendTotal / gdpPot) * 100;

  elites.industrialists.loyalty = clamp(elites.industrialists.loyalty + 0.2 * industrialistDelta, 0, 100);

  const bankerDelta =
    -0.08 * (deltaKeyRate * 100) -
    0.05 * (m.inflation * 100 - deltas.prevInflation * 100) -
    20 * Math.max(0, state.monetary.reserveRequirement - 0.04);

  elites.bankers.loyalty = clamp(elites.bankers.loyalty + 0.2 * bankerDelta, 0, 100);

  const bureaucracyDelta =
    (f.revenuesTotal / Math.max(1, deltas.prevRealIncome)) * 0 -
    antiCorruption * 0.15 +
    (repression > 40 ? 5 : 0);

  elites.bureaucracy.loyalty = clamp(elites.bureaucracy.loyalty + 0.2 * bureaucracyDelta, 0, 100);
  elites.bureaucracy.fear = clamp(elites.bureaucracy.fear + antiCorruption * 0.1, 0, 100);

  const securityDelta =
    (f.spending.defense - deltas.prevDefenseSpending) / Math.max(1, gdpPot) * 200 +
    repression * 0.1;

  elites.security.loyalty = clamp(elites.security.loyalty + 0.2 * securityDelta, 0, 100);

  const regionalDelta =
    (f.spending.infrastructure - deltas.prevInfrastructureSpending) / Math.max(1, gdpPot) * 150;

  elites.regional_barons.loyalty = clamp(elites.regional_barons.loyalty + 0.2 * regionalDelta, 0, 100);

  const mediaDelta =
    (f.spending.education - deltas.prevEducationSpending) / Math.max(1, gdpPot) * 120 -
    repression * 0.2 -
    m.corruption * 0.05;

  elites.media_intelligentsia.loyalty = clamp(elites.media_intelligentsia.loyalty + 0.2 * mediaDelta, 0, 100);

  const techDelta =
    (state.monetary.cbIndependence - 65) * 0.1 -
    (m.inflation > 0.1 ? 10 : 0) -
    (deltas.printedMoney > 0 ? Math.min(20, deltas.printedMoney / 5) : 0);

  elites.technocrats.loyalty = clamp(elites.technocrats.loyalty + 0.2 * techDelta, 0, 100);

  const fxChangePct = ((m.exchangeRate - deltas.prevExchangeRate) / Math.max(1, deltas.prevExchangeRate)) * 100;
  const foreignDelta =
    -1.5 * Math.abs(fxChangePct) -
    (state.fiscal.riskPremium > 0.05 ? 15 : 0) +
    (f.importTariffRate > 0.15 ? -8 : 2);

  elites.foreign_capital.loyalty = clamp(elites.foreign_capital.loyalty + 0.2 * foreignDelta, 0, 100);

  // 4. Последствия нелояльности элит
  const avgEliteLoyalty =
    Object.values(elites).reduce((a, e) => a + e.loyalty * e.leverage, 0) /
    Math.max(1, Object.values(elites).reduce((a, e) => a + e.leverage, 0));

  if (elites.oligarchs.loyalty < 40 || elites.foreign_capital.loyalty < 40) {
    const outflowUsd = rng.range(0.3, 1.2);
    state.reservesState.fxUsd = Math.max(0, state.reservesState.fxUsd - outflowUsd);
    m.exchangeRate *= 1.01;
    log.push(`Отток капитала из-за недовольства элит: -${outflowUsd.toFixed(2)} млрд USD.`);
    soc.lastTurnEvents.push('capital_outflow');
  }

  if (elites.industrialists.loyalty < 40 || elites.bankers.loyalty < 40) {
    m.investmentShare = clamp(m.investmentShare - 0.01, 0.05, 0.4);
    m.gdpGap = clamp(m.gdpGap - 0.01, -0.25, 0.25);
    m.gdpReal = m.gdpPotential * (1 + m.gdpGap);
    log.push('Инвестиционная пауза: промышленники/банкиры сокращают вложения.');
    soc.lastTurnEvents.push('investment_strike');
  }

  if (elites.bureaucracy.loyalty < 40) {
    m.informalShare = clamp(m.informalShare + 0.01, 0.05, 0.65);
    log.push('Саботаж бюрократии: собираемость падает, тень растёт.');
    soc.lastTurnEvents.push('bureaucracy_sabotage');
  }

  // 5. Протесты и забастовки
  let tensionAcc = 0;
  let approvalWeighted = 0;
  let approvalWeightSum = 0;
  const electorateWeights: Record<StratumId, number> = {
    formal_workers: 1.0,
    public_workers: 1.2,
    informal: 0.6,
    rural: 0.8,
    youth_students: 0.5,
    pensioners: 1.4,
    unemployed: 0.7,
    migrants: 0.2,
    rich_non_elite: 1.3,
  };

  for (const s of Object.values(strata)) {
    tensionAcc += s.populationShare * (s.grievance * s.mobilization) / 100;
    const weight = electorateWeights[s.id] ?? 1;
    const stratumApproval = s.trust * 0.6 + ((s.mood + 100) / 2) * 0.4;
    approvalWeighted += stratumApproval * s.populationShare * weight;
    approvalWeightSum += s.populationShare * weight;

    // Порог забастовки/протеста
    if (s.grievance > 50 && s.mobilization > 40) {
      const prob = ((s.grievance - 50) / 100) * (s.mobilization / 100) * (repression > 50 ? 0.4 : 1);
      if (rng.chance(prob)) {
        s.grievance = clamp(s.grievance - 5, 0, 100);
        s.trust = clamp(s.trust - 8, 0, 100);
        m.gdpGap = clamp(m.gdpGap - 0.015, -0.25, 0.25);
        m.gdpReal = m.gdpPotential * (1 + m.gdpGap);
        log.push(`Забастовка/акция протеста: «${s.name}» (обида ${s.grievance.toFixed(0)}, моб. ${s.mobilization.toFixed(0)}).`);
        soc.lastTurnEvents.push(`protest_${s.id}`);
      }
    }
  }

  soc.socialTension = clamp(tensionAcc * 2.2, 0, 100);
  soc.approval = clamp(approvalWeighted / Math.max(0.01, approvalWeightSum), 0, 100);

  // Политический капитал
  const capitalDelta = (soc.approval - 50) * 0.05 - (soc.socialTension > 60 ? 4 : 0);
  soc.politicalCapital = clamp(soc.politicalCapital + capitalDelta, 0, 100);

  // Пересчёт коррупции с учётом антикоррупционной кампании
  if (antiCorruption > 0) {
    m.corruption = clamp(m.corruption - antiCorruption * 0.02, 0, 100);
    elites.bureaucracy.loyalty = clamp(elites.bureaucracy.loyalty - antiCorruption * 0.05, 0, 100);
  } else {
    m.corruption = clamp(m.corruption + 0.2, 0, 100);
  }
}
