// src/engine/scenario.ts
import { WorldState } from './types';

export const SCENARIO_STABLE: WorldState = {
  quarter: 1,
  scenarioId: 'stable_aurora',
  seed: 42,
  history: [],

  macro: {
    gdpReal: 10_000,
    gdpPotential: 10_200,
    gdpGap: -0.02,
    inflation: 0.06,              // 6% годовых
    inflationExpectations: 0.06,
    unemployment: 0.06,
    realIncomeIndex: 100,
    productivity: 100,
    investmentShare: 0.20,
    consumptionShare: 0.55,
    exchangeRate: 50,
    reserves: 1200,
    informalShare: 0.18,
    corruption: 45,
  },

  fiscal: {
    vatRate: 0.20,
    incomeTaxRate: 0.13,
    profitTaxRate: 0.20,
    propertyTaxRate: 0.02,
    exportTariffRate: 0.02,
    importTariffRate: 0.08,

    spending: {
      social: 110,
      healthcare: 85,
      education: 90,
      infrastructure: 100,
      defense: 95,
      subsidies: 70,
      debtService: 0,
    },

    revenuesTotal: 0,
    expensesTotal: 0,
    balance: 0,
    riskPremium: 0.02,
    stabilizingFund: 600,
  },

  debt: {
    bonds: [
      {
        id: 'ОФЗ-0001', currency: 'local',
        issuedQuarter: -11, maturityYears: 5, maturityQuarter: 9,
        couponType: 'fixed', couponRate: 0.11, couponSpread: 0,
        couponFrequency: 'quarterly', nextCouponQuarter: 1,
        faceValueTotal: 4000, remainingPrincipal: 4000,
        issueYield: 0.10, cumulativeBoughtBack: 0, boughtBackThisQuarter: 0,
        status: 'active',
      },
      {
        id: 'ОФЗ-0002', currency: 'local',
        issuedQuarter: -7, maturityYears: 10, maturityQuarter: 33,
        couponType: 'fixed', couponRate: 0.12, couponSpread: 0,
        couponFrequency: 'semiannual', nextCouponQuarter: 3,
        faceValueTotal: 3500, remainingPrincipal: 3500,
        issueYield: 0.115, cumulativeBoughtBack: 0, boughtBackThisQuarter: 0,
        status: 'active',
      },
      {
        id: 'ОФЗ-0003', currency: 'local',
        issuedQuarter: -3, maturityYears: 7, maturityQuarter: 25,
        couponType: 'floater', couponRate: 0, couponSpread: 0.015,
        couponFrequency: 'quarterly', nextCouponQuarter: 2,
        faceValueTotal: 2500, remainingPrincipal: 2500,
        issueYield: 0.115, cumulativeBoughtBack: 0, boughtBackThisQuarter: 0,
        status: 'active',
      },
      {
        id: 'ОФЗ-0004', currency: 'local',
        issuedQuarter: -1, maturityYears: 3, maturityQuarter: 11,
        couponType: 'fixed', couponRate: 0.125, couponSpread: 0,
        couponFrequency: 'quarterly', nextCouponQuarter: 1,
        faceValueTotal: 2500, remainingPrincipal: 2500,
        issueYield: 0.12, cumulativeBoughtBack: 0, boughtBackThisQuarter: 0,
        status: 'active',
      },
      {
        id: 'ОФЗ-0005', currency: 'local',
        issuedQuarter: -2, maturityYears: 15, maturityQuarter: 58,
        couponType: 'fixed', couponRate: 0.13, couponSpread: 0,
        couponFrequency: 'annual', nextCouponQuarter: 4,
        faceValueTotal: 3000, remainingPrincipal: 3000,
        issueYield: 0.13, cumulativeBoughtBack: 0, boughtBackThisQuarter: 0,
        status: 'active',
      },
      {
        id: 'ОФЗ-Д-0001', currency: 'usd',
        issuedQuarter: -5, maturityYears: 7, maturityQuarter: 23,
        couponType: 'fixed', couponRate: 0.055, couponSpread: 0,
        couponFrequency: 'semiannual', nextCouponQuarter: 2,
        faceValueTotal: 50, remainingPrincipal: 50,
        issueYield: 0.055, cumulativeBoughtBack: 0, boughtBackThisQuarter: 0,
        status: 'active',
      },
    ],
    nextLocalSeq: 6,
    nextUsdSeq: 2,

    totalLocal: 15500,
    totalUsd: 50,
    totalUsdInLocal: 2500,
    totalDebt: 18000,
    debtToGdp: 0.45,

    principalDueNextQuarter: 0,
    couponsDueNextQuarter: 0,

    capacityLocalThisQuarter: 500,
    capacityUsdThisQuarter: 20,
  },

  monetary: {
    keyRate: 0.14,              // 14% годовых
    creditRate: 0.18,
    reserveRequirement: 0.04,
    qeActive: false,
    qeVolume: 0,
    cbIndependence: 65,
  },

  firms: {
    energy_1: {
      id: 'energy_1', name: 'Аврора-Энерго', sector: 'energy',
      revenue: 1800, marketShare: 0.65, debt: 2200, employees: 120,
      investment: 140, productivity: 102, exportShare: 0.05,
      taxCompliance: 0.85, corruptionLevel: 50, stateOwned: false,
      ownerEliteId: 'oligarchs', loyaltyToGov: 60, subsidiesReceived: 25,
    },
    energy_2: {
      id: 'energy_2', name: 'Тугрик-Нефть', sector: 'energy',
      revenue: 1100, marketShare: 0.35, debt: 1300, employees: 45,
      investment: 110, productivity: 98, exportShare: 0.45,
      taxCompliance: 0.8, corruptionLevel: 55, stateOwned: false,
      ownerEliteId: 'oligarchs', loyaltyToGov: 55, subsidiesReceived: 15,
    },
    industry_1: {
      id: 'industry_1', name: 'Аврора-Маш', sector: 'industry',
      revenue: 950, marketShare: 0.40, debt: 900, employees: 210,
      investment: 70, productivity: 95, exportShare: 0.15,
      taxCompliance: 0.9, corruptionLevel: 35, stateOwned: false,
      ownerEliteId: 'industrialists', loyaltyToGov: 65, subsidiesReceived: 10,
    },
    industry_2: {
      id: 'industry_2', name: 'МеталлТугрик', sector: 'industry',
      revenue: 1200, marketShare: 0.45, debt: 1500, employees: 130,
      investment: 90, productivity: 100, exportShare: 0.50,
      taxCompliance: 0.82, corruptionLevel: 45, stateOwned: false,
      ownerEliteId: 'oligarchs', loyaltyToGov: 50, subsidiesReceived: 18,
    },
    agri_1: {
      id: 'agri_1', name: 'Хлебная Нива', sector: 'agri',
      revenue: 500, marketShare: 0.35, debt: 300, employees: 160,
      investment: 25, productivity: 92, exportShare: 0.20,
      taxCompliance: 0.92, corruptionLevel: 25, stateOwned: false,
      ownerEliteId: 'industrialists', loyaltyToGov: 70, subsidiesReceived: 12,
    },
    services_1: {
      id: 'services_1', name: 'Тугрик-Ритейл', sector: 'services',
      revenue: 1400, marketShare: 0.30, debt: 700, employees: 180,
      investment: 40, productivity: 105, exportShare: 0,
      taxCompliance: 0.88, corruptionLevel: 30, stateOwned: false,
      ownerEliteId: 'oligarchs', loyaltyToGov: 60, subsidiesReceived: 8,
    },
    services_2: {
      id: 'services_2', name: 'Аврора-Транс', sector: 'services',
      revenue: 700, marketShare: 0.20, debt: 450, employees: 90,
      investment: 35, productivity: 97, exportShare: 0.05,
      taxCompliance: 0.85, corruptionLevel: 40, stateOwned: false,
      ownerEliteId: 'regional_barons', loyaltyToGov: 65, subsidiesReceived: 10,
    },
    export_1: {
      id: 'export_1', name: 'ЭкспортТугрик', sector: 'export',
      revenue: 1300, marketShare: 0.50, debt: 1100, employees: 60,
      investment: 60, productivity: 101, exportShare: 0.85,
      taxCompliance: 0.78, corruptionLevel: 50, stateOwned: false,
      ownerEliteId: 'foreign_capital', loyaltyToGov: 55, subsidiesReceived: 14,
    },
  },

  society: {
    approval: 52,
    socialTension: 35,
    politicalCapital: 60,

    strata: {
      formal_workers: { id: 'formal_workers', name: 'Формальные работники', populationShare: 0.25, realIncome: 100, mood: 0, trust: 50, grievance: 25, mobilization: 55, leverage: 65, demands: ['индексация зарплат', 'защита занятости'] },
      public_workers: { id: 'public_workers', name: 'Бюджетники', populationShare: 0.12, realIncome: 92, mood: -5, trust: 48, grievance: 30, mobilization: 60, leverage: 55, demands: ['повышение финансирования', 'снижение нагрузки'] },
      informal: { id: 'informal', name: 'Неформалы', populationShare: 0.15, realIncome: 75, mood: -10, trust: 40, grievance: 35, mobilization: 30, leverage: 45, demands: ['амнистия', 'доступ к соцзащите'] },
      rural: { id: 'rural', name: 'Сельские жители', populationShare: 0.10, realIncome: 82, mood: -5, trust: 45, grievance: 30, mobilization: 40, leverage: 40, demands: ['дешёвое топливо', 'субсидии селу'] },
      youth_students: { id: 'youth_students', name: 'Молодёжь и студенты', populationShare: 0.08, realIncome: 85, mood: -8, trust: 42, grievance: 28, mobilization: 50, leverage: 35, demands: ['рабочие места', 'образование'] },
      pensioners: { id: 'pensioners', name: 'Пенсионеры', populationShare: 0.12, realIncome: 88, mood: -2, trust: 55, grievance: 28, mobilization: 35, leverage: 50, demands: ['индексация пенсий', 'медицина'] },
      unemployed: { id: 'unemployed', name: 'Безработные', populationShare: 0.08, realIncome: 60, mood: -15, trust: 38, grievance: 45, mobilization: 40, leverage: 30, demands: ['пособия', 'вакансии'] },
      migrants: { id: 'migrants', name: 'Мигранты и меньшинства', populationShare: 0.05, realIncome: 70, mood: -5, trust: 45, grievance: 30, mobilization: 20, leverage: 20, demands: ['правовая защита'] },
      rich_non_elite: { id: 'rich_non_elite', name: 'Богатые (не элита)', populationShare: 0.05, realIncome: 180, mood: 5, trust: 52, grievance: 15, mobilization: 25, leverage: 60, demands: ['защита собственности', 'низкие налоги'] },
    },

    elites: {
      oligarchs: { id: 'oligarchs', name: 'Олигархи и собственники', leverage: 85, loyalty: 55, fear: 30, capitalShare: 0.40, demand: 'Налоговые льготы и защита от антимонопольных проверок', mood: 5 },
      industrialists: { id: 'industrialists', name: 'Промышленники', leverage: 65, loyalty: 60, fear: 20, capitalShare: 0.20, demand: 'Дешёвый кредит и госзаказ', mood: 0 },
      bankers: { id: 'bankers', name: 'Банкиры', leverage: 60, loyalty: 55, fear: 25, capitalShare: 0.15, demand: 'Мягкая ставка и послабления по нормативам', mood: -5 },
      bureaucracy: { id: 'bureaucracy', name: 'Бюрократия', leverage: 55, loyalty: 60, fear: 35, capitalShare: 0.10, demand: 'Ресурсы на администрирование и свобода рук', mood: 0 },
      security: { id: 'security', name: 'Силовики', leverage: 70, loyalty: 65, fear: 30, capitalShare: 0.08, demand: 'Рост оборонного бюджета и полномочий', mood: 5 },
      regional_barons: { id: 'regional_barons', name: 'Региональные бароны', leverage: 50, loyalty: 55, fear: 25, capitalShare: 0.08, demand: 'Трансферты и автономия', mood: 0 },
      media_intelligentsia: { id: 'media_intelligentsia', name: 'Медиа и интеллигенция', leverage: 45, loyalty: 40, fear: 20, capitalShare: 0.04, demand: 'Свобода слова и финансирование культуры', mood: -10 },
      technocrats: { id: 'technocrats', name: 'Технократы', leverage: 40, loyalty: 65, fear: 15, capitalShare: 0.03, demand: 'Автономия ЦБ и предсказуемость реформ', mood: 5 },
      foreign_capital: { id: 'foreign_capital', name: 'Иностранный капитал', leverage: 55, loyalty: 50, fear: 20, capitalShare: 0.12, demand: 'Стабильный курс и защита прав инвесторов', mood: 0 },
    },
  },
};
