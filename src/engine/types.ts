// src/engine/types.ts
// Деньги: млрд тгр (или млрд usd для валютных). Ставки/налоги/инфляция — годовые доли.
// В UI конвертируем в % годовых. Время: квартал.

export type SectorId = 'energy' | 'industry' | 'agri' | 'services' | 'export';

export type StratumId =
  | 'formal_workers' | 'public_workers' | 'informal' | 'rural'
  | 'youth_students' | 'pensioners' | 'unemployed' | 'migrants' | 'rich_non_elite';

export type EliteId =
  | 'oligarchs' | 'industrialists' | 'bankers' | 'bureaucracy'
  | 'security' | 'regional_barons' | 'media_intelligentsia'
  | 'technocrats' | 'foreign_capital';

export interface MacroState {
  gdpReal: number;               // квартальный ВВП, млрд тгр
  gdpPotential: number;          // квартальный потенциальный ВВП
  gdpGap: number;                // разрыв выпуска (доля)
  inflation: number;             // годовая доля
  inflationExpectations: number; // годовая доля
  unemployment: number;          // доля рабочей силы
  realIncomeIndex: number;       // база 100
  productivity: number;          // индекс, база 100
  investmentShare: number;       // доля ВВП
  consumptionShare: number;      // доля ВВП
  exchangeRate: number;          // тгр за 1 USD
  reserves: number;              // суммарные ЗВР (FX + золото), млрд тгр
  informalShare: number;         // доля теневой экономики
  corruption: number;            // 0..100
}

export interface FiscalState {
  vatRate: number;
  incomeTaxRate: number;
  profitTaxRate: number;
  propertyTaxRate: number;
  exportTariffRate: number;
  importTariffRate: number;

  spending: {
    social: number;
    healthcare: number;
    education: number;
    infrastructure: number;
    defense: number;
    subsidies: number;
    debtService: number;
  };

  revenuesTotal: number;
  expensesTotal: number;
  balance: number;
  riskPremium: number;           // годовая доля
  stabilizingFund: number;
}

export type BondCurrency = 'local' | 'usd';
export type CouponType = 'fixed' | 'floater' | 'discount';
export type CouponFrequency = 'quarterly' | 'semiannual' | 'annual';
export type BondStatus = 'active' | 'matured' | 'bought_back';

export interface BondIssue {
  id: string;
  currency: BondCurrency;
  issuedQuarter: number;
  maturityYears: number;
  maturityQuarter: number;
  couponType: CouponType;
  couponRate: number;
  couponSpread: number;
  couponFrequency: CouponFrequency;
  nextCouponQuarter: number;
  faceValueTotal: number;
  remainingPrincipal: number;
  issueYield: number;
  cumulativeBoughtBack: number;
  boughtBackThisQuarter: number;
  status: BondStatus;
}

export interface DebtState {
  bonds: BondIssue[];
  nextLocalSeq: number;
  nextUsdSeq: number;

  totalLocal: number;
  totalUsd: number;
  totalUsdInLocal: number;
  totalDebt: number;
  debtToGdp: number;

  principalDueNextQuarter: number;
  couponsDueNextQuarter: number;

  capacityLocalThisQuarter: number;
  capacityUsdThisQuarter: number;
}

export interface MonetaryState {
  keyRate: number;
  creditRate: number;
  reserveRequirement: number;
  qeActive: boolean;
  qeVolume: number;
  cbIndependence: number;
}

export interface ReservesState {
  fxUsd: number;               // млрд USD
  goldOzMln: number;           // млн тройских унций
  goldPriceUsd: number;        // USD за унцию
  goldStorageCost: number;     // годовая доля (0.002)
  goldSpread: number;          // доля комиссии/спреда (0.015)
  maxGoldTradeUsd: number;     // лимит сделки за квартал, млрд USD
  lastGoldChangePct: number;   // изменение цены за прошлый квартал (доля)
}

export interface FirmState {
  id: string;
  name: string;
  sector: SectorId;
  revenue: number;
  marketShare: number;
  debt: number;
  employees: number;
  investment: number;
  productivity: number;
  exportShare: number;
  taxCompliance: number;
  corruptionLevel: number;
  stateOwned: boolean;
  ownerEliteId?: EliteId;
  loyaltyToGov: number;
  subsidiesReceived: number;
}

export interface StratumState {
  id: StratumId;
  name: string;
  populationShare: number;
  realIncome: number;
  mood: number;
  trust: number;
  grievance: number;
  mobilization: number;
  leverage: number;
  demands: string[];
}

export interface EliteState {
  id: EliteId;
  name: string;
  leverage: number;
  loyalty: number;
  fear: number;
  capitalShare: number;
  demand: string;
  mood: number;
}

export interface SocietyState {
  strata: Record<StratumId, StratumState>;
  elites: Record<EliteId, EliteState>;
  approval: number;
  socialTension: number;
  politicalCapital: number;
}

export interface WorldState {
  quarter: number;
  scenarioId: string;
  seed: number;
  macro: MacroState;
  fiscal: FiscalState;
  debt: DebtState;
  monetary: MonetaryState;
  reservesState: ReservesState;
  firms: Record<string, FirmState>;
  society: SocietyState;
  history: HistoryPoint[];
}

export interface HistoryPoint {
  quarter: number;
  gdpReal: number;
  inflation: number;
  unemployment: number;
  debtToGdp: number;
  approval: number;
  socialTension: number;
}

export interface BondIssuance {
  currency: BondCurrency;
  amount: number;              // номинал, млрд в валюте выпуска
  maturityYears: number;       // 1..20
  couponType: CouponType;
  couponRate?: number;         // для fixed
  couponSpread?: number;       // для floater
  couponFrequency: CouponFrequency;
}

export interface BondBuyback {
  bondId: string;
  amount?: number;             // номинал к откупу; если не задано — максимум 7%
}

export interface GoldTradeDecision {
  action: 'buy' | 'sell';
  amountUsd: number;           // млрд USD (рыночная стоимость без спреда)
}

export interface FirmAction {
  firmId: string;
  type:
    | 'subsidy' | 'tax_break' | 'audit' | 'antitrust' | 'bailout'
    | 'nationalize' | 'privatize' | 'price_cap' | 'forced_investment';
  amount?: number;
}

export interface Decisions {
  vatRate?: number;
  incomeTaxRate?: number;
  profitTaxRate?: number;
  propertyTaxRate?: number;
  exportTariffRate?: number;
  importTariffRate?: number;
  spending?: Partial<FiscalState['spending']>;
  useStabilizingFund?: number; // + пополнить, - потратить

  bondIssuances?: BondIssuance[];
  bondBuybacks?: BondBuyback[];
  goldTrade?: GoldTradeDecision;

  keyRate?: number;
  reserveRequirement?: number;
  qeActive?: boolean;
  qeVolume?: number;
  fxIntervention?: number;

  firmActions?: FirmAction[];

  propagandaIntensity?: number;
  antiCorruptionDrive?: number;
  repressionLevel?: number;
}

export interface ExplanationItem {
  label: string;
  value: number;
}

export interface Explanation {
  metric: string;
  delta: number;
  unit: 'pp' | 'bn' | 'pct' | 'index';
  components: ExplanationItem[];
}

export interface EventOption {
  id: string;
  label: string;
  description: string;
  effects: string[];
}

export interface GameEvent {
  id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  options: EventOption[];
}

export interface QuarterResult {
  state: WorldState;
  explanations: Explanation[];
  events: GameEvent[];
  log: string[];
}
