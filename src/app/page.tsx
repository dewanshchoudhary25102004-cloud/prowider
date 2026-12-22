import Link from "next/link";
import { ArrowRight, CheckCircle2, Database, Lock, Radio, Zap } from "lucide-react";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Full-Stack Practical Assignment • Next.js + PostgreSQL + Prisma
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Prowider Lead Generation & Automatic Distribution
          </h1>
          <p className="text-base text-slate-600">
            Transactional 3-provider lead routing with PostgreSQL row-level locking,
            persistent round-robin fairness, duplicate enquiry enforcement, real-time SSE
            provider dashboards, notification retry recovery, and HMAC-verified payment
            webhooks.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/request-service"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              Submit Customer Enquiry
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Live Provider Dashboard
            </Link>
            <Link
              href="/test-tools"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Protected Test Tools
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <Database className="h-5 w-5 text-indigo-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Atomic Allocation & Locks
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Uses <code>SELECT ... FOR UPDATE</code> in ascending provider ID order plus DB{" "}
            <code>CHECK</code> and unique constraints to prevent race conditions and quota
            overflow under simultaneous load.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Mandatory + Fair Rotation
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Service 1 locks Provider 1 + 2 from (2,3,4); Service 2 locks Provider 5 + 2
            from (6,7,8); Service 3 locks Providers 1 & 4 + 1 from (2,3,5,6,7,8) with
            persisted rotation cursors.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <Radio className="h-5 w-5 text-sky-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Zero-Refresh SSE Updates
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Open <code>/dashboard</code> in Tab 1 and submit a lead on{" "}
            <code>/request-service</code> in Tab 2 — provider leads and quotas update
            automatically over Server-Sent Events.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <Lock className="h-5 w-5 text-amber-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Verified Payment Webhooks
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Subscriptions stay pending until <code>/api/webhook/payment-success</code>{" "}
            validates the HMAC-SHA256 signature and idempotent <code>eventId</code> inside
            a DB transaction.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-semibold text-slate-900">
            Configured Allocation Matrix
          </h2>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2 pr-4">Service</th>
                <th className="py-2 pr-4">Mandatory Providers</th>
                <th className="py-2 pr-4">Rotation Pool</th>
                <th className="py-2">Total Assigned / Lead</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-900">Service 1</td>
                <td className="py-2.5 pr-4">Provider 1</td>
                <td className="py-2.5 pr-4">2 from Providers 2, 3, 4</td>
                <td className="py-2.5">3 Providers</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-900">Service 2</td>
                <td className="py-2.5 pr-4">Provider 5</td>
                <td className="py-2.5 pr-4">2 from Providers 6, 7, 8</td>
                <td className="py-2.5">3 Providers</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-900">Service 3</td>
                <td className="py-2.5 pr-4">Providers 1 &amp; 4</td>
                <td className="py-2.5 pr-4">1 from Providers 2, 3, 5, 6, 7, 8</td>
                <td className="py-2.5">3 Providers</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
