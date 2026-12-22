"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Loader2, Send } from "lucide-react";

interface SubmitResponse {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  message?: string;
  lead?: {
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceId: number | null;
    allocationStatus: "ALLOCATED" | "PENDING_ALLOCATION";
    allocationReason: string | null;
  };
  assignedProviders?: Array<{
    providerId: number;
    providerName: string;
    role: "MANDATORY" | "ROTATION";
    recipientEmail: string;
  }>;
  notifications?: Array<{
    providerId: number;
    status: string;
  }>;
}

export default function RequestServicePage() {
  const [customerName, setCustomerName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [city, setCity] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitResponse | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);

    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          mobileNumber,
          city,
          serviceType: serviceType || null,
          description,
        }),
      });
      const data: SubmitResponse = await res.json();
      setResult(data);

      if (res.ok && data.ok) {
        setCustomerName("");
        setMobileNumber("");
        setCity("");
        setServiceType("");
        setDescription("");
      }
    } catch {
      setResult({
        ok: false,
        error: "Network error while submitting your enquiry. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Request a Service
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Submit your requirement below. Enquiries with a selected service are
            automatically distributed to three eligible providers in real time. You may
            also submit without selecting a service.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="customerName"
              className="block text-sm font-medium text-slate-700"
            >
              Customer Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="customerName"
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="mobileNumber"
                className="block text-sm font-medium text-slate-700"
              >
                Mobile Number <span className="text-rose-500">*</span>
              </label>
              <input
                id="mobileNumber"
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="e.g. 9876543210"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                Same mobile can submit different services, but not the same service twice.
              </p>
            </div>

            <div>
              <label
                htmlFor="city"
                className="block text-sm font-medium text-slate-700"
              >
                City <span className="text-rose-500">*</span>
              </label>
              <input
                id="city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bengaluru"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="serviceType"
              className="block text-sm font-medium text-slate-700"
            >
              Service Type{" "}
              <span className="text-xs font-normal text-slate-500">(Optional)</span>
            </label>
            <select
              id="serviceType"
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">-- No Service Selected (Save as General Enquiry) --</option>
              <option value="1">Service 1</option>
              <option value="2">Service 2</option>
              <option value="3">Service 3</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="description"
              className="block text-sm font-medium text-slate-700"
            >
              Description of the Requirement <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="description"
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the work, timeline, and specific requirements..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <Link
              href="/dashboard"
              className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              View Live Provider Dashboard &rarr;
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit Enquiry
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {result && (
        <div
          className={`rounded-2xl border p-5 shadow-sm ${
            result.ok
              ? result.lead?.allocationStatus === "ALLOCATED"
                ? "border-emerald-200 bg-emerald-50"
                : "border-amber-200 bg-amber-50"
              : "border-rose-200 bg-rose-50"
          }`}
        >
          <div className="flex items-start gap-3">
            {result.ok ? (
              result.lead?.allocationStatus === "ALLOCATED" ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              )
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            )}

            <div className="flex-1 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {result.ok
                  ? result.lead?.allocationStatus === "ALLOCATED"
                    ? "Enquiry Submitted & Automatically Distributed"
                    : "Enquiry Saved — Pending Allocation"
                  : result.duplicate
                  ? "Duplicate Enquiry Blocked"
                  : "Submission Error"}
              </h2>
              <p className="text-sm text-slate-700">
                {result.ok ? result.message : result.error}
              </p>

              {result.ok && result.assignedProviders && result.assignedProviders.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Assigned Providers (3)
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {result.assignedProviders.map((prov) => (
                      <span
                        key={prov.providerId}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1 text-xs font-medium text-slate-800"
                      >
                        {prov.providerName}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            prov.role === "MANDATORY"
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {prov.role}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
