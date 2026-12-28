// src/engine/simulate.ts
import {
  WorldState, Decisions, QuarterResult, Explanation, ExplanationItem,
  BondIssue, BondIssuance, CouponFrequency, DebtState, ReservesState,
} from './types';
import { createRng } from './rng';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const freqToQuarters = (f: CouponFrequency): number =>
  f === 'quarterly' ? 1 : f === 'semiannual' ? 2 : 4;

const USD_INFLATION = 0.025; // годовая инфляция доллара
const USD_BASE_RATE = 0.045; // безрисковая ставка в USD (годовая)

function independenceGap(state: WorldState): number {
  return Math.max(0, (50 - state.monetary.cbIndependence) / 100);
}

function countryRisk(state: WorldState): number {
  return clamp(
    0.015 +
      0.6 * state.macro.inflationExpectations +
      0.04 * Math.max(0, state.debt.debtToGdp - 0.4) +
      0.02 * (state.society.socialTension / 100) +
      0.04 * independenceGap(state),
    0.01,
    0.35,
  );
}

function termPremium(years: number): number {
  return 0.002 * years;
}

function requiredYieldLocal(state: WorldState, years: number): number {
  return clamp(
    state.monetary.keyRate + termPremium(years) + countryRisk(state),
    0,
    0.9,
  );
}

function reservesUsd(state: WorldState): number {
  const r = state.reservesState;
  return r.fxUsd + (r.goldOzMln * r.goldPriceUsd) / 1000;
}

function requiredYieldUsd(state: WorldState, years: number): number {
  const fxRisk = state.macro.reserves < 400 ? 0.03 : 0.01;
  return clamp(
    USD_BASE_RATE + 0.0015 * years + countryRisk(state) * 0.7 + fxRisk,
    0.02,
    0.6,
  );
}

function computeCapacities(state: WorldState): { local: number; usd: number } {
  const conf =
    (0.6 + 0.4 * (state.society.approval / 100)) *
    (0.7 + 0.3 * (state.monetary.cbIndependence / 100));
  const debtHeadroom = Math.max(
    0.2,
    1 - Math.max(0, state.debt.debtToGdp - 0.35) / 0.6,
  );
  const local = Math.max(
    50,
    0.05 * state.macro.gdpReal * conf * debtHeadroom,
  );

  const resFactor = Math.max(0.3, Math.min(2, reservesUsd(state) / 30));
  const usd = Math.max(2, 12 * resFactor * conf * debtHeadroom);
  return { local, usd };
}

function applyDecisions(state: WorldState, d: Decisions, log: string[]): void {
  const f = state.fiscal;
  const m = state.monetary;

  if (d.vatRate !== undefined) f.vatRate = clamp(d.vatRate, 0, 0.9);
  if (d.incomeTaxRate !== undefined) f.incomeTaxRate = clamp(d.incomeTaxRate, 0, 0.9);
  if (d.profitTaxRate !== undefined) f.profitTaxRate = clamp(d.profitTaxRate, 0, 0.9);
  if (d.propertyTaxRate !== undefined) f.propertyTaxRate = clamp(d.propertyTaxRate, 0, 0.5);
  if (d.exportTariffRate !== undefined) f.exportTariffRate = clamp(d.exportTariffRate, 0, 1);
  if (d.importTariffRate !== undefined) f.importTariffRate = clamp(d.importTariffRate, 0, 1);

  if (d.spending) {
    for (const key of Object.keys(d.spending) as (keyof typeof f.spending)[]) {
      if (key === 'debtService') continue;
      const val = d.spending[key];
      if (val !== undefined) f.spending[key] = Math.max(0, val);
    }
  }

  if (d.keyRate !== undefined) m.keyRate = clamp(d.keyRate, 0, 3);
  if (d.reserveRequirement !== undefined) m.reserveRequirement = clamp(d.reserveRequirement, 0, 0.5);
  if (d.qeActive !== undefined) m.qeActive = d.qeActive;
  if (d.qeVolume !== undefined) m.qeVolume = Math.max(0, d.qeVolume);

  if (d.useStabilizingFund !== undefined) {
    const delta = d.useStabilizingFund;
    if (delta >= 0) {
      f.stabilizingFund += delta;
    } else {
      const take = Math.min(f.stabilizingFund, -delta);
      f.stabilizingFund -= take;
    }
  }

  if (d.fxIntervention !== undefined && d.fxIntervention !== 0) {
    // + покупка валюты ЦБ (тратим тгр / пополняем резервы), - продажа
    const deltaUsd = d.fxIntervention / state.macro.exchangeRate;
    if (deltaUsd > 0 && state.reservesState.fxUsd >= deltaUsd * 0.9) {
      state.reservesState.fxUsd += deltaUsd;
      log.push(`Интервенция: ЦБ купил ${deltaUsd.toFixed(2)} млрд USD.`);
    } else if (deltaUsd < 0) {
      const sell = Math.min(state.reservesState.fxUsd, -deltaUsd);
      state.reservesState.fxUsd -= sell;
      log.push(`Интервенция: ЦБ продал ${sell.toFixed(2)} млрд USD.`);
    }
  }

  // Фирмы: субсидии/штрафы (упрощённо)
  if (d.firmActions) {
    for (const act of d.firmActions) {
      const firm = state.firms[act.firmId];
      if (!firm) continue;
      if (act.type === 'subsidy' && act.amount) {
        f.spending.subsidies += act.amount;
        firm.subsidiesReceived += act.amount;
        firm.loyaltyToGov = clamp(firm.loyaltyToGov + 3, 0, 100);
      } else if (act.type === 'audit') {
        firm.taxCompliance = clamp(firm.taxCompliance + 0.05, 0, 1);
        firm.loyaltyToGov = clamp(firm.loyaltyToGov - 5, 0, 100);
        f.stabilizingFund += act.amount ?? 5;
      }
    }
  }
}

