// The throttle rule of long streamed text (pure; shared by stream-throttle.jsx and its tests). See stream-throttle.jsx for why.
export const THROTTLE_MIN_CHARS=8000,THROTTLE_MIN_MS=200,THROTTLE_MAX_MS=2000,THROTTLE_COST_FACTOR=4;
export const streamThrottleDelay=lastCostMs=>Math.min(THROTTLE_MAX_MS,Math.max(THROTTLE_MIN_MS,Math.round(THROTTLE_COST_FACTOR*(Number(lastCostMs)||0))));
