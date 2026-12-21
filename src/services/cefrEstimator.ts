/**
 * Transparent CEFR level-ladder estimation (shared implementation in
 * ai-service/assessment/engine.mjs — see assessmentItemSelector.ts for
 * why). Deliberately NOT item-response theory: items are hand-levelled
 * and uncalibrated, so this is a documented heuristic, never a
 * psychometric claim. Confidence is capped at 0.8; level: null only when
 * no level was ever sufficiently sampled — borderline accuracy or an
 * outright-failed floor level (A1) still yields a real, low-confidence
 * placement instead of no result, since that covers most real learners.
 */
export {
    FAIL_ACCURACY,
    HOLD_ACCURACY,
    MAX_CONFIDENCE,
    MIN_CONFIDENCE,
    MIN_ITEMS_PER_LEVEL,
    MIN_TYPES_PER_LEVEL,
    estimateLevel,
} from '../../ai-service/assessment/engine.mjs'