function bondMarketPriceFactor(
  bond: BondIssue,
  state: WorldState,
  buybackYield: number,
): number {
  const yearsRem = Math.max(0.25, (bond.maturityQuarter - state.quarter + 1) / 4);
  if (bond.couponType === 'discount') {
    return 1 / Math.pow(1 + buybackYield, yearsRem);
  }
  const freqQ = freqToQuarters(bond.couponFrequency);
  const periods = Math.max(1, Math.round(yearsRem * (4 / freqQ)));
  const periodRate = buybackYield * (freqQ / 4);
  const annualCoupon =
    bond.couponType === 'fixed'
      ? bond.couponRate
      : state.monetary.keyRate + bond.couponSpread;
  const couponPay = annualCoupon * (freqQ / 4);

  let pv = 0;
  for (let t = 1; t <= periods; t++) {
    pv += couponPay / Math.pow(1 + periodRate, t);
  }
  pv += 1 / Math.pow(1 + periodRate, periods);
  return pv;
}

function processBonds(
  state: WorldState,
  d: Decisions,
  log: string[],
): {
  couponsPaidLocal: number;
  principalPaidLocal: number;
  localIssuanceProceeds: number;
  localBuybackCost: number;
  usdIssuanceProceeds: number;
  usdBuybackCost: number;
} {
  let couponsPaidLocal = 0;
  let principalPaidLocal = 0;
  let localIssuanceProceeds = 0;
  let localBuybackCost = 0;
  let usdIssuanceProceeds = 0;
  let usdBuybackCost = 0;

  const q = state.quarter;
  const fx = state.macro.exchangeRate;

  // Сброс счётчиков откупа за квартал
  for (const b of state.debt.bonds) b.boughtBackThisQuarter = 0;

  // 1. Купоны и погашения по существующим выпускам
  for (const b of state.debt.bonds) {
    if (b.status !== 'active') continue;
    if (b.issuedQuarter === q) continue; // только что выпущенные не платят в тот же квартал

    // Погашение
    if (b.maturityQuarter === q) {
      const payLocal = b.currency === 'usd' ? b.remainingPrincipal * fx : b.remainingPrincipal;
      principalPaidLocal += payLocal;
      if (b.currency === 'usd') {
        state.reservesState.fxUsd = Math.max(0, state.reservesState.fxUsd - b.remainingPrincipal);
      }
      log.push(`Погашение ${b.id}: ${b.remainingPrincipal.toFixed(1)} ${b.currency === 'usd' ? 'млрд USD' : 'млрд тгр'}.`);
      b.remainingPrincipal = 0;
      b.status = 'matured';
      continue;
    }

    // Купон
    if (b.couponType !== 'discount' && b.nextCouponQuarter === q) {
      const freqQ = freqToQuarters(b.couponFrequency);
      const annualRate =
        b.couponType === 'fixed'
          ? b.couponRate
          : state.monetary.keyRate + b.couponSpread;
      const pay = b.remainingPrincipal * annualRate * (freqQ / 4);
      const payLocal = b.currency === 'usd' ? pay * fx : pay;
      couponsPaidLocal += payLocal;
      if (b.currency === 'usd') {
        state.reservesState.fxUsd = Math.max(0, state.reservesState.fxUsd - pay);
      }
      b.nextCouponQuarter = q + freqQ;
    } else if (b.couponType !== 'discount' && b.nextCouponQuarter < q) {
      b.nextCouponQuarter = q + freqToQuarters(b.couponFrequency);
    }
  }

  // 2. Откупы (до новых выпусков, но после купонов)
  if (d.bondBuybacks?.length) {
    for (const bb of d.bondBuybacks) {
      const b = state.debt.bonds.find((x) => x.id === bb.bondId && x.status === 'active');
      if (!b) {
        log.push(`Откуп ${bb.bondId}: выпуск не найден или неактивен.`);
        continue;
      }
      const maxFace = 0.07 * b.remainingPrincipal;
      const requested = bb.amount ?? maxFace;
      const faceAmount = clamp(requested, 0, maxFace);
      if (faceAmount <= 0) continue;

      const yearsRem = Math.max(0.25, (b.maturityQuarter - q + 1) / 4);
      const baseYield =
        b.currency === 'local' ? requiredYieldLocal(state, yearsRem) : requiredYieldUsd(state, yearsRem);
      const penaltySteps = Math.floor(b.cumulativeBoughtBack / (b.faceValueTotal * 0.05));
      const buybackYield = baseYield + 0.01 * penaltySteps;

      const priceFactor = bondMarketPriceFactor(b, state, buybackYield);
      const cost = faceAmount * priceFactor;

      if (b.currency === 'local') {
        localBuybackCost += cost;
      } else {
        usdBuybackCost += cost;
        state.reservesState.fxUsd = Math.max(0, state.reservesState.fxUsd - cost);
      }

      b.remainingPrincipal = Math.max(0, b.remainingPrincipal - faceAmount);
      b.cumulativeBoughtBack += faceAmount;
      b.boughtBackThisQuarter += faceAmount;
      if (b.remainingPrincipal <= 1e-6) {
        b.remainingPrincipal = 0;
        b.status = 'bought_back';
      }
      log.push(
        `Откуп ${b.id}: ${faceAmount.toFixed(1)} номинал по цене ${(priceFactor * 100).toFixed(1)}% (дох. ${(buybackYield * 100).toFixed(1)}%).`,
      );
    }
  }

  // 3. Новые выпуски
  const capBefore = computeCapacities(state);
  let remCapLocal = capBefore.local;
  let remCapUsd = capBefore.usd;

  if (d.bondIssuances?.length) {
    for (const iss of d.bondIssuances) {
      const years = clamp(Math.round(iss.maturityYears), 1, 20);
      const isUsd = iss.currency === 'usd';
      const capRem = isUsd ? remCapUsd : remCapLocal;
      const amount = Math.min(Math.max(0, iss.amount), capRem);
      if (amount <= 0) {
        log.push(`Выпуск отклонён: нет ёмкости рынка (${iss.currency}).`);
        continue;
      }
      if (amount < iss.amount) {
        log.push(`Выпуск урезан рынком: запрошено ${iss.amount.toFixed(1)}, размещено ${amount.toFixed(1)}.`);
      }

      const yieldBase = isUsd ? requiredYieldUsd(state, years) : requiredYieldLocal(state, years);
      const qNow = state.quarter;
      const maturityQuarter = qNow + years * 4;

      let couponRate = 0;
      let couponSpread = 0;
      if (iss.couponType === 'fixed') {
        couponRate = iss.couponRate ?? yieldBase;
        couponRate = clamp(couponRate, 0, 1);
      } else if (iss.couponType === 'floater') {
        couponSpread =
          iss.couponSpread ?? Math.max(0, yieldBase - state.monetary.keyRate);
      }

      const freqQ = freqToQuarters(iss.couponFrequency);
      const nextCouponQuarter =
        iss.couponType === 'discount' ? maturityQuarter + 999 : qNow + freqQ;

      const seq = isUsd ? state.debt.nextUsdSeq : state.debt.nextLocalSeq;
      const id = isUsd
        ? `ОФЗ-Д-${String(seq).padStart(4, '0')}`
        : `ОФЗ-${String(seq).padStart(4, '0')}`;
      if (isUsd) state.debt.nextUsdSeq += 1;
      else state.debt.nextLocalSeq += 1;

      const bond: BondIssue = {
        id,
        currency: iss.currency,
        issuedQuarter: qNow,
        maturityYears: years,
        maturityQuarter,
        couponType: iss.couponType,
        couponRate,
        couponSpread,
        couponFrequency: iss.couponFrequency,
        nextCouponQuarter,
        faceValueTotal: amount,
        remainingPrincipal: amount,
        issueYield: yieldBase,
        cumulativeBoughtBack: 0,
        boughtBackThisQuarter: 0,
        status: 'active',
      };
      state.debt.bonds.push(bond);

      if (iss.couponType === 'discount') {
        const proceeds = amount / Math.pow(1 + yieldBase, years);
        if (isUsd) usdIssuanceProceeds += proceeds;
        else localIssuanceProceeds += proceeds;
      } else {
        if (isUsd) usdIssuanceProceeds += amount;
        else localIssuanceProceeds += amount;
      }

      if (isUsd) {
        remCapUsd -= amount;
        state.reservesState.fxUsd += amount;
      } else {
        remCapLocal -= amount;
      }

      log.push(
        `Размещён ${id}: ${amount.toFixed(1)} ${isUsd ? 'млрд USD' : 'млрд тгр'}, ${years} лет, ${iss.couponType}, дох. ${(yieldBase * 100).toFixed(1)}%.`,
      );
    }
  }

  // Сохраняем остатки ёмкости для UI следующего хода
  state.debt.capacityLocalThisQuarter = Math.max(0, remCapLocal);
  state.debt.capacityUsdThisQuarter = Math.max(0, remCapUsd);

  return {
    couponsPaidLocal,
    principalPaidLocal,
    localIssuanceProceeds,
    localBuybackCost,
    usdIssuanceProceeds,
    usdBuybackCost,
  };
}

