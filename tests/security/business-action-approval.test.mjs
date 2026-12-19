import test from "node:test";
import assert from "node:assert/strict";
import { evaluateBusinessAction } from "../../supabase/functions/_shared/business-action-approval.mjs";

const decision = (action, context) => evaluateBusinessAction(action, context).decision;

test("refunds, payment issues, cancellations and uncertain commitments always require approval", () => {
  for (const type of ["refund", "payment_issue", "cancel_order", "uncertain_commitment"]) {
    assert.equal(decision({ type }), "requires_approval", type);
  }
});

test("discounts require an owner-approved limit and cannot exceed it", () => {
  assert.equal(decision({ type: "apply_discount", discount_percent: 5 }), "requires_approval");
  assert.equal(decision({ type: "apply_discount", discount_percent: 5 }, { approved_max_discount_percent: 5 }), "allowed");
  assert.equal(decision({ type: "apply_discount", discount_percent: 7 }, { approved_max_discount_percent: 5 }), "requires_approval");
  assert.equal(decision({ type: "apply_discount", discount_percent: 101 }, { approved_max_discount_percent: 20 }), "blocked");
});

test("routine order status updates require verified order state", () => {
  const verified = { verified_order_state: true, order_id: "order-1", current_order_status: "confirmed" };
  assert.equal(decision({ type: "update_order_status", status: "preparing" }, verified), "allowed");
  assert.equal(decision({ type: "update_order_status", status: "shipped" }, verified), "requires_approval");
  assert.equal(decision({ type: "update_order_status", status: "preparing" }, { ...verified, current_order_status: "pending" }), "requires_approval");
  assert.equal(decision({ type: "update_order_status", status: "preparing" }), "requires_approval");
  assert.equal(decision({ type: "update_order_status", status: "confirmed" }, { ...verified, current_order_status: "pending" }), "allowed");
  assert.equal(decision({ type: "update_order_status", status: "refunded" }, verified), "requires_approval");
  assert.equal(decision({ type: "update_order_status", status: "shipped" }, { ...verified, payment_issue: true }), "requires_approval");
  assert.equal(decision({ type: "update_order_status", status: "shipped" }, { ...verified, cancellation_requested: true }), "requires_approval");
});

test("customer replies auto-send only when facts are verified and no commitment or exception exists", () => {
  const action = { type: "send_customer_reply", message: "Your order is being prepared." };
  assert.equal(decision(action, { verified_facts: true }), "allowed");
  assert.equal(decision(action), "requires_approval");
  assert.equal(decision(action, { verified_facts: true, contains_unverified_claim: true }), "requires_approval");
  assert.equal(decision(action, { verified_facts: true, contains_commitment: true }), "requires_approval");
  assert.equal(decision(action, { verified_facts: true, payment_issue: true }), "requires_approval");
});

test("low-impact internal operations are allowed only with an order identifier", () => {
  for (const type of ["add_internal_note", "tag_order", "read_order"]) {
    assert.equal(decision({ type, order_id: "order-1" }), "allowed", type);
    assert.equal(decision({ type }), "blocked", type);
  }
});

test("unknown and malformed actions fail closed", () => {
  assert.equal(decision({ type: "transfer_money" }), "requires_approval");
  assert.equal(decision(null), "blocked");
  assert.equal(decision({ type: "update_order_status", status: "preparing" }, null), "requires_approval");
  assert.equal(decision({ type: "" }), "blocked");
});
