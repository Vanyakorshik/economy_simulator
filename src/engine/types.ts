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
  gdpReal: number;
  gdpPotential: number;
  gdpGap: number;
  inflation: number;
  inflationExpectations: number;
  unemployment: number;
  realIncomeIndex: number;
  productivity: number;
  investmentShare: number;
  consumptionShare: number;
  exchangeRate: number;
  reserves: number;
  informalShare: number;
  corruption: number;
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
    agitation: number;          // бюджет агитационных кампаний за квартал
    debtService: number;
  };

  revenuesTotal: number;
  expensesTotal: number;
  balance: number;
  riskPremium: number;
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
  fxUsd: number;
  goldOzMln: number;
  goldPriceUsd: number;
  goldStorageCost: number;
  goldSpread: number;
  maxGoldTradeUsd: number;
  lastGoldChangePct: number;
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
  propagandaFatigue: number;       // накопленная усталость от агитации (0..100)
  lastTurnEvents: string[];        // короткие теги событий/реакций для UI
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
  amount: number;
  maturityYears: number;
  couponType: CouponType;
  couponRate?: number;
  couponSpread?: number;
  couponFrequency: CouponFrequency;
}

export interface BondBuyback {
  bondId: string;
  amount?: number;
}

export interface GoldTradeDecision {
  action: 'buy' | 'sell';
  amountUsd: number;
}

export type AgitationTargetType = 'all_society' | 'stratum' | 'elite' | 'investors';

export interface AgitationCampaign {
  targetType: AgitationTargetType;
  targetId?: string;          // StratumId / EliteId для точечной кампании
  budget: number;             // млрд тгр за квартал
  channel?: 'media' | 'direct' | 'official';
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
  useStabilizingFund?: number;

  bondIssuances?: BondIssuance[];
  bondBuybacks?: BondBuyback[];
  goldTrade?: GoldTradeDecision;

  keyRate?: number;
  reserveRequirement?: number;
  qeActive?: boolean;
  qeVolume?: number;
  fxIntervention?: number;

  firmActions?: FirmAction[];

  agitationCampaigns?: AgitationCampaign[];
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