function updateGoldAndReserves(state: WorldState, d: Decisions, rng: () => number, log: string[]): void {
  const rs = state.reservesState;
  const oldPrice = rs.goldPriceUsd;

  // 1. Сделка игрока по текущей цене (до случайного изменения цены)
  if (d.goldTrade && d.goldTrade.amountUsd > 0) {
    const action = d.goldTrade.action;
    let amountUsd = Math.min(d.goldTrade.amountUsd, rs.maxGoldTradeUsd);

    if (action === 'buy') {
      const costWithSpread = amountUsd * (1 + rs.goldSpread);
      if (costWithSpread > rs.fxUsd) {
        amountUsd = rs.fxUsd / (1 + rs.goldSpread);
      }
      if (amountUsd > 0.0001) {
        const cost = amountUsd * (1 + rs.goldSpread);
        rs.fxUsd -= cost;
        rs.goldOzMln += (amountUsd * 1000) / rs.goldPriceUsd;
        log.push(`Покупка золота: ${amountUsd.toFixed(2)} млрд USD (+${((amountUsd * 1000) / rs.goldPriceUsd).toFixed(2)} млн унций).`);
      } else {
        log.push('Покупка золота невозможна: недостаточно валютных резервов.');
      }
    } else if (action === 'sell') {
      const availableUsd = (rs.goldOzMln * rs.goldPriceUsd) / 1000;
      amountUsd = Math.min(amountUsd, availableUsd);
      if (amountUsd > 0.0001) {
        const proceeds = amountUsd * (1 - rs.goldSpread);
        rs.fxUsd += proceeds;
        rs.goldOzMln = Math.max(0, rs.goldOzMln - (amountUsd * 1000) / rs.goldPriceUsd);
        log.push(`Продажа золота: ${amountUsd.toFixed(2)} млрд USD.`);
      } else {
        log.push('Продажа золота невозможна: недостаточно золота в резервах.');
      }
    }
  }

  // 2. Эволюция цены золота (дрейф ~ инфляция USD + волатильность + кризисные скачки)
  const z = (rng() + rng() + rng() + rng() - 2) * Math.sqrt(3);
  const tension = state.society.socialTension;
  const debtStress = Math.max(0, state.debt.debtToGdp - 0.55);
  const inflationStress = Math.max(0, state.macro.inflation - 0.12);

  const volQ = 0.06 + (tension > 60 ? 0.03 : 0) + (debtStress > 0 ? 0.03 : 0);
  let change = USD_INFLATION / 4 + volQ * z;

  const crisisProb = clamp(
    (tension - 55) / 250 + debtStress * 0.5 + inflationStress * 0.8,
    0,
    0.35,
  );
  if (rng() < crisisProb) {
    const jump = 0.06 + rng() * 0.19;
    change += jump;
    log.push(`Золото: кризисный скачок +${(jump * 100).toFixed(1)}%.`);
  } else if (rng() < 0.03) {
    const drop = 0.04 + rng() * 0.08;
    change -= drop;
  }

  rs.goldPriceUsd = clamp(rs.goldPriceUsd * (1 + change), 300, 20_000);
  rs.lastGoldChangePct = (rs.goldPriceUsd - oldPrice) / oldPrice;

  // 3. Стоимость хранения (списываем из fxUsd)
  const goldUsdVal = (rs.goldOzMln * rs.goldPriceUsd) / 1000;
  const storageFeeUsd = (goldUsdVal * rs.goldStorageCost) / 4;
  if (rs.fxUsd >= storageFeeUsd) {
    rs.fxUsd -= storageFeeUsd;
  } else {
    rs.fxUsd = 0;
  }
}

