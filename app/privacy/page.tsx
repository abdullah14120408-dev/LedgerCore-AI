export default function PrivacyPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Privacy Policy</h1>
        <p className="mt-1 text-sm text-slate-500">
          Last updated: 10 December 2026. This policy describes what this
          LedgerCore AI deployment actually stores. It is not legal advice;
          the owner should have it reviewed by a lawyer before offering the
          service to paying customers.
        </p>
      </header>
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">1. What is stored</h2>
        <p>
          When Supabase is configured, your account, profile, calculations,
          documents, reports and usage records are stored in the Supabase
          project (region Singapore, ap-southeast-1) in tables protected by
          Row Level Security, so one signed-in user cannot read another
          user&apos;s rows. Uploaded files go to a private Supabase Storage
          bucket under your own user folder. Without Supabase, data is stored
          only in your own browser (localStorage) and is not sent to any
          server.
        </p>
        <h2 className="font-semibold text-slate-900">2. What is not stored</h2>
        <p>
          Payment card details are never collected or stored by this app —
          payments are handled by Stripe. API keys and the Supabase
          service-role key are kept only in server-side environment variables
          and are never stored in the database or the browser.
        </p>
        <h2 className="font-semibold text-slate-900">3. Third parties</h2>
        <p>
          Supabase (authentication, database, storage), Stripe (payments,
          only when you subscribe) and OpenAI (only when the owner enables
          the LLM path — otherwise the assistant answers with built-in rules
          and sends nothing to OpenAI). Each provider processes data under
          its own terms.
        </p>
        <h2 className="font-semibold text-slate-900">4. Your rights — deletion</h2>
        <p>
          You can delete your account and all of your stored data from the
          User Profile page (Delete my data). Deletion removes your rows from
          the database, your files from Storage, and your auth account. It
          cannot be undone. Stripe keeps its own payment records as required
          by law; cancelling a subscription is done in the Stripe customer
          portal.
        </p>
        <h2 className="font-semibold text-slate-900">5. Contact</h2>
        <p>
          Privacy questions go to the service owner through the contact
          details published on the live site. No contact email is invented
          here — add the owner&apos;s real address before launch.
        </p>
      </section>
    </div>
  );
}
