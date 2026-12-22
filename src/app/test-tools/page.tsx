"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Zap,
} from "lucide-react";

interface OverviewData {
  providers: Array<{
    id: number;
    name: string;
    monthlyQuota: number;
    leadsUsedInCycle: number;
    totalLeadsReceived: number;
    remainingQuota: number;
    isActive: boolean;
    subscriptionStatus: string;
    services: string[];
  }>;
  services: Array<{
    id: number;
    name: string;
    mandatoryProviderIds: number[];
    poolProviderIds: number[];
    rotationCursor: number;
  }>;
  pendingLeads: Array<{
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceId: number | null;
    service: { name: string } | null;
    allocationReason: string | null;
    createdAt: string;
  }>;
  failedNotifications: Array<{
    id: string;
    leadId: string;
    providerId: number;
    recipientEmail: string;
    attempts: number;
    lastError: string | null;
    provider: { name: string };
    lead: { customerName: string; service: { name: string } | null };
  }>;
  payments: Array<{
    id: string;
    providerId: number;
    orderReference: string;
    amount: number;
    status: string;
    createdAt: string;
    provider: { name: string };
  }>;
  paymentEvents: Array<{
    id: string;
    eventId: string;
    eventType: string;
    signatureValid: boolean;
    processingResult: string;
    message: string;
    createdAt: string;
    provider: { name: string } | null;
  }>;
}