function updateDebtAggregates(state: WorldState): void {
  let totalLocal = 0;
  let totalUsd = 0;
  let principalNext = 0;
  let couponsNext = 0;
  const qNext = state.quarter + 1;
  const fx = state.macro.exchangeRate;

  for (const b of state.debt.bonds) {
    if (b.status !== 'active') continue;
    if (b.currency === 'local') totalLocal += b.remainingPrincipal;
    else totalUsd += b.remainingPrincipal;

    if (b.maturityQuarter === qNext) {
      principalNext += b.currency === 'usd' ? b.remainingPrincipal * fx : b.remainingPrincipal;
    }
    if (b.couponType !== 'discount' && b.nextCouponQuarter === qNext) {
      const freqQ = freqToQuarters(b.couponFrequency);
      const annualRate =
        b.couponType === 'fixed'
          ? b.couponRate
          : state.monetary.keyRate + b.couponSpread;
      const pay = b.remainingPrincipal * annualRate * (freqQ / 4);
      couponsNext += b.currency === 'usd' ? pay * fx : pay;
    }
  }

  const totalUsdInLocal = totalUsd * fx;
  const totalDebt = totalLocal + totalUsdInLocal;
  const annualGdp = state.macro.gdpReal * 4;

  state.debt.totalLocal = totalLocal;
  state.debt.totalUsd = totalUsd;
  state.debt.totalUsdInLocal = totalUsdInLocal;
  state.debt.totalDebt = totalDebt;
  state.debt.debtToGdp = annualGdp > 0 ? totalDebt / annualGdp : 0;
  state.debt.principalDueNextQuarter = principalNext;
  state.debt.couponsDueNextQuarter = couponsNext;
}

