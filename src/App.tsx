import { useEffect, useState } from 'react';
import { SCENARIO_STABLE } from './engine/scenario';
import {
  simulateQuarter, quoteBondIssuance, quoteBondBuyback, requiredYieldLocal,
  requiredYieldUsd, computeCapacities,
} from './engine/simulate';
import {
  WorldState, Decisions, Explanation, AgitationCampaign, BondIssuance,
  CouponType, CouponFrequency, BondCurrency, FirmAction, BondBuyback,
  GoldTradeDecision,
} from './engine/types';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

// Безопасное числовое поле: не крутится колёсиком мыши, зажимается в [min, max]
function NumberInput({
  value, onChange, min = 0, max = 999999, step = 1, width = 110, hint = '',
  placeholder = '',
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  width?: number;
  hint?: string;
  placeholder?: string;
}) {
  const [raw, setRaw] = useState<string>(String(value));

  useEffect(() => {
    setRaw(String(value));
  }, [value]);

  const commit = (text: string) => {
    if (text.trim() === '' || text === '-') {
      setRaw(String(value));
      return;
    }
    const n = Number(text);
    if (!Number.isFinite(n)) {
      setRaw(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, n));
    onChange(clamped);
    setRaw(String(clamped));
  };

  return (
    <div className="num-input-wrap">
      <input
        type="number"
        value={raw}
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        style={{ width }}
        onWheel={(e) => (e.currentTarget as HTMLInputElement).blur()}
        onChange={(e) => {
          const t = e.target.value;
          setRaw(t);
          if (t.trim() === '' || t === '-') return;
          const n = Number(t);
          if (Number.isFinite(n) && n >= min && n <= max) {
            onChange(n);
          }
        }}
        onBlur={(e) => commit(e.target.value)}
      />
      {raw === '' && hint && <span className="capacity-hint">{hint}</span>}
    </div>
  );
}

type TabId = 'overview' | 'fiscal' | 'monetary' | 'debt' | 'firms' | 'society';

