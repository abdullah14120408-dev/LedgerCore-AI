export default function RefundPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Refund Policy</h1>
        <p className="mt-1 text-sm text-slate-500">
          Last updated: 11 December 2026. This policy is not legal advice; the
          owner should have it reviewed by a lawyer before offering the
          service to paying customers.
        </p>
      </header>
      <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6 text-sm text-slate-700">
        <p>
          Paddle is the merchant of record for LedgerCore AI subscriptions.
          If you were charged in error or a subscription did not start,
          contact us at ledgercoreai@gmail.com within 14 days of the charge with your Paddle receipt
          and we will review the refund with Paddle. Approved refunds go
          back to the original payment method; the time it takes depends on
          your bank or card provider. Cancelling a subscription stops future
          billing and the plan stays active until the end of the paid period.
        </p>
      </section>
    </div>
  );
}
