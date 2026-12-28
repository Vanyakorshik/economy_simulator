import { useState } from 'react';
import { SCENARIO_STABLE } from './engine/scenario';
import { simulateQuarter } from './engine/simulate';
import {
  WorldState, Decisions, Explanation, AgitationCampaign, BondIssuance,
  CouponType, CouponFrequency,
} from './engine/types';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export default function App() {
  const [world, setWorld] = useState<WorldState>(() => clone(SCENARIO_STABLE));
  const [explanations, setExplanations] = useState<Explanation[]>([]);
  const [log, setLog] = useState<string[]>([]);

  // Постоянные рычаги (в %)
  const [keyRate, setKeyRate] = useState(14);
  const [vatRate, setVatRate] = useState(20);
  const [incomeTax, setIncomeTax] = useState(13);
  const [profitTax, setProfitTax] = useState(20);
  const [socialSpend, setSocialSpend] = useState(110);

  // Разовые действия на следующий квартал
  const [bondAmount, setBondAmount] = useState(0);
  const [bondYears, setBondYears] = useState(5);
  const [bondType, setBondType] = useState<CouponType>('fixed');
  const [bondFreq, setBondFreq] = useState<CouponFrequency>('semiannual');

  const [goldAction, setGoldAction] = useState<'buy' | 'sell'>('buy');
  const [goldUsd, setGoldUsd] = useState(0);

  const [buyback0001, setBuyback0001] = useState(false);

  const [agitTarget, setAgitTarget] = useState('all_society');
  const [agitBudget, setAgitBudget] = useState(0);

  const nextQuarter = () => {
    const decisions: Decisions = {
      keyRate: keyRate / 100,
      vatRate: vatRate / 100,
      incomeTaxRate: incomeTax / 100,
      profitTaxRate: profitTax / 100,
      spending: { social: socialSpend },
    };

    if (bondAmount > 0) {
      const iss: BondIssuance = {
        currency: 'local',
        amount: bondAmount,
        maturityYears: bondYears,
        couponType: bondType,
        couponFrequency: bondFreq,
      };
      decisions.bondIssuances = [iss];
    }

    if (goldUsd > 0) {
      decisions.goldTrade = { action: goldAction, amountUsd: goldUsd };
    }

    if (buyback0001) {
      decisions.bondBuybacks = [{ bondId: 'ОФЗ-0001' }];
    }

    if (agitBudget > 0) {
      const camp: AgitationCampaign =
        agitTarget === 'all_society' || agitTarget === 'investors'
          ? { targetType: agitTarget, budget: agitBudget }
          : { targetType: 'stratum', targetId: agitTarget, budget: agitBudget };
      decisions.agitationCampaigns = [camp];
    }

    const res = simulateQuarter(world, decisions);
    setWorld(res.state);
    setExplanations(res.explanations);
    setLog(res.log);

    // Сбрасываем разовые действия
    setBondAmount(0);
    setGoldUsd(0);
    setBuyback0001(false);
    setAgitBudget(0);
  };

  const m = world.macro;
  const f = world.fiscal;
  const d = world.debt;
  const rs = world.reservesState;
  const soc = world.society;

  return (
    <div className="app">
      <div className="header">
        <div>
          <h2 style={{ margin: 0 }}>Рычаги — Республика Аврора</h2>
          <div style={{ fontSize: 12, color: '#8b98a5' }}>
            Квартал {world.quarter} · Тугрик (тгр) · ВВП {m.gdpReal.toFixed(0)} млрд тгр/кварт
          </div>
        </div>
        <button onClick={nextQuarter}>Следующий квартал →</button>
      </div>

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
          <div className="sub">{d.totalDebt.toFixed(0)} млрд (в т.ч. USD {d.totalUsd.toFixed(1)} млрд)</div>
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

      <div className="cols">
        <div>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Политика (постоянно)</h3>
            <div className="row">
              <span>Ключевая ставка, %</span>
              <input type="number" value={keyRate} onChange={(e) => setKeyRate(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>НДС, %</span>
              <input type="number" value={vatRate} onChange={(e) => setVatRate(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>НДФЛ, %</span>
              <input type="number" value={incomeTax} onChange={(e) => setIncomeTax(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>Налог на прибыль, %</span>
              <input type="number" value={profitTax} onChange={(e) => setProfitTax(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>Соцрасходы, млрд/кв.</span>
              <input type="number" value={socialSpend} onChange={(e) => setSocialSpend(Number(e.target.value))} />
            </div>
          </div>

          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Разово на квартал</h3>
            <div className="row">
              <span>Выпуск ОФЗ, млрд</span>
              <input type="number" value={bondAmount} onChange={(e) => setBondAmount(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>Срок, лет</span>
              <input type="number" min={1} max={20} value={bondYears} onChange={(e) => setBondYears(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>Тип купона</span>
              <select value={bondType} onChange={(e) => setBondType(e.target.value as CouponType)}>
                <option value="fixed">Фикс</option>
                <option value="floater">Флоатер</option>
                <option value="discount">Дисконт</option>
              </select>
            </div>
            <div className="row">
              <span>Частота купона</span>
              <select value={bondFreq} onChange={(e) => setBondFreq(e.target.value as CouponFrequency)}>
                <option value="quarterly">Квартал</option>
                <option value="semiannual">Полгода</option>
                <option value="annual">Год</option>
              </select>
            </div>
            <div className="row">
              <span>Откупить 7% ОФЗ-0001</span>
              <input type="checkbox" checked={buyback0001} onChange={(e) => setBuyback0001(e.target.checked)} />
            </div>
            <div className="row">
              <span>Золото (млрд USD)</span>
              <input type="number" min={0} max={5} value={goldUsd} onChange={(e) => setGoldUsd(Number(e.target.value))} />
            </div>
            <div className="row">
              <span>Действие с золотом</span>
              <select value={goldAction} onChange={(e) => setGoldAction(e.target.value as 'buy' | 'sell')}>
                <option value="buy">Купить</option>
                <option value="sell">Продать</option>
              </select>
            </div>
            <div className="row">
              <span>Агитация: цель</span>
              <select value={agitTarget} onChange={(e) => setAgitTarget(e.target.value)}>
                <option value="all_society">Всё общество</option>
                <option value="investors">Инвесторы</option>
                <option value="public_workers">Бюджетники</option>
                <option value="pensioners">Пенсионеры</option>
                <option value="formal_workers">Работяги</option>
              </select>
            </div>
            <div className="row">
              <span>Бюджет агитации, млрд</span>
              <input type="number" min={0} value={agitBudget} onChange={(e) => setAgitBudget(Number(e.target.value))} />
            </div>
          </div>
        </div>

        <div>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Население и элиты</h3>
            <div className="strata-list">
              {Object.values(soc.strata).map((s) => (
                <div key={s.id} className="stratum">
                  <strong>{s.name}</strong>
                  <div>настрой: {s.mood.toFixed(0)} · обида: {s.grievance.toFixed(0)} · моб: {s.mobilization.toFixed(0)}</div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 10, fontSize: 12 }}>
              <strong>Лояльность элит: </strong>
              {Object.values(soc.elites).map((e) => (
                <span key={e.id} style={{ marginRight: 10 }}>
                  {e.name.split(' ')[0]}: {e.loyalty.toFixed(0)}
                </span>
              ))}
            </div>
          </div>

          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Объяснение изменений</h3>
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
            <h3 style={{ marginTop: 0 }}>Лог событий</h3>
            <div className="log-box">
              {log.length === 0 ? (
                <div>Событий пока нет</div>
              ) : (
                log.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
