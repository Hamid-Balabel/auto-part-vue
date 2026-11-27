/** Keep the same key for retries of identical data; changed data starts a new request. */
export function usePaymentRequestKey() {
  let previous = ''
  let key = ''
  function get(payload: unknown): string {
    const snapshot = JSON.stringify(payload)
    if (!key || snapshot !== previous) {
      previous = snapshot
      key = crypto.randomUUID()
    }
    return key
  }
  function reset() {
    previous = ''
    key = ''
  }
  return { get, reset }
}
