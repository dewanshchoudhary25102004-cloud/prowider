"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Filter,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";

interface LeadItem {
  assignmentId: string;
  assignmentRole: "MANDATORY" | "ROTATION";
  assignedAt: string;
  leadId: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceId: number | null;
  serviceName: string;
  description: string;
  notificationStatus: "PENDING" | "SENT" | "FAILED";
}

interface ProviderDashboardItem {
  id: number;
  name: string;
  email: string;
  monthlyQuota: number;
  leadsUsedInCycle: number;
  totalLeadsReceived: number;
  remainingQuota: number;
  isActive: boolean;
  subscriptionStatus: "ACTIVE" | "PENDING" | "EXPIRED";
  latestPayment: {
    id: string;
    orderReference: string;
    status: "PENDING" | "SUCCEEDED" | "FAILED";
    createdAt: string;
  } | null;
  servicesOffered: Array<{ id: number; name: string; code: string }>;
  pagination: {
    page: number;
    pageSize: number;
    totalMatchingLeads: number;
    totalPages: number;
  };
  leads: LeadItem[];
}

interface DashboardResponse {
  timestamp: string;
  summary: {
    totalLeads: number;
    allocatedLeads: number;
    pendingLeads: number;
    failedNotifications: number;
  };
  providers: ProviderDashboardItem[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [serviceId, setServiceId] = useState<string>("all");
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [page, setPage] = useState<number>(1);
  const [sseStatus, setSseStatus] = useState<"connecting" | "live" | "reconnecting">(
    "connecting"
  );
  const [subscribingId, setSubscribingId] = useState<number | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchDashboard = useCallback(async () => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (serviceId !== "all") params.set("serviceId", serviceId);
    if (providerFilter !== "all") params.set("providerId", providerFilter);
    params.set("page", String(page));
    params.set("pageSize", "5");

    try {
      const res = await fetch(`/api/dashboard?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json: DashboardResponse = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, serviceId, providerFilter, page]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      if (closed) return;
      setSseStatus("connecting");
      es = new EventSource("/api/dashboard/stream");

      es.addEventListener("connected", () => {
        setSseStatus("live");
      });

      es.addEventListener("dashboard-update", () => {
        setSseStatus("live");
        fetchDashboard();
      });

      es.addEventListener("reconnect", () => {
        es?.close();
        setSseStatus("reconnecting");
        retryTimer = setTimeout(connect, 400);
      });

      es.onerror = () => {
        es?.close();
        if (!closed) {
          setSseStatus("reconnecting");
          retryTimer = setTimeout(connect, 1500);
        }
      };
    }

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [fetchDashboard]);

  async function handleRequestSubscription(providerId: number) {
    setSubscribingId(providerId);
    setActionNotice(null);
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, amount: 999 }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setActionNotice(
          `Created PENDING subscription payment ${json.payment.orderReference} for Provider ${providerId}. Quota will reset only after a verified payment webhook.`
        );
        await fetchDashboard();
      } else {
        setActionNotice(json.error || "Failed to request subscription.");
      }
    } finally {
      setSubscribingId(null);
    }
  }

  const maxPage = data
    ? Math.max(...data.providers.map((p) => p.pagination.totalPages), 1)
    : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Provider Testing Dashboard
          </h1>
          <p className="text-sm text-slate-600">
            All 8 providers with live PostgreSQL quotas, allocations, and automatic
            zero-refresh updates.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              sseStatus === "live"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-700"
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${sseStatus === "live" ? "animate-pulse" : ""}`}
            />
            {sseStatus === "live"
              ? "Live • SSE Connected"
              : sseStatus === "connecting"
              ? "Connecting SSE..."
              : "Reconnecting SSE..."}
          </span>

          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </button>
        </div>
      </div>

      {data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase text-slate-500">Total Leads</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {data.summary.totalLeads}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase text-slate-500">
              Allocated Leads
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {data.summary.allocatedLeads}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase text-slate-500">
              Pending Allocation
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600">
              {data.summary.pendingLeads}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase text-slate-500">
              Failed Notifications
            </p>
            <p className="mt-1 text-2xl font-bold text-rose-600">
              {data.summary.failedNotifications}
            </p>
          </div>
        </div>
      )}

      {actionNotice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, mobile, city, description..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <select
            value={serviceId}
            onChange={(e) => {
              setServiceId(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="all">All Services</option>
            <option value="1">Service 1</option>
            <option value="2">Service 2</option>
            <option value="3">Service 3</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-slate-400" />
          <select
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="all">All 8 Providers</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => (
              <option key={id} value={String(id)}>
                Provider {id}
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto flex items-center gap-2 text-xs text-slate-600">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-slate-300 px-2.5 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
          >
            Prev
          </button>
          <span>
            Page <strong>{page}</strong> of <strong>{maxPage}</strong>
          </span>
          <button
            type="button"
            disabled={page >= maxPage}
            onClick={() => setPage((p) => Math.min(maxPage, p + 1))}
            className="rounded border border-slate-300 px-2.5 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          <span className="ml-2 text-sm text-slate-600">
            Loading providers from PostgreSQL...
          </span>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {data?.providers.map((provider) => (
            <section
              key={provider.id}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">{provider.name}</h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        provider.isActive
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {provider.isActive ? "Active" : "Inactive"}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      Sub: {provider.subscriptionStatus}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {provider.servicesOffered.map((svc) => (
                      <span
                        key={svc.id}
                        className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700"
                      >
                        {svc.name}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={subscribingId === provider.id}
                  onClick={() => handleRequestSubscription(provider.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <CreditCard className="h-3.5 w-3.5 text-indigo-600" />
                  {subscribingId === provider.id
                    ? "Creating..."
                    : "Request Subscription"}
                </button>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
                <div>
                  <p className="text-[11px] uppercase text-slate-500">Monthly Quota</p>
                  <p className="text-base font-bold text-slate-900">
                    {provider.monthlyQuota}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-500">Total Received</p>
                  <p className="text-base font-bold text-indigo-700">
                    {provider.totalLeadsReceived}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase text-slate-500">Remaining Quota</p>
                  <p
                    className={`text-base font-bold ${
                      provider.remainingQuota === 0
                        ? "text-rose-600"
                        : "text-emerald-600"
                    }`}
                  >
                    {provider.remainingQuota}
                  </p>
                </div>
              </div>

              {provider.latestPayment && (
                <p className="mt-2 text-xs text-slate-500">
                  Latest Payment: <code>{provider.latestPayment.orderReference}</code> (
                  <span className="font-medium">{provider.latestPayment.status}</span>)
                </p>
              )}

              <div className="mt-4 flex-1">
                <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold uppercase tracking-wide">
                    Received Leads ({provider.pagination.totalMatchingLeads})
                  </span>
                  <span>
                    Page {provider.pagination.page}/{provider.pagination.totalPages}
                  </span>
                </div>

                {provider.leads.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                    No matching leads received yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {provider.leads.map((lead) => (
                      <div
                        key={lead.assignmentId}
                        className="rounded-xl border border-slate-200 p-3 text-xs transition hover:border-slate-300"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-slate-900">
                            {lead.customerName}{" "}
                            <span className="font-normal text-slate-500">
                              • {lead.mobileNumber} • {lead.city}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {lead.serviceName}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {lead.assignmentRole}
                            </span>
                            {lead.notificationStatus === "SENT" ? (
                              <span
                                title="Notification sent"
                                className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Sent
                              </span>
                            ) : (
                              <span
                                title="Notification failed"
                                className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                {lead.notificationStatus}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1.5 text-slate-700">{lead.description}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Received: {new Date(lead.assignedAt).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
