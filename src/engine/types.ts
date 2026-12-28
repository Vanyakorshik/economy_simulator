// src/engine/types.ts
// Единый словарь данных симулятора.
// Деньги: млрд у.е. | Ставки/доли/налоги: доли (0.16 = 16%) | Время: квартал

export type SectorId =
  | 'energy'
  | 'industry'
  | 'agri'
  | 'services'
  | 'export';

export type StratumId =
  | 'formal_workers'
  | 'public_workers'
  | 'informal'
  | 'rural'
  | 'youth_students'
  | 'pensioners'
  | 'unemployed'
  | 'migrants'
  | 'rich_non_elite';

export type EliteId =
  | 'oligarchs'
  | 'industrialists'
  | 'bankers'
  | 'bureaucracy'
  | 'security'
  | 'regional_barons'
  | 'media_intelligentsia'
  | 'technocrats'
  | 'foreign_capital';

export interface MacroState {
  gdpReal: number;            // реальный ВВП
  gdpPotential: number;       // потенциальный ВВП
  gdpGap: number;             // разрыв выпуска (доля)
  inflation: number;          // фактическая инфляция за квартал (доля)
  inflationExpectations: number; // ожидания (доля, годовая или квартальная — договоримся: квартальная)
  unemployment: number;       // доля рабочей силы
  realIncomeIndex: number;    // индекс реальных доходов (база 100)
  productivity: number;       // индекс производительности (база 100)
  investmentShare: number;    // инвестиции / ВВП
  consumptionShare: number;   // потребление / ВВП
  exchangeRate: number;       // у.е. за 1 внешнюю единицу (или наоборот — зафиксируем: сколько местных за 1 USD)
  reserves: number;           // ЗВР в млрд
  informalShare: number;      // доля теневой экономики
  corruption: number;         // 0..100
}

export interface FiscalState {
  // Налоговые ставки
  vatRate: number;            // НДС
  incomeTaxRate: number;      // НДФЛ (базовая)
  profitTaxRate: number;      // налог на прибыль
  propertyTaxRate: number;    // имущество
  exportTariffRate: number;   // экспортные пошлины
  importTariffRate: number;   // импортные тарифы

  // Расходы (млрд за квартал, целевые уровни)
  spending: {
    social: number;           // соцвыплаты/трансферты
    healthcare: number;
    education: number;
    infrastructure: number;
    defense: number;
    subsidies: number;        // общий пул субсидий секторам
    debtService: number;      // считается движком, но храним факт
  };

  revenuesTotal: number;      // факт за прошлый квартал
  expensesTotal: number;
  balance: number;            // доходы - расходы
  debt: number;               // госдолг
  debtToGdp: number;          // доля
  riskPremium: number;        // премия к ставке по долгу (доля)
  stabilizingFund: number;    // стабфонд
}

export interface MonetaryState {
  keyRate: number;            // ключевая ставка
  creditRate: number;         // ставка по кредитам (считается)
  reserveRequirement: number;  // резервные требования
  qeActive: boolean;          // количественное смягчение
  qeVolume: number;           // объём покупки активов за квартал
  cbIndependence: number;     // 0..100
}

export interface FirmState {
  id: string;
  name: string;
  sector: SectorId;
  revenue: number;            // млрд за квартал
  marketShare: number;        // доля рынка
  debt: number;
  employees: number;          // тыс. человек
  investment: number;         // млрд за квартал
  productivity: number;       // индекс (база 100)
  exportShare: number;        // доля экспорта в выручке
  taxCompliance: number;      // 0..1
  corruptionLevel: number;    // 0..100
  stateOwned: boolean;
  ownerEliteId?: EliteId;     // кто лоббирует
  loyaltyToGov: number;       // 0..100
  subsidiesReceived: number;  // млрд за прошлый квартал
}

export interface StratumState {
  id: StratumId;
  name: string;
  populationShare: number;    // доля населения
  realIncome: number;         // индекс (база 100)
  mood: number;               // -100..100
  trust: number;              // 0..100
  grievance: number;          // 0..100 (накопленная обида)
  mobilization: number;       // 0..100 (способность организоваться)
  leverage: number;           // 0..100 (сила рычага)
  demands: string[];          // активные требования (кратко)
}

export interface EliteState {
  id: EliteId;
  name: string;
  leverage: number;           // 0..100
  loyalty: number;            // 0..100
  fear: number;               // 0..100
  capitalShare: number;       // доля капитала/ресурсов под контролем
  demand: string;             // текущий запрос
  mood: number;               // -100..100
}

export interface SocietyState {
  strata: Record<StratumId, StratumState>;
  elites: Record<EliteId, EliteState>;
  approval: number;           // 0..100 одобрение власти
  socialTension: number;      // 0..100
  politicalCapital: number;   // 0..100
}

export interface WorldState {
  quarter: number;            // номер хода (1 = первый квартал)
  scenarioId: string;
  macro: MacroState;
  fiscal: FiscalState;
  monetary: MonetaryState;
  firms: Record<string, FirmState>;
  society: SocietyState;
  // служебное
  seed: number;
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

// Решения игрока на ход.
// Все поля опциональны: если не задано — остаётся как было.
export interface Decisions {
  // Фискальные
  vatRate?: number;
  incomeTaxRate?: number;
  profitTaxRate?: number;
  propertyTaxRate?: number;
  exportTariffRate?: number;
  importTariffRate?: number;
  spending?: Partial<FiscalState['spending']>;
  issueDebt?: number;         // сколько выпустить облигаций (млрд)
  useStabilizingFund?: number;// снять/добавить из стабфонда (+ пополнить, - потратить)

  // Монетарные
  keyRate?: number;
  reserveRequirement?: number;
  qeActive?: boolean;
  qeVolume?: number;
  fxIntervention?: number;    // покупка/продажа валюты (млрд)

  // Фирмы (точечные действия)
  firmActions?: FirmAction[];

  // Политика/общество
  propagandaIntensity?: number; // 0..100
  antiCorruptionDrive?: number; // 0..100
  repressionLevel?: number;     // 0..100
}

export interface FirmAction {
  firmId: string;
  type:
    | 'subsidy'
    | 'tax_break'
    | 'audit'
    | 'antitrust'
    | 'bailout'
    | 'nationalize'
    | 'privatize'
    | 'price_cap'
    | 'forced_investment';
  amount?: number;            // для subsidy/bailout/штрафов
}

// Explainability
export interface ExplanationItem {
  label: string;              // "перегрев спроса"
  value: number;              // вклад в п.п. или млрд
}

export interface Explanation {
  metric: string;             // "inflation", "gdpReal", "balance"...
  delta: number;              // итоговое изменение
  unit: 'pp' | 'bn' | 'pct' | 'index';
  components: ExplanationItem[];
}

export interface EventOption {
  id: string;
  label: string;
  description: string;
  effects: string[];          // человекочитаемо для UI
}

export interface GameEvent {
  id: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  options: EventOption[];
}

export interface QuarterResult {
  state: WorldState;          // новое состояние
  explanations: Explanation[];
  events: GameEvent[];        // события, требующие решения игрока
  log: string[];              // краткая лента новостей
}
