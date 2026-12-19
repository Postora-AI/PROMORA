const HIGH_IMPACT = new Set(["refund", "payment_issue", "cancel_order", "uncertain_commitment"]);
const ROUTINE_TRANSITIONS = new Map([
  ["pending", new Set(["confirmed"])],
  ["confirmed", new Set(["preparing"])],
  ["preparing", new Set(["ready_for_pickup", "shipped"])],
]);
const MAX_REPLY_LENGTH = 2000;

const result = (decision, reason, actionType) => ({ decision, reason, action_type: actionType });

/**
 * Deterministic safety gate for future PROMORA business-operation tools.
 * Inputs such as verified_order_state and verified_facts must come from trusted
 * server-side order data, never directly from model-generated arguments.
 */
export function evaluateBusinessAction(action, context = {}) {
  if (!context || typeof context !== "object" || Array.isArray(context)) context = {};
  if (!action || typeof action !== "object" || Array.isArray(action)) {
    return result("blocked", "invalid_action", "unknown");
  }

  const type = typeof action.type === "string" ? action.type.trim().toLowerCase() : "";
  if (!type || type.length > 64) return result("blocked", "invalid_action_type", "unknown");

  if (HIGH_IMPACT.has(type)) return result("requires_approval", "high_impact_action", type);

  if (type === "apply_discount") {
    const amount = action.discount_percent;
    const limit = context.approved_max_discount_percent;
    if (!Number.isFinite(amount) || amount < 0 || amount > 100) {
      return result("blocked", "invalid_discount", type);
    }
    if (!Number.isFinite(limit) || limit < 0 || limit > 100) {
      return result("requires_approval", "no_owner_approved_discount_limit", type);
    }
    return amount <= limit
      ? result("allowed", "within_owner_approved_discount_limit", type)
      : result("requires_approval", "discount_exceeds_owner_approved_limit", type);
  }

  if (type === "update_order_status") {
    const next = typeof action.status === "string" ? action.status.toLowerCase() : "";
    if (!context.verified_order_state || typeof context.order_id !== "string" || !context.order_id.trim() || typeof context.current_order_status !== "string") {
      return result("requires_approval", "order_state_not_verified", type);
    }
    const current = context.current_order_status.toLowerCase();
    if (!ROUTINE_TRANSITIONS.get(current)?.has(next)) return result("requires_approval", "non_routine_or_unknown_status_transition", type);
    if (context.payment_issue === true || context.cancellation_requested === true) {
      return result("requires_approval", "payment_or_cancellation_exception", type);
    }
    return result("allowed", "verified_routine_order_transition", type);
  }

  if (type === "send_customer_reply") {
    const message = action.message;
    if (typeof message !== "string" || !message.trim() || message.length > MAX_REPLY_LENGTH) {
      return result("blocked", "invalid_customer_message", type);
    }
    if (context.verified_facts !== true || context.contains_unverified_claim === true || context.contains_commitment === true || context.payment_issue === true) {
      return result("requires_approval", "reply_contains_unverified_or_high_impact_information", type);
    }
    return result("allowed", "reply_uses_verified_facts_without_commitment", type);
  }

  if (type === "add_internal_note" || type === "tag_order" || type === "read_order") {
    if (typeof action.order_id !== "string" || !action.order_id.trim()) {
      return result("blocked", "order_id_required", type);
    }
    return result("allowed", "low_impact_internal_operation", type);
  }

  return result("requires_approval", "unknown_action_fails_closed", type);
}
