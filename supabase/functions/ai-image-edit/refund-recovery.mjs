export function shouldRetryPendingImageEditRefund(request) {
  return request?.status === "failed"
    && request?.error_code === "edit_failed_refund_pending"
    && typeof request?.credit_transaction_id === "string"
    && request.credit_transaction_id.length > 0;
}