export default function TestToolsPage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [outputLog, setOutputLog] = useState<{
    title: string;
    ok: boolean;
    details: unknown;
  } | null>(null);

  const [leadService, setLeadService] = useState<string>("1");
  const [simulateNotifFail, setSimulateNotifFail] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<number>(1);
  const [selectedOrderRef, setSelectedOrderRef] = useState<string>("");
  const [lastEventId, setLastEventId] = useState<string>("");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/test-tools/overview", { cache: "no-store" });
    if (res.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (res.ok) {
      const json: OverviewData = await res.json();
      setOverview(json);
      if (!selectedOrderRef && json.payments.length > 0) {
        const pending = json.payments.find((p) => p.status === "PENDING");
        setSelectedOrderRef(pending ? pending.orderReference : json.payments[0].orderReference);
      }
    }
  }, [selectedOrderRef]);

  useEffect(() => {
    fetch("/api/test-tools/auth")
      .then((r) => r.json())
      .then((data) => {
        setAuthenticated(Boolean(data.authenticated));
        setAuthChecked(true);
        if (data.authenticated) {
          loadOverview();
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadOverview]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/test-tools/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adminKey }),
    });
    const data = await res.json();
    if (res.ok && data.authenticated) {
      setAuthenticated(true);
      setAdminKey("");
      await loadOverview();
    } else {
      setAuthError(data.error || "Invalid key.");
    }
  }

  async function handleLogout() {
    await fetch("/api/test-tools/auth", { method: "DELETE" });
    setAuthenticated(false);
    setOverview(null);
  }

  async function generateSingleLead() {
    setBusy("single");
    try {
      const stamp = Date.now().toString().slice(-6);
      const mobile = `98${stamp}${Math.floor(10 + Math.random() * 89)}`;
      const res = await fetch("/api/test-tools/simulate-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: `Test Customer ${stamp}`,
          mobileNumber: mobile,
          city: "Mumbai",
          serviceType: leadService,
          description: `Automated test enquiry (${new Date().toLocaleTimeString()})`,
          simulateNotificationFailure: simulateNotifFail,
        }),
      });
      const json = await res.json();
      setOutputLog({
        title: simulateNotifFail
          ? "Generated Test Lead (with Simulated Notification Failure)"
          : "Generated Single Test Lead",
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function generateConcurrentLeads(count: 10 | 20) {
    setBusy(`batch-${count}`);
    const start = performance.now();
    try {
      const base = Date.now().toString().slice(-6);
      const requests = Array.from({ length: count }, (_, idx) => {
        const mobile = `9${String(idx).padStart(2, "0")}${base}1`;
        return fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customerName: `Concurrent User ${idx + 1}`,
            mobileNumber: mobile,
            city: idx % 2 === 0 ? "Delhi" : "Pune",
            serviceType: leadService,
            description: `Simultaneous load test #${idx + 1} of ${count}`,
          }),
        }).then(async (r) => ({ status: r.status, body: await r.json() }));
      });

      const responses = await Promise.all(requests);
      const elapsedMs = Math.round(performance.now() - start);
      const allocated = responses.filter(
        (r) => r.status === 201 && r.body.lead?.allocationStatus === "ALLOCATED"
      ).length;
      const pending = responses.filter(
        (r) => r.status === 201 && r.body.lead?.allocationStatus === "PENDING_ALLOCATION"
      ).length;
      const rejected = responses.filter((r) => r.status >= 400).length;

      setOutputLog({
        title: `Simultaneous ${count}-Lead Burst Complete in ${elapsedMs}ms`,
        ok: rejected === 0,
        details: {
          totalSent: count,
          allocated,
          pendingAllocation: pending,
          errorsOrDuplicates: rejected,
          elapsedMs,
          sampleResults: responses.slice(0, 5),
        },
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function createPendingOrder() {
    setBusy("subscribe");
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: selectedProviderId, amount: 999 }),
      });
      const json = await res.json();
      if (json.payment?.orderReference) {
        setSelectedOrderRef(json.payment.orderReference);
      }
      setOutputLog({
        title: `Created Pending Subscription Order for Provider ${selectedProviderId}`,
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function triggerWebhook(
    mode: "success" | "failed" | "duplicate" | "invalid-signature"
  ) {
    if (!selectedOrderRef) {
      setOutputLog({
        title: "Missing Payment Order",
        ok: false,
        details: { error: "Create or select an orderReference first." },
      });
      return;
    }
    setBusy(`webhook-${mode}`);
    try {
      const res = await fetch("/api/test-tools/simulate-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          orderReference: selectedOrderRef,
          eventId: mode === "duplicate" ? lastEventId : undefined,
        }),
      });
      const json = await res.json();
      if (json.sentEventId && mode !== "invalid-signature") {
        setLastEventId(json.sentEventId);
      }
      setOutputLog({
        title: `Webhook Simulation (${mode}) -> HTTP ${json.webhookStatusCode}`,
        ok: json.webhookStatusCode === 200,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function toggleProviderActive(providerId: number, currentActive: boolean) {
    setBusy(`prov-${providerId}`);
    try {
      const res = await fetch("/api/test-tools/provider-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, isActive: !currentActive }),
      });
      const json = await res.json();
      setOutputLog({
        title: `Toggled Provider ${providerId} Active Status`,
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function exhaustProviderQuota(providerId: number) {
    setBusy(`quota-${providerId}`);
    try {
      const res = await fetch("/api/test-tools/provider-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, exhaustQuota: true }),
      });
      const json = await res.json();
      setOutputLog({
        title: `Exhausted Provider ${providerId} Quota (10/10)`,
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function retryAllocations(leadId?: string) {
    setBusy("retry-alloc");
    try {
      const res = await fetch("/api/test-tools/retry-allocation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leadId ? { leadId } : {}),
      });
      const json = await res.json();
      setOutputLog({
        title: "Retried Pending Lead Allocations",
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function retryNotifications(notificationId?: string) {
    setBusy("retry-notif");
    try {
      const res = await fetch("/api/notifications/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(notificationId ? { notificationId } : {}),
      });
      const json = await res.json();
      setOutputLog({
        title: "Retried Failed Notifications",
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  async function resetDemoData() {
    setBusy("reset");
    try {
      const res = await fetch("/api/test-tools/reset", { method: "POST" });
      const json = await res.json();
      setSelectedOrderRef("");
      setLastEventId("");
      setOutputLog({
        title: "Reset Demo Data",
        ok: res.ok,
        details: json,
      });
      await loadOverview();
    } finally {
      setBusy(null);
    }
  }

  if (!authChecked) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2.5 text-slate-900">
          <KeyRound className="h-5 w-5 text-indigo-600" />
          <h1 className="text-xl font-bold">Protected Test Tools</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          This testing panel can trigger signed payment webhooks, modify provider
          quotas, and simulate concurrent loads. Enter the Admin Test Key to unlock.
        </p>

        <form onSubmit={handleLogin} className="mt-5 space-y-4">
          <div>
            <label htmlFor="adminKey" className="block text-sm font-medium text-slate-700">
              Admin Test Key
            </label>
            <input
              id="adminKey"
              type="password"
              required
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              placeholder="Enter ADMIN_TEST_KEY"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>

          {authError && (
            <p className="text-xs font-medium text-rose-600">{authError}</p>
          )}

          <button
            type="submit"
            className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Unlock Test Tools
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Admin Testing &amp; Reliability Panel
          </h1>
          <p className="text-sm text-slate-600">
            Test simultaneous lead bursts, webhook security, quota exhaustion, and
            notification recovery directly against PostgreSQL.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock
          </button>
        </div>
      </div>

      {outputLog && (
        <div
          className={`rounded-2xl border p-4 shadow-sm ${
            outputLog.ok
              ? "border-emerald-200 bg-emerald-50"
              : "border-amber-200 bg-amber-50"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              {outputLog.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              )}
              <span className="text-sm">{outputLog.title}</span>
            </div>
            <button
              type="button"
              onClick={() => setOutputLog(null)}
              className="text-xs font-medium text-slate-500 hover:underline"
            >
              Clear
            </button>
          </div>
          <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
            {JSON.stringify(outputLog.details, null, 2)}
          </pre>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Lead & Concurrency Simulation */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">
              Lead Generation &amp; Concurrency Burst
            </h2>
          </div>

          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-medium text-slate-700">
                Target Service:
              </label>
              <select
                value={leadService}
                onChange={(e) => setLeadService(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="1">Service 1</option>
                <option value="2">Service 2</option>
                <option value="3">Service 3</option>
              </select>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={simulateNotifFail}
                  onChange={(e) => setSimulateNotifFail(e.target.checked)}
                />
                Simulate email failure (Single lead)
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={generateSingleLead}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Generate 1 Test Lead
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => generateConcurrentLeads(10)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                Generate 10 Leads Simultaneously
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => generateConcurrentLeads(20)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                Generate 20 Leads Simultaneously
              </button>
            </div>
          </div>
        </section>

        {/* Subscription & Webhook Simulation */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Subscription &amp; Payment Webhook Testing
            </h2>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedProviderId}
                onChange={(e) => setSelectedProviderId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => (
                  <option key={id} value={id}>
                    Provider {id}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busy !== null}
                onClick={createPendingOrder}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                1. Create Pending Subscription
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Active Order Reference
              </label>
              <input
                type="text"
                value={selectedOrderRef}
                onChange={(e) => setSelectedOrderRef(e.target.value)}
                placeholder="Create a pending order or paste orderReference"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => triggerWebhook("success")}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Simulate Payment Success
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => triggerWebhook("failed")}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                Simulate Failed Payment
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => triggerWebhook("duplicate")}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Trigger Duplicate Webhook
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => triggerWebhook("invalid-signature")}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                Test Invalid Signature
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Provider Quotas & Status */}
      {overview && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Provider Quotas &amp; Status Controls
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Services</th>
                  <th className="py-2 pr-3">Cycle Usage</th>
                  <th className="py-2 pr-3">Remaining</th>
                  <th className="py-2 pr-3">All-Time</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Test Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.providers.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-2 pr-3 text-slate-600">{p.services.join(", ")}</td>
                    <td className="py-2 pr-3">
                      {p.leadsUsedInCycle} / {p.monthlyQuota}
                    </td>
                    <td className="py-2 pr-3 font-bold text-emerald-700">
                      {p.remainingQuota}
                    </td>
                    <td className="py-2 pr-3">{p.totalLeadsReceived}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          p.isActive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {p.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="flex flex-wrap gap-1.5 py-2">
                      <button
                        type="button"
                        onClick={() => toggleProviderActive(p.id, p.isActive)}
                        className="rounded border border-slate-300 px-2 py-1 font-medium hover:bg-slate-50"
                      >
                        {p.isActive ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => exhaustProviderQuota(p.id)}
                        className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-medium text-amber-800 hover:bg-amber-100"
                      >
                        Set 10/10 Full
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pending Allocations & Failed Notifications */}
      {overview && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Pending Lead Allocations ({overview.pendingLeads.length})
              </h2>
              {overview.pendingLeads.length > 0 && (
                <button
                  type="button"
                  onClick={() => retryAllocations()}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Retry All Eligible
                </button>
              )}
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {overview.pendingLeads.length === 0 ? (
                <p className="text-slate-400">No pending lead allocations.</p>
              ) : (
                overview.pendingLeads.map((lead) => (
                  <div
                    key={lead.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {lead.customerName} ({lead.mobileNumber}) •{" "}
                        {lead.service?.name ?? "No Service Selected"}
                      </p>
                      <p className="text-amber-800">{lead.allocationReason}</p>
                    </div>
                    {lead.serviceId && (
                      <button
                        type="button"
                        onClick={() => retryAllocations(lead.id)}
                        className="shrink-0 rounded border border-indigo-300 bg-white px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Failed Notifications ({overview.failedNotifications.length})
              </h2>
              {overview.failedNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => retryNotifications()}
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Retry All Failed
                </button>
              )}
            </div>
            <div className="mt-3 space-y-2 text-xs">
              {overview.failedNotifications.length === 0 ? (
                <p className="text-slate-400">No failed notifications.</p>
              ) : (
                overview.failedNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/60 p-2.5"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {notif.provider.name} ({notif.recipientEmail}) — Attempts:{" "}
                        {notif.attempts}
                      </p>
                      <p className="text-rose-700">{notif.lastError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => retryNotifications(notif.id)}
                      className="shrink-0 rounded border border-emerald-300 bg-white px-2 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      Retry
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Payment Event History */}
      {overview && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Payment Webhook Event History ({overview.paymentEvents.length})
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th className="py-2 pr-3">Event ID</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Signature</th>
                  <th className="py-2 pr-3">Result</th>
                  <th className="py-2 pr-3">Message</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.paymentEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-400">
                      No webhook events recorded yet.
                    </td>
                  </tr>
                ) : (
                  overview.paymentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 pr-3 font-mono">{ev.eventId}</td>
                      <td className="py-2 pr-3">{ev.provider?.name ?? "-"}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            ev.signatureValid
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {ev.signatureValid ? "VALID" : "INVALID"}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-medium">{ev.processingResult}</td>
                      <td className="py-2 pr-3 text-slate-600">{ev.message}</td>
                      <td className="py-2 text-slate-400">
                        {new Date(ev.createdAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
