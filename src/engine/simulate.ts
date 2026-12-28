// src/engine/simulate.ts
import {
  WorldState, Decisions, QuarterResult, Explanation, ExplanationItem,
  BondIssue, CouponFrequency, BondCurrency, CouponType,
} from './types';
import { createRng, RNG } from './rng';
import { updateSocietyAndElites } from './society';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const freqToQuarters = (f: CouponFrequency): number =>
  f === 'quarterly' ? 1 : f === 'semiannual' ? 2 : 4;

const USD_INFLATION = 0.025;
const USD_BASE_RATE = 0.045;

function independenceGap(state: WorldState): number {
  return Math.max(0, (50 - state.monetary.cbIndependence) / 100);
}

export function countryRisk(state: WorldState): number {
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

export function requiredYieldLocal(state: WorldState, years: number): number {
  return clamp(state.monetary.keyRate + termPremium(years) + countryRisk(state), 0, 0.9);
}

export function reservesUsd(state: WorldState): number {
  const r = state.reservesState;
  return r.fxUsd + (r.goldOzMln * r.goldPriceUsd) / 1000;
}

export function requiredYieldUsd(state: WorldState, years: number): number {
  const fxRisk = state.macro.reserves < 400 ? 0.03 : 0.01;
  return clamp(USD_BASE_RATE + 0.0015 * years + countryRisk(state) * 0.7 + fxRisk, 0.02, 0.6);
}

export function computeCapacities(state: WorldState): { local: number; usd: number } {
  const conf =
    (0.6 + 0.4 * (state.society.approval / 100)) *
    (0.7 + 0.3 * (state.monetary.cbIndependence / 100));
  const debtHeadroom = Math.max(0.2, 1 - Math.max(0, state.debt.debtToGdp - 0.35) / 0.6);
  const local = Math.max(50, 0.05 * state.macro.gdpReal * conf * debtHeadroom);
  const resFactor = Math.max(0.3, Math.min(2, reservesUsd(state) / 30));
  const usd = Math.max(2, 12 * resFactor * conf * debtHeadroom);
  return { local, usd };
}

export interface IssuanceQuote {
  requiredYield: number;      // годовая доля
  baseRemainingCapacity: number;
  effectiveCapacity: number;  // с учётом купона
  attractiveness: number;     // 0..1.2
  estimatedProceeds: number;  // для дисконта/номинала
}

export function quoteBondIssuance(
  state: WorldState,
  params: {
    currency: BondCurrency;
    maturityYears: number;
    couponType: CouponType;
    couponRatePct?: number;    // % годовых для fixed
    couponSpreadPct?: number;  // % годовых сверх КС для floater
  },
  usedLocalCap = 0,
  usedUsdCap = 0,
): IssuanceQuote {
  const years = clamp(Math.round(params.maturityYears), 1, 20);
  const isUsd = params.currency === 'usd';
  const caps = computeCapacities(state);
  const baseTotal = isUsd ? caps.usd : caps.local;
  const used = isUsd ? usedUsdCap : usedLocalCap;
  const baseRemainingCapacity = Math.max(0, baseTotal - used);
  const requiredYield = isUsd ? requiredYieldUsd(state, years) : requiredYieldLocal(state, years);

  let effCoupon = requiredYield;
  if (params.couponType === 'fixed') {
    effCoupon = (params.couponRatePct ?? requiredYield * 100) / 100;
  } else if (params.couponType === 'floater') {
    const spread = (params.couponSpreadPct ?? Math.max(0, (requiredYield - state.monetary.keyRate) * 100)) / 100;
    effCoupon = state.monetary.keyRate + spread;
  }

  const gap = effCoupon - requiredYield;
  let attractiveness = 1;
  if (params.couponType !== 'discount') {
    if (gap >= 0) {
      attractiveness = 1 + Math.min(0.25, gap * 1.5);
    } else {
      attractiveness = clamp(1 + gap * 6, 0.05, 1);
    }
  }

  const effectiveCapacity = Math.max(0, baseRemainingCapacity * attractiveness);
  const estProceeds =
    params.couponType === 'discount'
      ? effectiveCapacity / Math.pow(1 + requiredYield, years)
      : effectiveCapacity;

  return {
    requiredYield,
    baseRemainingCapacity,
    effectiveCapacity,
    attractiveness,
    estimatedProceeds: estProceeds,
  };
}

export interface BuybackQuote {
  maxFace: number;
  face: number;
  pricePct: number;       // средняя цена в % от номинала
  effectiveYieldPct: number; // средняя доходность с учётом порогов
  totalCost: number;      // в валюте выпуска
  stepsCrossed: number;
}

export function bondMarketPriceFactor(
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
    bond.couponType === 'fixed' ? bond.couponRate : state.monetary.keyRate + bond.couponSpread;
  const couponPay = annualCoupon * (freqQ / 4);

  let pv = 0;
  for (let t = 1; t <= periods; t++) {
    pv += couponPay / Math.pow(1 + periodRate, t);
  }
  pv += 1 / Math.pow(1 + periodRate, periods);
  return pv;
}

// Пошаговый расчёт откупа: каждые 5% накопленного откупа повышают доходность откупа на +1%
export function quoteBondBuyback(
  state: WorldState,
  bond: BondIssue,
  requestedFace?: number,
): BuybackQuote {
  const maxFace = bond.remainingPrincipal;
  const face = clamp(requestedFace ?? maxFace, 0, maxFace);
  if (face <= 0 || bond.faceValueTotal <= 0) {
    return {
      maxFace,
      face: 0,
      pricePct: 100,
      effectiveYieldPct: 0,
      totalCost: 0,
      stepsCrossed: 0,
    };
  }

  const yearsRem = Math.max(0.25, (bond.maturityQuarter - state.quarter + 1) / 4);
  const baseYield =
    bond.currency === 'local' ? requiredYieldLocal(state, yearsRem) : requiredYieldUsd(state, yearsRem);

  const stepUnit = bond.faceValueTotal * 0.05;
  let bought = bond.cumulativeBoughtBack;
  let remaining = face;
  let totalCost = 0;
  let weightedYield = 0;

  // защита от бесконечного цикла
  let guard = 0;
  while (remaining > 1e-9 && guard < 500) {
    guard++;
    const stepIdx = Math.floor(bought / stepUnit);
    const nextBoundary = (stepIdx + 1) * stepUnit;
    const chunk = Math.min(remaining, Math.max(1e-6, nextBoundary - bought));
    const y = baseYield + 0.01 * stepIdx;
    const pf = bondMarketPriceFactor(bond, state, y);
    totalCost += chunk * pf;
    weightedYield += chunk * y;
    bought += chunk;
    remaining -= chunk;
  }

  const avgPrice = totalCost / face;
  const avgYield = weightedYield / face;
  const stepsCrossed =
    Math.floor((bond.cumulativeBoughtBack + face) / stepUnit) -
    Math.floor(bond.cumulativeBoughtBack / stepUnit);

  return {
    maxFace,
    face,
    pricePct: avgPrice * 100,
    effectiveYieldPct: avgYield * 100,
    totalCost,
    stepsCrossed,
  };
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
      if (key === 'debtService' || key === 'agitation') continue;
      const val = d.spending[key];
      if (val !== undefined) f.spending[key] = Math.max(0, val);
    }
  }

  if (d.agitationCampaigns) {
    const total = d.agitationCampaigns.reduce((acc, c) => acc + Math.max(0, c.budget), 0);
    f.spending.agitation = total;
  } else {
    f.spending.agitation = 0;
  }

  if (d.keyRate !== undefined) m.keyRate = clamp(d.keyRate, 0, 3);
  if (d.reserveRequirement !== undefined) m.reserveRequirement = clamp(d.reserveRequirement, 0, 0.5);
  if (d.qeActive !== undefined) m.qeActive = d.qeActive;
  if (d.qeVolume !== undefined) m.qeVolume = Math.max(0, d.qeVolume);

  if (d.useStabilizingFund !== undefined) {
    const delta = d.useStabilizingFund;
    if (delta >= 0) f.stabilizingFund += delta;
    else f.stabilizingFund -= Math.min(f.stabilizingFund, -delta);
  }

  if (d.fxIntervention !== undefined && d.fxIntervention !== 0) {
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

function processBonds(state: WorldState, d: Decisions, log: string[]) {
  let couponsPaidLocal = 0;
  let principalPaidLocal = 0;
  let localIssuanceProceeds = 0;
  let localBuybackCost = 0;
  let usdIssuanceProceeds = 0;
  let usdBuybackCost = 0;

  const q = state.quarter;
  const fx = state.macro.exchangeRate;

  for (const b of state.debt.bonds) b.boughtBackThisQuarter = 0;

  for (const b of state.debt.bonds) {
    if (b.status !== 'active') continue;
    if (b.issuedQuarter === q) continue;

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

    if (b.couponType !== 'discount' && b.nextCouponQuarter === q) {
      const freqQ = freqToQuarters(b.couponFrequency);
      const annualRate =
        b.couponType === 'fixed' ? b.couponRate : state.monetary.keyRate + b.couponSpread;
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

  if (d.bondBuybacks?.length) {
    for (const bb of d.bondBuybacks) {
      const b = state.debt.bonds.find((x) => x.id === bb.bondId && x.status === 'active');
      if (!b) {
        log.push(`Откуп ${bb.bondId}: выпуск не найден или неактивен.`);
        continue;
      }
      const quote = quoteBondBuyback(state, b, bb.amount);
      const faceAmount = quote.face;
      if (faceAmount <= 0) continue;

      const cost = quote.totalCost;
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
        `Откуп ${b.id}: ${faceAmount.toFixed(1)} (${((faceAmount / b.faceValueTotal) * 100).toFixed(2)}%) по средней цене ${quote.pricePct.toFixed(1)}% (ср. дох. ${quote.effectiveYieldPct.toFixed(1)}%, шагов +1%: ${quote.stepsCrossed}).`,
      );
    }
  }

  const capBefore = computeCapacities(state);
  let remCapLocal = capBefore.local;
  let remCapUsd = capBefore.usd;

  if (d.bondIssuances?.length) {
    for (const iss of d.bondIssuances) {
      const years = clamp(Math.round(iss.maturityYears), 1, 20);
      const isUsd = iss.currency === 'usd';
      const quote = quoteBondIssuance(
        state,
        {
          currency: iss.currency,
          maturityYears: years,
          couponType: iss.couponType,
          couponRatePct: iss.couponRate !== undefined ? iss.couponRate * 100 : undefined,
          couponSpreadPct: iss.couponSpread !== undefined ? iss.couponSpread * 100 : undefined,
        },
        capBefore.local - remCapLocal,
        capBefore.usd - remCapUsd,
      );

      const capRem = quote.effectiveCapacity;
      const amount = Math.min(Math.max(0, iss.amount), capRem);
      if (amount <= 0) {
        log.push(`Выпуск отклонён: нет ёмкости рынка при таких параметрах купона (${iss.currency}).`);
        continue;
      }
      if (amount < iss.amount) {
        log.push(`Выпуск урезан рынком: запрошено ${iss.amount.toFixed(1)}, размещено ${amount.toFixed(1)}.`);
      }

      const yieldBase = quote.requiredYield;
      const qNow = state.quarter;
      const maturityQuarter = qNow + years * 4;

      let couponRate = 0;
      let couponSpread = 0;
      if (iss.couponType === 'fixed') {
        couponRate = clamp(iss.couponRate ?? yieldBase, 0, 1);
      } else if (iss.couponType === 'floater') {
        couponSpread = iss.couponSpread ?? Math.max(0, yieldBase - state.monetary.keyRate);
      }

      const freqQ = freqToQuarters(iss.couponFrequency);
      const nextCouponQuarter = iss.couponType === 'discount' ? maturityQuarter + 999 : qNow + freqQ;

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
        remCapUsd = Math.max(0, remCapUsd - amount);
        state.reservesState.fxUsd += amount;
      } else {
        remCapLocal = Math.max(0, remCapLocal - amount);
      }

      log.push(
        `Размещён ${id}: ${amount.toFixed(1)} ${isUsd ? 'млрд USD' : 'млрд тгр'}, ${years} лет, ${iss.couponType}, дох. ${(yieldBase * 100).toFixed(1)}%.`,
      );
    }
  }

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

function updateGoldAndReserves(state: WorldState, d: Decisions, rng: RNG, log: string[]): void {
  const rs = state.reservesState;
  const oldPrice = rs.goldPriceUsd;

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

  const z = (rng.next() + rng.next() + rng.next() + rng.next() - 2) * Math.sqrt(3);
  const tension = state.society.socialTension;
  const debtStress = Math.max(0, state.debt.debtToGdp - 0.55);
  const inflationStress = Math.max(0, state.macro.inflation - 0.12);

  const volQ = 0.06 + (tension > 60 ? 0.03 : 0) + (debtStress > 0 ? 0.03 : 0);
  let change = USD_INFLATION / 4 + volQ * z;

  const crisisProb = clamp((tension - 55) / 250 + debtStress * 0.5 + inflationStress * 0.8, 0, 0.35);
  if (rng.chance(crisisProb)) {
    const jump = 0.06 + rng.next() * 0.19;
    change += jump;
    log.push(`Золото: кризисный скачок +${(jump * 100).toFixed(1)}%.`);
  } else if (rng.chance(0.03)) {
    const drop = 0.04 + rng.next() * 0.08;
    change -= drop;
  }

  rs.goldPriceUsd = clamp(rs.goldPriceUsd * (1 + change), 300, 20_000);
  rs.lastGoldChangePct = (rs.goldPriceUsd - oldPrice) / oldPrice;

  const goldUsdVal = (rs.goldOzMln * rs.goldPriceUsd) / 1000;
  const storageFeeUsd = (goldUsdVal * rs.goldStorageCost) / 4;
  rs.fxUsd = Math.max(0, rs.fxUsd - storageFeeUsd);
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
        b.couponType === 'fixed' ? b.couponRate : state.monetary.keyRate + b.couponSpread;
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

export function simulateQuarter(state: WorldState, decisions: Decisions): QuarterResult {
  const next: WorldState = JSON.parse(JSON.stringify(state));
  const rng = createRng(next.seed + next.quarter * 7919);
  const log: string[] = [];

  const prevInflation = next.macro.inflation;
  const prevGdp = next.macro.gdpReal;
  const prevBalance = next.fiscal.balance;
  const prevGdpGap = next.macro.gdpGap;
  const prevUnemployment = next.macro.unemployment;
  const prevRealIncome = next.macro.realIncomeIndex;
  const prevKeyRate = next.monetary.keyRate;
  const prevVatRate = next.fiscal.vatRate;
  const prevProfitTaxRate = next.fiscal.profitTaxRate;
  const prevSocialSpending = next.fiscal.spending.social;
  const prevHealthcareSpending = next.fiscal.spending.healthcare;
  const prevEducationSpending = next.fiscal.spending.education;
  const prevDefenseSpending = next.fiscal.spending.defense;
  const prevInfrastructureSpending = next.fiscal.spending.infrastructure;
  const prevSubsidies = next.fiscal.spending.subsidies;
  const prevExchangeRate = next.macro.exchangeRate;

  applyDecisions(next, decisions, log);
  const bondRes = processBonds(next, decisions, log);
  updateGoldAndReserves(next, decisions, rng, log);

  const m = next.macro;
  const f = next.fiscal;
  const mon = next.monetary;

  const bankSpread =
    0.015 +
    0.3 * f.riskPremium +
    0.2 * m.inflationExpectations +
    0.1 * (next.society.socialTension / 100) +
    0.1 * Math.abs(m.gdpGap) +
    0.25 * mon.reserveRequirement -
    0.01 * (mon.cbIndependence / 100 - 0.5);
  mon.creditRate = clamp(mon.keyRate + bankSpread, 0, 3.5);

  const gdp = m.gdpReal;
  const informal = clamp(m.informalShare, 0, 0.8);
  const comps = Object.values(next.firms).map((x) => x.taxCompliance);
  const avgCompliance = comps.length ? comps.reduce((a, b) => a + b, 0) / comps.length : 0.85;

  const vatRev = gdp * m.consumptionShare * f.vatRate * (1 - informal * 0.8) * avgCompliance;
  const incomeRev = gdp * 0.42 * f.incomeTaxRate * (1 - informal * 0.6) * 0.9;
  const profitRev = gdp * 0.16 * f.profitTaxRate * (1 - informal * 0.5) * avgCompliance;
  const propertyRev = gdp * 0.35 * f.propertyTaxRate * 0.85;
  const importRev = gdp * 0.22 * f.importTariffRate * (1 - informal * 0.3);
  const exportRev = gdp * 0.25 * f.exportTariffRate * (1 - informal * 0.2);

  const taxRevenues = vatRev + incomeRev + profitRev + propertyRev + importRev + exportRev;

  const spendSum =
    f.spending.social +
    f.spending.healthcare +
    f.spending.education +
    f.spending.infrastructure +
    f.spending.defense +
    f.spending.subsidies +
    f.spending.agitation;

  f.spending.debtService =
    bondRes.couponsPaidLocal + bondRes.principalPaidLocal + bondRes.localBuybackCost;

  const expensesBeforePrint = spendSum + f.spending.debtService;

  const stabDelta = taxRevenues + bondRes.localIssuanceProceeds - expensesBeforePrint;
  f.stabilizingFund += stabDelta;

  let printed = 0;
  if (f.stabilizingFund < 0) {
    printed = -f.stabilizingFund;
    f.stabilizingFund = 0;
    mon.cbIndependence = clamp(mon.cbIndependence - Math.min(15, printed / 50), 0, 100);
    log.push(`Дефицит покрыт эмиссией: напечатано ${printed.toFixed(1)} млрд тгр.`);
  }

  f.revenuesTotal = taxRevenues + printed;
  f.expensesTotal = expensesBeforePrint;
  f.balance = f.revenuesTotal - f.expensesTotal;

  const indGap = independenceGap(next);
  f.riskPremium = clamp(
    0.01 +
      0.6 * Math.max(0, next.debt.debtToGdp - 0.4) +
      0.5 * m.inflation +
      0.001 * next.society.socialTension +
      0.04 * indGap,
    0.005,
    0.4,
  );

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

  const fxAnnualDepreciation = ((m.exchangeRate - 50) / 50) * 0.1;

  const infGapComp = 1.5 * m.gdpGap;
  const infRateComp = 0.5 * (mon.creditRate - 0.10);
  const infIndComp = 0.3 * indGap;
  const infPrintComp = printed > 0 ? Math.min(0.15, (printed / m.gdpReal) * 0.5) : 0;
  const infProdComp = -0.2 * productivityGain;
  const infFxComp = fxAnnualDepreciation;

  const inflationTarget =
    m.inflationExpectations +
    infGapComp +
    infRateComp +
    infIndComp +
    infPrintComp +
    infProdComp +
    infFxComp;

  const newInflation = clamp(inflationTarget, -0.05, 2.0);
  const newExpectations = clamp(0.75 * m.inflationExpectations + 0.25 * newInflation, 0, 1.5);

  const infDeltaExpectations = newExpectations - m.inflationExpectations;
  m.inflationExpectations = newExpectations;
  m.inflation = newInflation;

  const rateDiff = (m.inflation - USD_INFLATION) / 4;
  const carry = -0.15 * ((mon.keyRate - m.inflationExpectations) / 4);
  const riskFx = 0.3 * (f.riskPremium - 0.02);
  const fxNoise = (rng.next() - 0.5) * 0.01;
  const fxChange = clamp(rateDiff + carry + riskFx + fxNoise, -0.15, 0.25);
  m.exchangeRate = clamp(m.exchangeRate * (1 + fxChange), 5, 1000);

  const deltaGap = m.gdpGap - oldGap;
  m.unemployment = clamp(m.unemployment - 0.35 * deltaGap + 0.005, 0.01, 0.35);

  const quarterlyRealIncomeChange = (m.gdpGap * 0.4 - newInflation / 4) / 100;
  m.realIncomeIndex = Math.max(20, m.realIncomeIndex * (1 + quarterlyRealIncomeChange));

  const targetInformal = clamp(
    0.15 + 0.6 * Math.max(0, f.vatRate - 0.15) + 0.3 * Math.max(0, m.inflation - 0.1),
    0.05,
    0.65,
  );
  m.informalShare = clamp(0.9 * m.informalShare + 0.1 * targetInformal, 0.05, 0.65);
  m.reserves = reservesUsd(next) * m.exchangeRate;

  updateDebtAggregates(next);

  updateSocietyAndElites(
    next,
    decisions,
    rng,
    {
      prevInflation,
      prevUnemployment,
      prevRealIncome,
      prevGdpGap,
      prevKeyRate,
      prevVatRate,
      prevProfitTaxRate,
      prevSocialSpending,
      prevHealthcareSpending,
      prevEducationSpending,
      prevDefenseSpending,
      prevInfrastructureSpending,
      prevSubsidies,
      prevExchangeRate,
      printedMoney: printed,
    },
    log,
  );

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

  const inflationComponents: ExplanationItem[] = [
    { label: 'ожидания (сдвиг)', value: (infDeltaExpectations + prevInflation) * 100 },
    { label: 'перегрев спроса', value: infGapComp * 100 },
    { label: 'стоимость кредита', value: infRateComp * 100 },
    { label: 'независимость ЦБ', value: infIndComp * 100 },
    { label: 'эмиссия', value: infPrintComp * 100 },
    { label: 'производительность', value: infProdComp * 100 },
    { label: 'курсовой эффект', value: infFxComp * 100 },
  ];

  const gdpPotentialDelta = m.gdpPotential * (1 + m.gdpGap) - (m.gdpPotential / 1.0015) * (1 + prevGdpGap);
  const gdpGapEffect = m.gdpPotential * (m.gdpGap - prevGdpGap);
  const gdpComponents: ExplanationItem[] = [
    { label: 'рост потенциала', value: gdpPotentialDelta - gdpGapEffect },
    { label: 'изменение разрыва', value: gdpGapEffect },
  ];

  const balanceComponents: ExplanationItem[] = [
    { label: 'налоговые доходы', value: taxRevenues },
    { label: 'расходы', value: -expensesBeforePrint },
    { label: 'эмиссия', value: printed },
  ];

  const explanations: Explanation[] = [
    {
      metric: 'inflation',
      delta: (next.macro.inflation - prevInflation) * 100,
      unit: 'pp',
      components: inflationComponents,
    },
    {
      metric: 'gdpReal',
      delta: next.macro.gdpReal - prevGdp,
      unit: 'bn',
      components: gdpComponents,
    },
    {
      metric: 'balance',
      delta: next.fiscal.balance - prevBalance,
      unit: 'bn',
      components: balanceComponents,
    },
    {
      metric: 'approval',
      delta: next.society.approval,
      unit: 'pct',
      components: [
        { label: 'взвешенное доверие страт', value: next.society.approval },
        { label: 'соц. напряжение', value: -next.society.socialTension * 0.2 },
      ],
    },
  ];

  return { state: next, explanations, events: [], log };
}
