export default function TermsPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Terms of Service</h1>
        <p className="mt-1 text-sm text-slate-500">
          Last updated: 10 December 2026. These terms cover the LedgerCore AI
          starter as provided — they are not legal advice, and the owner
          should have them reviewed by a lawyer before offering the service
          to paying customers.
        </p>
      </header>
      <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(11,31,58,0.07)] p-6 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">1. What the service does</h2>
        <p>
          LedgerCore AI provides calculators and workspaces for finance,
          accounting and economics work. Calculations are deterministic code;
          results depend on the figures you enter. The AI Assistant answers
          only from data you supply and never invents figures, prices, tax
          rates or citations.
        </p>
        <h2 className="font-semibold text-slate-900">2. Your responsibility</h2>
        <p>
          You are responsible for the accuracy of the figures, documents and
          tax information you enter, and for checking any result before
          relying on it for a filing, payment or business decision. The
          service does not file tax returns, make payments, or finalise
          accounting books on your behalf.
        </p>
        <h2 className="font-semibold text-slate-900">3. Accounts and plans</h2>
        <p>
          Paid plans (PRO and BUSINESS) are billed through Paddle, the
          merchant of record. A plan stays active while its Paddle
          subscription is active; cancelling ends billing at the end of the
          paid period. Plan limits are listed on the Subscription and
          Billing page.
        </p>
        <h2 className="font-semibold text-slate-900">4. Acceptable use</h2>
        <p>
          Do not use the service to upload unlawful content, to attempt to
          access other users&apos; data, or to abuse the service (including
          automated requests that exceed the published rate limits).
        </p>
        <h2 className="font-semibold text-slate-900">5. Liability</h2>
        <p>
          The service is provided as-is. To the extent permitted by law, the
          owner is not liable for losses caused by incorrect input data or
          by reliance on a calculation that was not checked.
        </p>
      </section>
    </div>
  );
}
