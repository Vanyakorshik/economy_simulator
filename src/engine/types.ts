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

// ===== Макро =====
export interface MacroState {
  gdpReal: number;              // квартальный ВВП, млрд тгр
  gdpPotential: number;         // квартальный потенциальный ВВП
  gdpGap: number;               // разрыв выпуска (доля)
  inflation: number;            // годовая (доля), храним уже как годовую
  inflationExpectations: number; // годовая (доля)
  unemployment: number;         // доля рабочей силы
  realIncomeIndex: number;      // база 100
  productivity: number;         // индекс, база 100
  investmentShare: number;      // инвестиции / ВВП (доля)
  consumptionShare: number;     // потребление / ВВП (доля)
  exchangeRate: number;         // тгр за 1 USD
  reserves: number;             // ЗВР, млрд тгр
  informalShare: number;        // доля теневой экономики
  corruption: number;           // 0..100
}

// ===== Бюджет =====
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
    debtService: number;        // считается движком (купоны + дисконт), не редактируется напрямую
  };

  revenuesTotal: number;
  expensesTotal: number;
  balance: number;
  riskPremium: number;          // годовая доля (премия за риск страны)
  stabilizingFund: number;
}

// ===== Облигации / госдолг =====
export type BondCurrency = 'local' | 'usd';
export type CouponType = 'fixed' | 'floater' | 'discount';
export type CouponFrequency = 'quarterly' | 'semiannual' | 'annual';
export type BondStatus = 'active' | 'matured' | 'bought_back';

export interface BondIssue {
  id: string;                    // ОФЗ-0001 / ОФЗ-Д-0001
  currency: BondCurrency;
  issuedQuarter: number;
  maturityYears: number;         // 1..20
  maturityQuarter: number;       // абсолютный квартал погашения
  couponType: CouponType;
  couponRate: number;            // годовая доля (для fixed)
  couponSpread: number;          // годовая доля (для floater, спред к КС)
  couponFrequency: CouponFrequency;
  nextCouponQuarter: number;
  faceValueTotal: number;        // номинал при выпуске (в валюте выпуска)
  remainingPrincipal: number;    // остаток (в валюте выпуска)
  issueYield: number;            // годовая доходность на момент выпуска
  cumulativeBoughtBack: number;  // накопленно откуплено (в валюте выпуска)
  boughtBackThisQuarter: number; // за текущий квартал
  status: BondStatus;
}

export interface DebtState {
  bonds: BondIssue[];
  nextLocalSeq: number;          // например 6 → следующий будет ОФЗ-0006
  nextUsdSeq: number;            // например 2 → следующий будет ОФЗ-Д-0002

  totalLocal: number;            // млрд тгр
  totalUsd: number;              // млрд usd
  totalUsdInLocal: number;       // млрд тгр по текущему курсу
  totalDebt: number;             // млрд тгр
  debtToGdp: number;             // доля от годового ВВП

  principalDueNextQuarter: number; // млрд тгр (эквивалент)
  couponsDueNextQuarter: number;   // млрд тгр (эквивалент)

  capacityLocalThisQuarter: number; // млрд тгр — доступная ёмкость рынка на этот квартал
  capacityUsdThisQuarter: number;   // млрд usd
}

// ===== ЦБ =====
export interface MonetaryState {
  keyRate: number;               // годовая доля
  creditRate: number;            // годовая доля (считается)
  reserveRequirement: number;
  qeActive: boolean;
  qeVolume: number;
  cbIndependence: number;        // 0..100
}

// ===== Фирмы =====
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

// ===== Общество =====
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

// ===== Мир =====
export interface WorldState {
  quarter: number;
  scenarioId: string;
  seed: number;
  macro: MacroState;
  fiscal: FiscalState;
  debt: DebtState;
  monetary: MonetaryState;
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

// ===== Решения =====
export interface BondIssuance {
  currency: BondCurrency;
  amount: number;            // номинал, млрд в валюте выпуска
  maturityYears: number;     // 1..20
  couponType: CouponType;
  couponRate?: number;       // для fixed; если не задано — берём required yield
  couponSpread?: number;     // для floater; если не задано — берём требуемый спред
  couponFrequency: CouponFrequency;
}

export interface BondBuyback {
  bondId: string;
  amount?: number;           // если не задано — берём максимум (7% остатка)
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

// ===== Explainability =====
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