function updateMacroAndFiscal(
  state: WorldState,
  bondRes: ReturnType<typeof processBonds>,
  log: string[],
): {
  inflationComponents: ExplanationItem[];
  gdpComponents: ExplanationItem[];
  balanceComponents: ExplanationItem[];
} {
  const m = state.macro;
  const f = state.fiscal;
  const mon = state.monetary;

  // 1. Банковский спред и ставка по кредитам
  const bankSpread =
    0.015 +
    0.3 * f.riskPremium +
    0.2 * m.inflationExpectations +
    0.1 * (state.society.socialTension / 100) +
    0.1 * Math.abs(m.gdpGap) +
    0.25 * mon.reserveRequirement -
    0.01 * (mon.cbIndependence / 100 - 0.5);
  mon.creditRate = clamp(mon.keyRate + bankSpread, 0, 3.5);

  // 2. Бюджет: доходы (квартальные, млрд тгр)
  const gdp = m.gdpReal;
  const informal = clamp(m.informalShare, 0, 0.8);
  const comps = Object.values(state.firms).map((x) => x.taxCompliance);
  const avgCompliance = comps.length ? comps.reduce((a, b) => a + b, 0) / comps.length : 0.85;

  const vatRev = gdp * m.consumptionShare * f.vatRate * (1 - informal * 0.8) * avgCompliance;
  const incomeRev = gdp * 0.42 * f.incomeTaxRate * (1 - informal * 0.6) * 0.9;
  const profitRev = gdp * 0.16 * f.profitTaxRate * (1 - informal * 0.5) * avgCompliance;
  const propertyRev = gdp * 0.35 * f.propertyTaxRate * 0.85;
  const importRev = gdp * 0.22 * f.importTariffRate * (1 - informal * 0.3);
  const exportRev = gdp * 0.25 * f.exportTariffRate * (1 - informal * 0.2);

  const taxRevenues = vatRev + incomeRev + profitRev + propertyRev + importRev + exportRev;

  // 3. Расходы
  const spendSum =
    f.spending.social +
    f.spending.healthcare +
    f.spending.education +
    f.spending.infrastructure +
    f.spending.defense +
    f.spending.subsidies;

  f.spending.debtService =
    bondRes.couponsPaidLocal + bondRes.principalPaidLocal + bondRes.localBuybackCost;

  const expensesBeforePrint = spendSum + f.spending.debtService;

  // 4. Стабфонд, дефицит, печать
  let stabDelta =
    taxRevenues +
    bondRes.localIssuanceProceeds -
    expensesBeforePrint;
  f.stabilizingFund += stabDelta;

  let printed = 0;
  if (f.stabilizingFund < 0) {
    printed = -f.stabilizingFund;
    f.stabilizingFund = 0;
    // Печать денег бьёт по независимости ЦБ и ожиданиям
    mon.cbIndependence = clamp(mon.cbIndependence - Math.min(15, printed / 50), 0, 100);
    log.push(`Дефицит покрыт эмиссией: напечатано ${printed.toFixed(1)} млрд тгр.`);
  }

  f.revenuesTotal = taxRevenues + printed;
  f.expensesTotal = expensesBeforePrint;
  f.balance = f.revenuesTotal - f.expensesTotal;

  // 5. Риск-премия
  const indGap = independenceGap(state);
  f.riskPremium = clamp(
    0.01 +
      0.6 * Math.max(0, state.debt.debtToGdp - 0.4) +
      0.5 * m.inflation +
      0.001 * state.society.socialTension +
      0.04 * indGap,
    0.005,
    0.4,
  );

  // 6. ВВП и разрыв выпуска
  const oldGap = m.gdpGap;
  const realRate = mon.keyRate - m.inflationExpectations;
  const deltaSpend = printed > 0 ? printed / m.gdpPotential : 0;
  const demandShock =
    0.15 * deltaSpend -
    0.3 * ((realRate - 0.06) / 4) +
    0.05 * ((m.consumptionShare - 0.55) / 0.1) -
    0.05 * ((f.importTariffRate - 0.08) / 0.1);

  m.gdpGap = clamp(oldGap + 0.25 * demandShock - 0.1 * oldGap, -0.25, 0.25);
  m.gdpReal = m.gdpPotential * (1 + m.gdpGap);

  const productivityGain = 0.002;
  m.productivity *= 1 + productivityGain;
  m.gdpPotential *= 1 + 0.0015;

  // 7. Инфляция (годовая доля)
  const fxAnnualDepreciation =
    ((m.exchangeRate - 50) / 50) * 0.1; // грубый прокси, уточним позже

  const infGapComp = 1.5 * m.gdpGap;
  const infRateComp = 0.5 * (mon.creditRate - 0.10);
  const infExpectComp = m.inflationExpectations;
  const infIndComp = 0.3 * indGap;
  const infPrintComp = printed > 0 ? Math.min(0.15, printed / m.gdpReal * 0.5) : 0;
  const infProdComp = -0.2 * productivityGain;

  const newInflation = clamp(
    infExpectComp +
      infGapComp +
      infRateComp +
      infIndComp +
      infPrintComp +
      infProdComp +
      fxAnnualDepreciation,
    -0.05,
    2.0,
  );

  m.inflationExpectations = clamp(0.75 * m.inflationExpectations + 0.25 * newInflation, 0, 1.5);
  m.inflation = newInflation;

  // 8. Курс валюты
  const usdReserves = reservesUsd(state);
  const fxNoise = (Math.random() - 0.5) * 0.02; // заменим на rng ниже, но оставим предсказуемым?
  // используем детерминированный шок через seed квартала
  const rateDiff = (m.inflation - USD_INFLATION) / 4;
  const carry = -0.15 * ((mon.keyRate - m.inflationExpectations) / 4);
  const riskFx = 0.3 * (f.riskPremium - 0.02);
  const fxChange = clamp(rateDiff + carry + riskFx, -0.15, 0.25);
  m.exchangeRate = clamp(m.exchangeRate * (1 + fxChange), 5, 1000);

  // 9. Безработица (Оукен)
  const deltaGap = m.gdpGap - oldGap;
  m.unemployment = clamp(m.unemployment - 0.35 * deltaGap + 0.005, 0.01, 0.35);

  // 10. Реальные доходы (индекс)
  const quarterlyRealIncomeChange = (m.gdpGap * 0.4 - newInflation / 4) / 100;
  m.realIncomeIndex = Math.max(20, m.realIncomeIndex * (1 + quarterlyRealIncomeChange));

  // 11. Теневая экономика и коррупция
  const targetInformal = clamp(
    0.15 + 0.6 * Math.max(0, f.vatRate - 0.15) + 0.3 * Math.max(0, m.inflation - 0.1),
    0.05,
    0.65,
  );
  m.informalShare = clamp(0.9 * m.informalShare + 0.1 * targetInformal, 0.05, 0.65);

  // 12. Пересчёт резервов в тгр
  m.reserves = usdReserves * m.exchangeRate;

  // 13. Обновление агрегатов долга
  updateDebtAggregates(state);

  // Explain-компоненты
  const inflationComponents: ExplanationItem[] = [
    { label: 'ожидания', value: infExpectComp },
    { label: 'перегрев спроса', value: infGapComp },
    { label: 'стоимость кредита', value: infRateComp },
    { label: 'независимость ЦБ', value: infIndComp },
    { label: 'эмиссия', value: infPrintComp },
    { label: 'производительность', value: infProdComp },
  ];

  const gdpComponents: ExplanationItem[] = [
    { label: 'разрыв выпуска', value: m.gdpGap - oldGap },
    { label: 'потенциал', value: (m.gdpPotential / (m.gdpPotential / (1 + 0.0015)) - 1) },
  ];

  const balanceComponents: ExplanationItem[] = [
    { label: 'налоговые доходы', value: taxRevenues },
    { label: 'расходы', value: -expensesBeforePrint },
    { label: 'размещение ОФЗ', value: bondRes.localIssuanceProceeds },
    { label: 'эмиссия', value: printed },
  ];

  return { inflationComponents, gdpComponents, balanceComponents };
}

