/**
 * Локальный mock API для одиночных пенальти с двумя направлениями.
 * В будущем resolvePenaltyAttempt можно заменить реальным POST-запросом.
 */

const MOCK_RESPONSE_DELAY_MS = 180;
const MOCK_CONFIG_DELAY_MS = 90;
// Mock GET /api/penalty/config response.
// index is a stable zero-based identifier; value is the multiplier shown in the UI.
const MOCK_MULTIPLIERS = Object.freeze([
  { index: 0, value: 1.10 },
  { index: 1, value: 1.33 },
  { index: 2, value: 2.03 },
  { index: 3, value: 3.20 },
  { index: 4, value: 4.55 },
  { index: 5, value: 6.10 },
  { index: 6, value: 8.40 },
  { index: 7, value: 11.75 },
  { index: 8, value: 17.50 },
  { index: 9, value: 25.00 },
]);

// 0 — левая половина ворот, 1 — правая половина ворот.
const SAVE_CHANCE_BY_ZONE = Object.freeze({
  0: 0.32,
  1: 0.32,
});

const delay = (milliseconds) => new Promise((resolve) => {
  globalThis.setTimeout(resolve, milliseconds);
});

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

function getOtherKeeperZone(targetId) {
  return targetId === 0 ? 1 : 0;
}

/** Имитация GET /api/penalty/config: список коэффициентов и двух направлений. */
export async function getPenaltyConfig() {
  await delay(MOCK_CONFIG_DELAY_MS);

  return {
    multipliers: MOCK_MULTIPLIERS.map((multiplier) => ({ ...multiplier })),
    zones: [
      { id: 0, label: 'Влево' },
      { id: 1, label: 'Вправо' },
    ],
  };
}

/**
 * Имитация POST /api/penalty/attempt.
 * Mock API определяет исход, зону прыжка перчаток и сумму выплаты.
 */
export async function resolvePenaltyAttempt({ targetId, bet, multiplierIndex }) {
  await delay(MOCK_RESPONSE_DELAY_MS);

  if (!Object.prototype.hasOwnProperty.call(SAVE_CHANCE_BY_ZONE, targetId)) {
    throw new Error(`Неизвестное направление удара: ${targetId}`);
  }

  if (!Number.isFinite(bet) || bet <= 0) {
    throw new Error('Некорректная сумма ставки');
  }

  const selectedMultiplier = MOCK_MULTIPLIERS.find(
    (multiplier) => multiplier.index === multiplierIndex,
  );

  if (!selectedMultiplier || !Number.isFinite(selectedMultiplier.value) || selectedMultiplier.value <= 0) {
    throw new Error(`Неизвестный индекс коэффициента: ${multiplierIndex}`);
  }

  const isSaved = Math.random() < SAVE_CHANCE_BY_ZONE[targetId];
  const outcome = isSaved ? 'lose' : 'win';
  const payout = isSaved ? 0 : roundMoney(bet * selectedMultiplier.value);

  return {
    attemptId: `mock-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`,
    outcome,
    isWin: !isSaved,
    targetId,
    keeperTargetId: isSaved ? targetId : getOtherKeeperZone(targetId),
    multiplier: { ...selectedMultiplier },
    payout,
    saveChance: SAVE_CHANCE_BY_ZONE[targetId],
    resolvedAt: new Date().toISOString(),
  };
}
