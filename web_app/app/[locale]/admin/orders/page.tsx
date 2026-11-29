"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAdminApi } from "@/lib/admin/use-admin-api";
import { AdminApiError, type AdminOrderListView, type AdminOrderSortField, type AdminSortDirection } from "@/lib/api/admin";
import type { OrderStatus } from "@/lib/api/orders";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { SearchIcon, ChevronLeftIcon, ChevronRightIcon, FlagIcon } from "@/components/ui/icons";

const ALL_STATUSES: OrderStatus[] = ["DRAFT", "PLAN_READY", "CONFIRMED", "GENERATING", "GENERATED", "FAILED"];
const PAGE_SIZE = 20;

function formatDate(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function AdminOrdersPage() {
  const t = useTranslations("admin");
  const api = useAdminApi();

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statuses, setStatuses] = useState<OrderStatus[]>([]);
  const [channel, setChannel] = useState<"" | "web" | "whatsapp">("");
  const [flagged, setFlagged] = useState<"all" | "true" | "false">("all");
  const [sortBy, setSortBy] = useState<AdminOrderSortField>("updated_at");
  const [sortDir, setSortDir] = useState<AdminSortDirection>("desc");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminOrderListView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // No synchronous setState before the promise settles (see the overview
  // page for why) — safe to call directly from the effect below.
  const fetchOrders = () => {
    api
      .listOrders({
        page,
        page_size: PAGE_SIZE,
        search: search || undefined,
        status: statuses.length ? statuses : undefined,
        channel: channel || undefined,
        flagged: flagged === "all" ? undefined : flagged === "true",
        sort_by: sortBy,
        sort_dir: sortDir,
      })
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((caught) => setError(caught instanceof AdminApiError ? caught.kind : "unexpected"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, statuses, channel, flagged, sortBy, sortDir]);

  const retry = () => {
    setLoading(true);
    setError(null);
    fetchOrders();
  };

  function toggleStatus(status: OrderStatus) {
    setPage(1);
    setStatuses((prev) => (prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]));
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  const selectClass =
    "rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-sm text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
      <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t("orders.title")}</h1>

      <form onSubmit={submitSearch} className="mt-4 flex gap-2">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("orders.searchPlaceholder")}
            className="w-full rounded-lg border border-neutral-200 bg-white py-2 pl-8 pr-3 text-sm text-neutral-900 placeholder:text-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        </div>
        <Button type="submit" size="sm" variant="secondary">
          {t("orders.search")}
        </Button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {ALL_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => toggleStatus(status)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              statuses.includes(status)
                ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                : "border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
            }`}
          >
            {status}
          </button>
        ))}

        <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />

        <select
          value={channel}
          onChange={(e) => {
            setPage(1);
            setChannel(e.target.value as "" | "web" | "whatsapp");
          }}
          className={selectClass}
        >
          <option value="">{t("orders.filters.allChannels")}</option>
          <option value="web">web</option>
          <option value="whatsapp">whatsapp</option>
        </select>

        <select
          value={flagged}
          onChange={(e) => {
            setPage(1);
            setFlagged(e.target.value as "all" | "true" | "false");
          }}
          className={selectClass}
        >
          <option value="all">{t("orders.filters.all")}</option>
          <option value="true">{t("orders.filters.flaggedOnly")}</option>
          <option value="false">{t("orders.filters.notFlagged")}</option>
        </select>

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as AdminOrderSortField)} className={selectClass}>
          <option value="updated_at">{t("orders.filters.sort.updated_at")}</option>
          <option value="created_at">{t("orders.filters.sort.created_at")}</option>
          <option value="status">{t("orders.filters.sort.status")}</option>
          <option value="number">{t("orders.filters.sort.number")}</option>
        </select>

        <button
          type="button"
          onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
          className={selectClass}
          aria-label={t("orders.filters.sortDir")}
        >
          {sortDir === "asc" ? "↑" : "↓"}
        </button>
      </div>

      {loading && <p className="mt-6 text-sm text-neutral-500 dark:text-neutral-400">{t("common.loading")}</p>}
      {error && !loading && (
        <div className="mt-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          <span>{t("common.unavailable")}</span>
          <Button size="sm" variant="secondary" onClick={retry}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {data && !loading && (
        <>
          {data.items.length === 0 ? (
            <p className="mt-8 text-sm text-neutral-500 dark:text-neutral-400">{t("orders.empty")}</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.number")}</th>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.customer")}</th>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.product")}</th>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.status")}</th>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.channel")}</th>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.flags")}</th>
                    <th className="px-4 py-2.5 font-medium">{t("orders.table.updated")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {data.items.map((item) => (
                    <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900">
                      <td className="px-4 py-2.5">
                        <Link href={`/admin/orders/${item.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                          {item.number}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-neutral-900 dark:text-neutral-100">{item.customer.display_name}</div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400">{item.customer.email}</div>
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-2.5 text-neutral-700 dark:text-neutral-300">{item.title}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-2.5 text-neutral-500 dark:text-neutral-400">{item.channel}</td>
                      <td className="px-4 py-2.5">
                        {item.flagged ? (
                          <Badge tone="warning">
                            <FlagIcon className="h-3 w-3" />
                            {item.flag_count}
                          </Badge>
                        ) : (
                          <span className="text-neutral-300 dark:text-neutral-700">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-neutral-500 dark:text-neutral-400">
                        {formatDate(item.updated_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between text-sm text-neutral-500 dark:text-neutral-400">
            <span>{t("orders.pagination.totalResults", { total: data.pagination.total })}</span>
            <div className="flex items-center gap-3">
              <span>
                {t("orders.pagination.pageOf", { page: data.pagination.page, totalPages: Math.max(data.pagination.total_pages, 1) })}
              </span>
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(p - 1, 1))}>
                <ChevronLeftIcon className="h-4 w-4" />
                {t("orders.pagination.prev")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= data.pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("orders.pagination.next")}
                <ChevronRightIcon className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
