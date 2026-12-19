# PROMORA business-action approval policy

This is a deterministic safety contract for future order and customer-service tools. It does not connect to an order provider, send customer messages, change order state, or issue refunds by itself.

## Decision rules

- Always require a human approval for refunds, payment issues, cancellations, and uncertain commitments.
- Discounts require an explicit owner-approved maximum percentage. Anything above the limit, or any discount without a configured limit, is escalated.
- Routine order status updates are allowed only when trusted server-side order state is verified and no payment/cancellation exception exists. Unknown or terminal statuses are escalated.
- Customer replies may be sent automatically only when trusted server-side context confirms the facts and the reply contains no unverified claim, commitment, or payment exception.
- Internal notes, tags, and order reads are low-impact but require an order identifier.
- Unknown action types fail closed to approval.

## Integration requirement

The executor must call `evaluateBusinessAction` immediately before every side effect. The context flags must be derived from authenticated, server-side order/provider data and owner-configured policy, never trusted from model output. A `requires_approval` result must create an approval item and must not execute the action. A `blocked` result must not execute. The helper is not a substitute for workspace authorization, audit logging, idempotency, or provider-side validation.

## Current boundary

This PR adds and tests the policy module only. Live order integrations, autonomous message delivery, approval inbox persistence/UI, and scheduler execution remain separate implementation work. No paid service or live provider call is used.