export default function App() {
  const [world, setWorld] = useState<WorldState>(() => clone(SCENARIO_STABLE));
  const [tab, setTab] = useState<TabId>('overview');
  const [explanations, setExplanations] = useState<Explanation[]>([]);
  const [log, setLog] = useState<string[]>([]);

  // Черновики постоянной политики (в % / млрд)
  const [keyRate, setKeyRate] = useState(14);
  const [reserveReq, setReserveReq] = useState(4);
  const [vatRate, setVatRate] = useState(20);
  const [incomeTax, setIncomeTax] = useState(13);
  const [profitTax, setProfitTax] = useState(20);
  const [propertyTax, setPropertyTax] = useState(2);
  const [exportTariff, setExportTariff] = useState(2);
  const [importTariff, setImportTariff] = useState(8);

  const [spSocial, setSpSocial] = useState(110);
  const [spHealth, setSpHealth] = useState(85);
  const [spEdu, setSpEdu] = useState(90);
  const [spInfra, setSpInfra] = useState(100);
  const [spDefense, setSpDefense] = useState(95);
  const [spSubsidies, setSpSubsidies] = useState(70);

  // Очередь разовых решений на квартал
  const [issuances, setIssuances] = useState<BondIssuance[]>([]);
  const [buybacks, setBuybacks] = useState<BondBuyback[]>([]);
  const [goldTrade, setGoldTrade] = useState<GoldTradeDecision | null>(null);
  const [campaigns, setCampaigns] = useState<AgitationCampaign[]>([]);
  const [firmActions, setFirmActions] = useState<FirmAction[]>([]);

  // Форма выпуска ОФЗ
  const [issCurrency, setIssCurrency] = useState<BondCurrency>('local');
  const [issYears, setIssYears] = useState(5);
  const [issType, setIssType] = useState<CouponType>('fixed');
  const [issCouponRate, setIssCouponRate] = useState(16); // %
  const [issCouponSpread, setIssCouponSpread] = useState(2); // %
  const [issFreq, setIssFreq] = useState<CouponFrequency>('semiannual');
  const [issVolume, setIssVolume] = useState<number | ''>('');

  // Откуп в таблице
  const [buybackInputs, setBuybackInputs] = useState<Record<string, string>>({});

  // Агитация
  const [agitTargetType, setAgitTargetType] = useState<'all_society' | 'stratum' | 'elite' | 'investors'>('all_society');
  const [agitTargetId, setAgitTargetId] = useState('public_workers');
  const [agitBudget, setAgitBudget] = useState(0);

  // Фирмы: выбор действия
  const [firmActionType, setFirmActionType] = useState<FirmAction['type']>('subsidy');
  const [firmActionAmount, setFirmActionAmount] = useState(20);

  const syncDraftsFromWorld = (w: WorldState) => {
    setKeyRate(Number((w.monetary.keyRate * 100).toFixed(2)));
    setReserveReq(Number((w.monetary.reserveRequirement * 100).toFixed(2)));
    setVatRate(Number((w.fiscal.vatRate * 100).toFixed(2)));
    setIncomeTax(Number((w.fiscal.incomeTaxRate * 100).toFixed(2)));
    setProfitTax(Number((w.fiscal.profitTaxRate * 100).toFixed(2)));
    setPropertyTax(Number((w.fiscal.propertyTaxRate * 100).toFixed(2)));
    setExportTariff(Number((w.fiscal.exportTariffRate * 100).toFixed(2)));
    setImportTariff(Number((w.fiscal.importTariffRate * 100).toFixed(2)));
    setSpSocial(Math.round(w.fiscal.spending.social));
    setSpHealth(Math.round(w.fiscal.spending.healthcare));
    setSpEdu(Math.round(w.fiscal.spending.education));
    setSpInfra(Math.round(w.fiscal.spending.infrastructure));
    setSpDefense(Math.round(w.fiscal.spending.defense));
    setSpSubsidies(Math.round(w.fiscal.spending.subsidies));
  };

  const nextQuarter = () => {
    const decisions: Decisions = {
      keyRate: keyRate / 100,
      reserveRequirement: reserveReq / 100,
      vatRate: vatRate / 100,
      incomeTaxRate: incomeTax / 100,
      profitTaxRate: profitTax / 100,
      propertyTaxRate: propertyTax / 100,
      exportTariffRate: exportTariff / 100,
      importTariffRate: importTariff / 100,
      spending: {
        social: spSocial,
        healthcare: spHealth,
        education: spEdu,
        infrastructure: spInfra,
        defense: spDefense,
        subsidies: spSubsidies,
      },
      bondIssuances: issuances.length ? issuances : undefined,
      bondBuybacks: buybacks.length ? buybacks : undefined,
      goldTrade: goldTrade ?? undefined,
      agitationCampaigns: campaigns.length ? campaigns : undefined,
      firmActions: firmActions.length ? firmActions : undefined,
    };

    const res = simulateQuarter(world, decisions);
    setWorld(res.state);
    setExplanations(res.explanations);
    setLog(res.log);
    syncDraftsFromWorld(res.state);

    // Сброс очереди разовых решений
    setIssuances([]);
    setBuybacks([]);
    setGoldTrade(null);
    setCampaigns([]);
    setFirmActions([]);
    setIssVolume('');
    setBuybackInputs({});
  };

  const m = world.macro;
  const f = world.fiscal;
  const d = world.debt;
  const rs = world.reservesState;
  const soc = world.society;

  // Расчёт доступного объёма для формы выпуска с учётом уже добавленных в план
  const usedLocalCap = issuances
    .filter((i) => i.currency === 'local')
    .reduce((acc, i) => acc + i.amount, 0);
  const usedUsdCap = issuances
    .filter((i) => i.currency === 'usd')
    .reduce((acc, i) => acc + i.amount, 0);

  const reqYieldNow = issCurrency === 'usd'
    ? requiredYieldUsd(world, issYears)
    : requiredYieldLocal(world, issYears);

  const issQuote = quoteBondIssuance(
    world,
    {
      currency: issCurrency,
      maturityYears: issYears,
      couponType: issType,
      couponRatePct: issCouponRate,
      couponSpreadPct: issCouponSpread,
    },
    usedLocalCap,
    usedUsdCap,
  );

  const confirmIssuance = () => {
    const vol = typeof issVolume === 'number' ? issVolume : Number(issVolume);
    if (!Number.isFinite(vol) || vol <= 0) return;
    const maxVol = issQuote.effectiveCapacity;
    if (vol > maxVol) return;

    const item: BondIssuance = {
      currency: issCurrency,
      amount: vol,
      maturityYears: issYears,
      couponType: issType,
      couponFrequency: issFreq,
      couponRate: issType === 'fixed' ? issCouponRate / 100 : undefined,
      couponSpread: issType === 'floater' ? issCouponSpread / 100 : undefined,
    };
    setIssuances([...issuances, item]);
    setIssVolume('');
  };

  const addBuyback = (bondId: string) => {
    const bond = d.bonds.find((b) => b.id === bondId);
    if (!bond) return;
    const raw = buybackInputs[bondId] ?? '';
    const pct = Number(raw.replace(',', '.'));
    if (!Number.isFinite(pct) || pct <= 0) return;
    const amount = (bond.remainingPrincipal * pct) / 100;
    setBuybacks([...buybacks, { bondId, amount }]);
    setBuybackInputs({ ...buybackInputs, [bondId]: '' });
  };

  const addCampaign = () => {
    if (agitBudget <= 0) return;
    const camp: AgitationCampaign =
      agitTargetType === 'all_society' || agitTargetType === 'investors'
        ? { targetType: agitTargetType, budget: agitBudget }
        : { targetType: agitTargetType, targetId: agitTargetId, budget: agitBudget };
    setCampaigns([...campaigns, camp]);
  };

  const sortedBonds = [...d.bonds].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.maturityQuarter - b.maturityQuarter;
  });

  const capsBase = computeCapacities(world);

  return (
    <div className="app">
      <div className="topbar">
        <div>
          <h2 style={{ margin: 0 }}>Рычаги — Республика Аврора</h2>
          <div style={{ fontSize: 12, color: '#8b98a5' }}>
            Квартал {world.quarter} · Тугрик (тгр) · ВВП {m.gdpReal.toFixed(0)} млрд тгр/кварт · Долг/ВВП {(d.debtToGdp * 100).toFixed(1)}%
          </div>
        </div>
        <div style={{ fontSize: 12, color: '#8b98a5' }}>
          План на квартал: выпусков {issuances.length}, откупов {buybacks.length}, агитаций {campaigns.length}
        </div>
      </div>

      <div className="tabs">
        {(
          [
            ['overview', 'Обзор'],
            ['fiscal', 'Бюджет и налоги'],
            ['monetary', 'ЦБ и резервы'],
            ['debt', 'Госдолг (ОФЗ)'],
            ['firms', 'Фирмы'],
            ['society', 'Общество и элиты'],
          ] as [TabId, string][]
        ).map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {/* ВКЛАДКА ОБЗОР */}
      {tab === 'overview' && (
        <>
          <div className="grid">
            <div className="card">
              <div className="label">Инфляция (год)</div>
              <div className="value">{(m.inflation * 100).toFixed(1)}%</div>
              <div className="sub">ожид. {(m.inflationExpectations * 100).toFixed(1)}%</div>
            </div>
            <div className="card">
              <div className="label">Ключевая ставка</div>
              <div className="value">{(world.monetary.keyRate * 100).toFixed(1)}%</div>
              <div className="sub">кредит {(world.monetary.creditRate * 100).toFixed(1)}%</div>
            </div>
            <div className="card">
              <div className="label">Безработица</div>
              <div className="value">{(m.unemployment * 100).toFixed(1)}%</div>
              <div className="sub">разрыв выпуска {(m.gdpGap * 100).toFixed(1)}%</div>
            </div>
            <div className="card">
              <div className="label">Долг / ВВП</div>
              <div className="value">{(d.debtToGdp * 100).toFixed(1)}%</div>
              <div className="sub">{d.totalDebt.toFixed(0)} млрд (USD {d.totalUsd.toFixed(1)} млрд)</div>
            </div>
            <div className="card">
              <div className="label">Баланс бюджета</div>
              <div className="value">{f.balance.toFixed(1)}</div>
              <div className="sub">стабфонд {f.stabilizingFund.toFixed(0)}</div>
            </div>
            <div className="card">
              <div className="label">Одобрение / Напряжение</div>
              <div className="value">{soc.approval.toFixed(0)} / {soc.socialTension.toFixed(0)}</div>
              <div className="sub">усталость агитации {soc.propagandaFatigue.toFixed(0)}</div>
            </div>
            <div className="card">
              <div className="label">Золото</div>
              <div className="value">${rs.goldPriceUsd.toFixed(0)}</div>
              <div className="sub">{rs.goldOzMln.toFixed(1)} млн унц. · FX ${rs.fxUsd.toFixed(1)} млрд</div>
            </div>
            <div className="card">
              <div className="label">Курс</div>
              <div className="value">{m.exchangeRate.toFixed(1)} тгр/$</div>
              <div className="sub">резервы {m.reserves.toFixed(0)} млрд тгр</div>
            </div>
          </div>

          <div className="two-cols">
            <div className="panel">
              <h3>Объяснение изменений</h3>
              {explanations.length === 0 ? (
                <div style={{ fontSize: 12, color: '#8b98a5' }}>Нажми «Следующий квартал»</div>
              ) : (
                explanations.map((ex) => (
                  <div key={ex.metric} style={{ marginBottom: 8, fontSize: 12 }}>
                    <strong>{ex.metric}: {ex.delta.toFixed(2)} {ex.unit}</strong>
                    {ex.components.map((c, idx) => (
                      <div key={idx} style={{ color: '#8b98a5' }}>
                        {c.label}: {c.value.toFixed(2)}
                      </div>
                    ))}
                  </div>
                ))
              )}
            </div>
            <div className="panel">
              <h3>Лог событий</h3>
              <div className="log-box">
                {log.length === 0 ? <div>Событий пока нет</div> : log.map((line, i) => <div key={i}>{line}</div>)}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ВКЛАДКА БЮДЖЕТ И НАЛОГИ */}
      {tab === 'fiscal' && (
        <div className="two-cols">
          <div className="panel">
            <h3>Налоги (%)</h3>
            <div className="row">
              <span>НДС (0–90%)</span>
              <NumberInput value={vatRate} onChange={setVatRate} min={0} max={90} />
            </div>
            <div className="row">
              <span>НДФЛ (0–90%)</span>
              <NumberInput value={incomeTax} onChange={setIncomeTax} min={0} max={90} />
            </div>
            <div className="row">
              <span>Налог на прибыль (0–90%)</span>
              <NumberInput value={profitTax} onChange={setProfitTax} min={0} max={90} />
            </div>
            <div className="row">
              <span>Налог на имущество (0–50%)</span>
              <NumberInput value={propertyTax} onChange={setPropertyTax} min={0} max={50} />
            </div>
            <div className="row">
              <span>Экспортные пошлины (0–100%)</span>
              <NumberInput value={exportTariff} onChange={setExportTariff} min={0} max={100} />
            </div>
            <div className="row">
              <span>Импортные тарифы (0–100%)</span>
              <NumberInput value={importTariff} onChange={setImportTariff} min={0} max={100} />
            </div>
          </div>
          <div className="panel">
            <h3>Расходы бюджета (млрд тгр/кварт)</h3>
            <div className="row"><span>Соцвыплаты</span><NumberInput value={spSocial} onChange={setSpSocial} min={0} /></div>
            <div className="row"><span>Медицина</span><NumberInput value={spHealth} onChange={setSpHealth} min={0} /></div>
            <div className="row"><span>Образование</span><NumberInput value={spEdu} onChange={setSpEdu} min={0} /></div>
            <div className="row"><span>Инфраструктура</span><NumberInput value={spInfra} onChange={setSpInfra} min={0} /></div>
            <div className="row"><span>Оборона</span><NumberInput value={spDefense} onChange={setSpDefense} min={0} /></div>
            <div className="row"><span>Субсидии секторам</span><NumberInput value={spSubsidies} onChange={setSpSubsidies} min={0} /></div>
            <div style={{ marginTop: 10, fontSize: 12, color: '#8b98a5' }}>
              Доходы за прошлый квартал: {f.revenuesTotal.toFixed(1)} · Расходы: {f.expensesTotal.toFixed(1)} · Обслуживание долга: {f.spending.debtService.toFixed(1)}
            </div>
          </div>
        </div>
      )}

      {/* ВКЛАДКА ЦБ И РЕЗЕРВЫ */}
      {tab === 'monetary' && (
        <div className="two-cols">
          <div className="panel">
            <h3>Центральный банк</h3>
            <div className="row">
              <span>Ключевая ставка, % (0–300%)</span>
              <NumberInput value={keyRate} onChange={setKeyRate} min={0} max={300} step={0.25} />
            </div>
            <div className="row">
              <span>Резервные требования, %</span>
              <NumberInput value={reserveReq} onChange={setReserveReq} min={0} max={50} step={0.5} />
            </div>
            <div style={{ fontSize: 12, color: '#8b98a5', marginTop: 8 }}>
              Независимость ЦБ: {world.monetary.cbIndependence.toFixed(0)} / 100 · Ставка по кредитам: {(world.monetary.creditRate * 100).toFixed(1)}%
            </div>
          </div>
          <div className="panel">
            <h3>Золото и валютные резервы</h3>
            <div style={{ fontSize: 12, marginBottom: 8 }}>
              Золото: {rs.goldOzMln.toFixed(2)} млн унций @ ${rs.goldPriceUsd.toFixed(0)} · FX: ${rs.fxUsd.toFixed(2)} млрд
            </div>
            <div className="row">
              <span>Действие</span>
              <select
                value={goldTrade?.action ?? 'none'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'none') setGoldTrade(null);
                  else setGoldTrade({ action: val as 'buy' | 'sell', amountUsd: goldTrade?.amountUsd ?? 1 });
                }}
              >
                <option value="none">Не торговать</option>
                <option value="buy">Купить золото</option>
                <option value="sell">Продать золото</option>
              </select>
            </div>
            {goldTrade && (
              <div className="row">
                <span>Объём, млрд USD (макс {rs.maxGoldTradeUsd})</span>
                <NumberInput
                  value={goldTrade.amountUsd}
                  onChange={(v) => setGoldTrade({ ...goldTrade, amountUsd: v })}
                  min={0}
                  max={rs.maxGoldTradeUsd}
                  step={0.1}
                />
              </div>
            )}
            <div style={{ fontSize: 11, color: '#8b98a5', marginTop: 8 }}>
              Спред сделки: {(rs.goldSpread * 100).toFixed(1)}%, хранение: {(rs.goldStorageCost * 100).toFixed(2)}% годовых.
            </div>
          </div>
        </div>
      )}

      {/* ВКЛАДКА ГОСДОЛГ (ОФЗ) */}
      {tab === 'debt' && (
        <>
          <div className="panel">
            <h3>Выпуск новых облигаций</h3>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <div>
                <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Валюта</div>
                <select value={issCurrency} onChange={(e) => setIssCurrency(e.target.value as BondCurrency)}>
                  <option value="local">Локальные (тгр)</option>
                  <option value="usd">Валютные (USD, ОФЗ-Д)</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Срок, лет (1–20)</div>
                <NumberInput value={issYears} onChange={setIssYears} min={1} max={20} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Тип купона</div>
                <select value={issType} onChange={(e) => setIssType(e.target.value as CouponType)}>
                  <option value="fixed">Фикс</option>
                  <option value="floater">Флоатер</option>
                  <option value="discount">Дисконт</option>
                </select>
              </div>
              {issType === 'fixed' && (
                <div>
                  <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Купон, % годовых</div>
                  <NumberInput value={issCouponRate} onChange={setIssCouponRate} min={0} max={100} step={0.25} />
                </div>
              )}
              {issType === 'floater' && (
                <div>
                  <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Спред к КС, %</div>
                  <NumberInput value={issCouponSpread} onChange={setIssCouponSpread} min={-10} max={50} step={0.25} />
                </div>
              )}
              {issType !== 'discount' && (
                <div>
                  <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Частота купона</div>
                  <select value={issFreq} onChange={(e) => setIssFreq(e.target.value as CouponFrequency)}>
                    <option value="quarterly">Квартал</option>
                    <option value="semiannual">Полгода</option>
                    <option value="annual">Год</option>
                  </select>
                </div>
              )}
              <div>
                <div style={{ fontSize: 11, color: '#8b98a5', marginBottom: 4 }}>Объём (млрд)</div>
                <NumberInput
                  value={issVolume === '' ? 0 : issVolume}
                  onChange={(v) => setIssVolume(v)}
                  min={0}
                  max={Math.max(0, Math.floor(issQuote.effectiveCapacity * 100) / 100)}
                  step={0.5}
                  hint={`макс: ${issQuote.effectiveCapacity.toFixed(1)}`}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button
                  onClick={confirmIssuance}
                  disabled={typeof issVolume !== 'number' || issVolume <= 0 || issVolume > issQuote.effectiveCapacity}
                >
                  Подтвердить выпуск
                </button>
              </div>
            </div>
            <div style={{ fontSize: 12, color: '#8b98a5', marginTop: 10 }}>
              Требуемая рынком доходность: {(reqYieldNow * 100).toFixed(2)}% · Базовая ёмкость: {capsBase[issCurrency === 'usd' ? 'usd' : 'local'].toFixed(1)} ·
              Доступно с учётом купона и плана: {issQuote.effectiveCapacity.toFixed(1)} {issCurrency === 'usd' ? 'млрд USD' : 'млрд тгр'}
              (привлекательность купона: {(issQuote.attractiveness * 100).toFixed(0)}%)
            </div>

            {issuances.length > 0 && (
              <div style={{ marginTop: 10, fontSize: 12 }}>
                <strong>В плане на квартал:</strong>{' '}
                {issuances.map((it, idx) => (
                  <span key={idx} className="plan-chip" style={{ marginRight: 6 }}>
                    {it.currency === 'usd' ? 'ОФЗ-Д' : 'ОФЗ'} {it.amount} млрд / {it.maturityYears}л / {it.couponType}
                    <button className="secondary" style={{ marginLeft: 6, padding: '1px 5px' }} onClick={() => setIssuances(issuances.filter((_, i) => i !== idx))}>×</button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="panel">
            <h3>Реестр выпусков (сортировка по погашению)</h3>
            <table>
              <thead>
                <tr>
                  <th>Выпуск</th>
                  <th>Тип</th>
                  <th>Купон</th>
                  <th>Частота</th>
                  <th>Погашение (кв.)</th>
                  <th>Остаток</th>
                  <th>Выкуплено</th>
                  <th>Откуп (% остатка)</th>
                </tr>
              </thead>
              <tbody>
                {sortedBonds.map((b) => {
                  const isUsd = b.currency === 'usd';
                  const bbRaw = buybackInputs[b.id] ?? '';
                  const pct = Number(bbRaw.replace(',', '.'));
                  const quote = !Number.isFinite(pct) || pct <= 0
                    ? null
                    : quoteBondBuyback(world, b, (b.remainingPrincipal * pct) / 100);
                  return (
                    <tr key={b.id} className={`${isUsd ? 'usd-row' : ''} ${b.status !== 'active' ? 'matured-row' : ''}`}>
                      <td>
                        <span className={`badge ${isUsd ? 'usd' : ''}`}>{b.id}</span>{' '}
                        <span className={`badge ${b.status === 'active' ? 'good' : ''}`}>{b.status}</span>
                      </td>
                      <td>{b.couponType}</td>
                      <td>
                        {b.couponType === 'fixed' && `${(b.couponRate * 100).toFixed(1)}%`}
                        {b.couponType === 'floater' && `КС+${(b.couponSpread * 100).toFixed(1)}%`}
                        {b.couponType === 'discount' && 'дисконт'}
                      </td>
                      <td>{b.couponType === 'discount' ? '—' : b.couponFrequency}</td>
                      <td>{b.maturityQuarter} ({b.maturityYears}л)</td>
                      <td>{b.remainingPrincipal.toFixed(1)} {isUsd ? 'USD' : 'тгр'}</td>
                      <td>{((b.cumulativeBoughtBack / b.faceValueTotal) * 100).toFixed(1)}%</td>
                      <td>
                        {b.status === 'active' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              <input
                                type="text"
                                style={{ width: 70 }}
                                placeholder="%"
                                value={bbRaw}
                                onChange={(e) => setBuybackInputs({ ...buybackInputs, [b.id]: e.target.value })}
                              />
                              <button className="secondary" onClick={() => addBuyback(b.id)}>В план</button>
                            </div>
                            {quote && (
                              <div style={{ fontSize: 11, color: '#8b98a5' }}>
                                цена {quote.pricePct.toFixed(1)}%, дох. {quote.effectiveYieldPct.toFixed(1)}%, стоимость {quote.totalCost.toFixed(1)}
                              </div>
                            )}
                          </div>
                        ) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ВКЛАДКА ФИРМЫ */}
      {tab === 'firms' && (
        <>
          <div className="panel">
            <h3>Действия по крупным фирмам</h3>
            <div className="row" style={{ justifyContent: 'flex-start', gap: 12 }}>
              <span>Тип действия:</span>
              <select value={firmActionType} onChange={(e) => setFirmActionType(e.target.value as FirmAction['type'])}>
                <option value="subsidy">Субсидия</option>
                <option value="audit">Аудит / штраф</option>
              </select>
              <span>Сумма, млрд:</span>
              <NumberInput value={firmActionAmount} onChange={setFirmActionAmount} min={0} max={500} />
            </div>
          </div>
          <div className="firm-grid">
            {Object.values(world.firms).map((firm) => (
              <div key={firm.id} className="firm-card">
                <div style={{ fontWeight: 700, fontSize: 14 }}>{firm.name}</div>
                <div style={{ color: '#8b98a5', marginBottom: 6 }}>Сектор: {firm.sector} · Лояльность: {firm.loyaltyToGov.toFixed(0)}</div>
                <div>Выручка: {firm.revenue} · Долг: {firm.debt}</div>
                <div>Занятость: {firm.employees} тыс. · Налог. дисциплина: {(firm.taxCompliance * 100).toFixed(0)}%</div>
                <div>Субсидии получ.: {firm.subsidiesReceived}</div>
                <div style={{ marginTop: 8 }}>
                  <button
                    className="secondary"
                    onClick={() => setFirmActions([...firmActions, { firmId: firm.id, type: firmActionType, amount: firmActionAmount }])}
                  >
                    Добавить в план
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ВКЛАДКА ОБЩЕСТВО И ЭЛИТЫ */}
      {tab === 'society' && (
        <>
          <div className="panel">
            <h3>Агитационные кампании (бюджет на квартал)</h3>
            <div className="row" style={{ justifyContent: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
              <span>Цель:</span>
              <select
                value={agitTargetType}
                onChange={(e) => setAgitTargetType(e.target.value as typeof agitTargetType)}
              >
                <option value="all_society">Всё общество</option>
                <option value="investors">Инвесторы</option>
                <option value="stratum">Отдельная страта</option>
                <option value="elite">Отдельная элита</option>
              </select>
              {agitTargetType === 'stratum' && (
                <select value={agitTargetId} onChange={(e) => setAgitTargetId(e.target.value)}>
                  {Object.values(soc.strata).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              )}
              {agitTargetType === 'elite' && (
                <select value={agitTargetId} onChange={(e) => setAgitTargetId(e.target.value)}>
                  {Object.values(soc.elites).map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
              )}
              <span>Бюджет, млрд:</span>
              <NumberInput value={agitBudget} onChange={setAgitBudget} min={0} max={1000} />
              <button onClick={addCampaign}>Добавить в план</button>
            </div>
            <div style={{ fontSize: 11, color: '#8b98a5', marginTop: 6 }}>
              Текущая усталость от агитации: {soc.propagandaFatigue.toFixed(1)} / 100 (растёт с бюджетом, снижается без кампаний).
            </div>
          </div>

          <div className="panel">
            <h3>Страты населения</h3>
            <div className="strata-grid">
              {Object.values(soc.strata).map((s) => (
                <div key={s.id} className="stratum-card">
                  <strong>{s.name}</strong>
                  <div>настрой: {s.mood.toFixed(0)} · доверие: {s.trust.toFixed(0)} · обида: {s.grievance.toFixed(0)} · моб.: {s.mobilization.toFixed(0)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel">
            <h3>Элиты</h3>
            <div className="strata-grid">
              {Object.values(soc.elites).map((e) => (
                <div key={e.id} className="stratum-card">
                  <strong>{e.name}</strong>
                  <div>лояльность: {e.loyalty.toFixed(0)} · страх: {e.fear.toFixed(0)} · влияние: {e.leverage}</div>
                  <div style={{ color: '#8b98a5' }}>{e.demand}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* НИЖНЯЯ ПАНЕЛЬ ПЛАНА */}
      <div className="plan-bar">
        <div className="plan-items">
          {issuances.length === 0 && buybacks.length === 0 && campaigns.length === 0 && firmActions.length === 0 && !goldTrade && (
            <span style={{ color: '#8b98a5' }}>Разовых действий на квартал не запланировано (действуют только параметры политики)</span>
          )}
          {issuances.map((i, idx) => (
            <span key={`i${idx}`} className="plan-chip">
              Выпуск {i.currency === 'usd' ? 'USD' : 'тгр'} {i.amount} / {i.maturityYears}л
            </span>
          ))}
          {buybacks.map((b, idx) => (
            <span key={`b${idx}`} className="plan-chip">Откуп {b.bondId} ({b.amount?.toFixed(1)})</span>
          ))}
          {campaigns.map((c, idx) => (
            <span key={`c${idx}`} className="plan-chip">Агитация {c.targetType} ({c.budget} млрд)</span>
          ))}
          {firmActions.map((a, idx) => (
            <span key={`f${idx}`} className="plan-chip">Фирма {a.firmId}: {a.type}</span>
          ))}
        </div>
        <button onClick={nextQuarter}>Следующий квартал →</button>
      </div>
    </div>
  );
}
