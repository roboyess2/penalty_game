import { useEffect, useRef, useState } from 'react';
import FootballBall from './components/FootballBall.jsx';
import Goal3D from './components/Goal3D.jsx';
import keeperGlovesImage from './assets/keeper-gloves.png';
import { getPenaltyConfig, resolvePenaltyAttempt } from './api/penaltyApi.js';

// Две равные секции ворот: левая и правая.
// Координаты используются для полёта мяча, движения перчаток и деформации сетки.
const TARGETS = [
  { id: 0, label: 'Влево', x: 25, y: 50, zoneStart: 0 },
  { id: 1, label: 'Вправо', x: 75, y: 50, zoneStart: 50 },
];

const START_BALANCE = 10007.55;
const BALL_SPIN_DURATION = 520;
const BALL_FLIGHT_DURATION = 650;
const BALL_RESPAWN_DURATION = 1350;
const MIN_BET = 0.1;

const money = (value) => Number(value).toFixed(2);
const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m15 5-7 7 7 7" />
    </svg>
  );
}

export default function App() {
  const [balance, setBalance] = useState(START_BALANCE);
  const [bet, setBet] = useState(0.2);
  const [roundBet, setRoundBet] = useState(0);
  const [phase, setPhase] = useState('ready');
  const [result, setResult] = useState('Выберите коэффициент, укажите ставку и нажмите «Ставка»');
  const [chosen, setChosen] = useState(null);
  const [keeperTarget, setKeeperTarget] = useState(null);
  const [keeperVisible, setKeeperVisible] = useState(true);
  const [isRespawning, setIsRespawning] = useState(false);
  const [ballTarget, setBallTarget] = useState(null);
  const [lastOutcome, setLastOutcome] = useState(null);
  const [netImpact, setNetImpact] = useState(null);
  const [multipliers, setMultipliers] = useState([]);
  const [selectedMultiplierIndex, setSelectedMultiplierIndex] = useState(null);
  const selectedMultiplier = multipliers.find(
    (multiplier) => multiplier.index === selectedMultiplierIndex,
  ) ?? null;
  const [showTargetGuides, setShowTargetGuides] = useState(true);
  const netImpactSequence = useRef(0);

  useEffect(() => {
    const hideGuides = window.setTimeout(() => setShowTargetGuides(false), 5000);
    return () => window.clearTimeout(hideGuides);
  }, []);

  useEffect(() => {
    let isActive = true;

    getPenaltyConfig()
      .then((config) => {
        if (isActive && Array.isArray(config.multipliers)) {
          const validMultipliers = config.multipliers.filter((multiplier) => (
            Number.isInteger(multiplier.index)
            && Number.isFinite(multiplier.value)
            && multiplier.value > 0
          ));

          setMultipliers(validMultipliers);
          setSelectedMultiplierIndex(validMultipliers[0]?.index ?? null);
        }
      })
      .catch((error) => {
        console.error('Не удалось загрузить настройки пенальти:', error);
      });

    return () => {
      isActive = false;
    };
  }, []);

  const isRoundBusy = phase === 'aiming' || phase === 'spinning' || phase === 'shooting' || isRespawning;
  const canPlaceBet = !isRoundBusy && bet > 0 && bet <= balance && selectedMultiplier !== null;
  const canShoot = phase === 'aiming';

  function placeBet() {
    if (!canPlaceBet) return;

    setBalance((current) => roundMoney(current - bet));
    setRoundBet(bet);
    setChosen(null);
    setKeeperTarget(null);
    setKeeperVisible(true);
    setIsRespawning(false);
    setBallTarget(null);
    setLastOutcome(null);
    setNetImpact(null);
    setResult('Выберите направление удара: влево или вправо');
    setPhase('aiming');
  }

  function shoot(target) {
    if (!canShoot) return;

    setChosen(target.id);
    setBallTarget(target.id);
    setKeeperTarget(null);
    setPhase('spinning');
    setResult('Мяч закручивается…');

    window.setTimeout(() => {
      const startFlight = async () => {
        try {
          // Mock API определяет исход и направление движения перчаток.
          const response = await resolvePenaltyAttempt({
            targetId: target.id,
            bet: roundBet,
            multiplierIndex: selectedMultiplier.index,
          });

          setKeeperTarget(response.keeperTargetId);
          setPhase('shooting');
          setResult('Удар!');

          window.setTimeout(() => {
            const isGoal = response.outcome === 'win';
            setLastOutcome(isGoal ? 'goal' : 'saved');

            if (isGoal) {
              setNetImpact({
                id: ++netImpactSequence.current,
                targetX: target.x,
                targetY: target.y,
              });
              setBalance((current) => roundMoney(current + response.payout));
              setResult(`ГОЛ! Выигрыш: $${money(response.payout)}`);
            } else {
              setResult('Удар отражён · ставка проиграна');
            }

            // После результата перчатки исчезают на время возврата мяча.
            setKeeperVisible(false);
            setIsRespawning(true);
            setPhase('result');

            window.setTimeout(() => {
              setKeeperTarget(null);
              setKeeperVisible(true);
              setIsRespawning(false);
              setChosen(null);
              setRoundBet(0);
            }, BALL_RESPAWN_DURATION);
          }, BALL_FLIGHT_DURATION);
        } catch (error) {
          console.error('Не удалось получить результат пенальти:', error);
          // Возвращаем списанную ставку, если mock API не ответил.
          setBalance((current) => roundMoney(current + roundBet));
          setRoundBet(0);
          setKeeperTarget(null);
          setKeeperVisible(true);
          setIsRespawning(false);
          setBallTarget(null);
          setChosen(null);
          setPhase('ready');
          setResult('Не удалось получить результат. Ставка возвращена. Попробуйте снова.');
        }
      };

      void startFlight();
    }, BALL_SPIN_DURATION);
  }

  function updateBet(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    const next = Math.min(Math.max(MIN_BET, parsed), balance);
    setBet(roundMoney(next));
  }

  function changeBetBy(amount) {
    if (!canPlaceBet) return;
    updateBet(bet + amount);
  }

  function halfBet() {
    if (!canPlaceBet) return;
    updateBet(Math.max(MIN_BET, bet / 2));
  }

  function doubleBet() {
    if (!canPlaceBet) return;
    updateBet(Math.min(balance, bet * 2));
  }

  return (
    <main className="app">
      <div className="game-shell">
        <header className="site-header">
          <nav className="top-nav" aria-label="Навигация">
            <div className="back-link"><BackIcon /><span>Назад</span></div>
          </nav>
        </header>

        <section className="game-panel" aria-label="Игра Пенальти">
          {/* Коэффициенты расположены над игровым полем. */}
          <div className="odds-toolbar">
            <div className="odds-strip" aria-label="Выбор коэффициента">
              {multipliers.map((multiplier) => {
                const isSelected = selectedMultiplierIndex === multiplier.index;

                return (
                  <button
                    key={multiplier.index}
                    type="button"
                    className={`odds-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedMultiplierIndex(multiplier.index)}
                    disabled={isRoundBusy}
                    aria-pressed={isSelected}
                  >
                    <strong>{multiplier.value.toFixed(2)}x</strong>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="game-stage">
            <div className={`goal-area ${phase}`}>
              <div className="goal-frame" aria-label="Трёхмерные футбольные ворота">
                <Goal3D impact={netImpact} />
                <div className="goal-ad-band" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, index) => <span key={index}>Yoyo market</span>)}
                </div>

                {TARGETS.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    className={`target-zone ${canShoot ? 'target-zone-active' : ''} ${chosen === target.id ? 'target-zone-chosen' : ''}`}
                    style={{
                      left: `${target.zoneStart}%`,
                      '--target-left': `${target.x}%`,
                      '--target-top': `${target.y}%`,
                    }}
                    onClick={() => shoot(target)}
                    disabled={!canShoot}
                    aria-label={`Ударить ${target.label.toLowerCase()}`}
                    title={target.label}
                  >
                    <span className={`target-guide ${showTargetGuides ? 'is-visible' : ''}`}>
                      <span className="target-guide-ring"><span /></span>
                      <strong>{target.label.toUpperCase()}</strong>
                    </span>
                  </button>
                ))}

                <div
                  className={`keeper-gloves ${phase === 'shooting' && keeperTarget !== null ? 'is-moving' : ''} ${!keeperVisible ? 'is-hidden' : ''}`}
                  style={{
                    '--keeper-x': `${TARGETS[keeperTarget ?? 0].x}%`,
                    '--keeper-y': `${TARGETS[keeperTarget ?? 0].y}%`,
                    '--keeper-rotation': keeperTarget === 0 ? '-18deg' : '18deg',
                  }}
                  aria-hidden="true"
                >
                  <img className="keeper-gloves-art" src={keeperGlovesImage} alt="" draggable="false" />
                </div>

                <span
                  className={`ball ${phase === 'shooting' ? 'ball-flying' : ''} ${phase === 'result' ? 'ball-respawn' : ''}`}
                  style={{
                    left: '50%',
                    top: '91%',
                    '--target-left': ballTarget !== null ? `${TARGETS[ballTarget].x}%` : '50%',
                    '--target-top': ballTarget !== null ? `${TARGETS[ballTarget].y}%` : '91%',
                  }}
                  aria-hidden="true"
                >
                  <FootballBall isSpinning={phase === 'spinning' || phase === 'shooting'} />
                </span>
              </div>
              <div className={`result ${lastOutcome || ''}`} role="status" aria-live="polite">{result}</div>
            </div>
          </div>

          {/* Дублирующее управление: выбор направления кликом по воротам или кнопкой. */}
          <div className="direction-controls" aria-label="Направление удара">
            {TARGETS.map((target) => (
              <button
                key={target.id}
                type="button"
                className={`direction-button ${chosen === target.id ? 'is-chosen' : ''}`}
                onClick={() => shoot(target)}
                disabled={!canShoot}
              >
                <span aria-hidden="true">{target.id === 0 ? '←' : '→'}</span>
                {target.label}
              </button>
            ))}
          </div>

          <div className="bet-panel">
            <div className="bet-side">
              <div className="bet-input-wrap">
                <input
                  aria-label="Размер ставки в долларах"
                  type="number"
                  min={MIN_BET}
                  max={balance}
                  step="0.1"
                  value={bet}
                  disabled={!canPlaceBet}
                  onChange={(event) => updateBet(event.target.value)}
                />
                <span className="currency-mark">$</span>
                <div className="bet-input-actions">
                  <button type="button" onClick={() => changeBetBy(-0.1)} disabled={!canPlaceBet || bet <= MIN_BET} aria-label="Уменьшить ставку">−</button>
                  <button type="button" onClick={() => changeBetBy(0.1)} disabled={!canPlaceBet || bet >= balance} aria-label="Увеличить ставку">+</button>
                </div>
              </div>
              <div className="bet-shortcuts">
                <button type="button" onClick={halfBet} disabled={!canPlaceBet}>/2</button>
                <button type="button" onClick={doubleBet} disabled={!canPlaceBet}>x2</button>
              </div>
            </div>

            <button className="action" type="button" onClick={placeBet} disabled={!canPlaceBet}>
              Ставка <span aria-hidden="true">⚽</span>
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