export function simulateQuarter(state: WorldState, decisions: Decisions): QuarterResult {
  const next: WorldState = JSON.parse(JSON.stringify(state));
  const rng = createRng(next.seed + next.quarter * 7919);
  const log: string[] = [];

  // 1. Применить решения
  applyDecisions(next, decisions, log);

  // 2. Облигации и откупы
  const bondRes = processBonds(next, decisions, log);

  // 3. Золото и резервы (сделка по текущей цене, затем эволюция цены)
  updateGoldAndReserves(next, decisions, rng, log);

  // 4. Макро, бюджет, долг
  const { inflationComponents, gdpComponents, balanceComponents } =
    updateMacroAndFiscal(next, bondRes, log);

  // 5. История
  next.history.push({
    quarter: next.quarter,
    gdpReal: next.macro.gdpReal,
    inflation: next.macro.inflation,
    unemployment: next.macro.unemployment,
    debtToGdp: next.debt.debtToGdp,
    approval: next.society.approval,
    socialTension: next.society.socialTension,
  });

  next.quarter += 1;

  const explanations: Explanation[] = [
    {
      metric: 'inflation',
      delta: next.macro.inflation,
      unit: 'pp',
      components: inflationComponents,
    },
    {
      metric: 'gdpReal',
      delta: next.macro.gdpReal,
      unit: 'bn',
      components: gdpComponents,
    },
    {
      metric: 'balance',
      delta: next.fiscal.balance,
      unit: 'bn',
      components: balanceComponents,
    },
  ];

  return {
    state: next,
    explanations,
    events: [],
    log,
  };
}
