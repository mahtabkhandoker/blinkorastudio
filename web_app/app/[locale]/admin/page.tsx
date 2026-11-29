"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAdminApi } from "@/lib/admin/use-admin-api";
import { AdminApiError, type AdminOverviewView } from "@/lib/api/admin";
import { StatCard } from "@/components/admin/StatCard";
import { Button } from "@/components/ui/Button";

export default function AdminOverviewPage() {
  const t = useTranslations("admin");
  const api = useAdminApi();
  const [data, setData] = useState<AdminOverviewView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // No synchronous setState before the promise settles — everything here
  // runs as a microtask callback, so calling this from the effect below
  // never triggers a synchronous render-during-effect.
  const fetchOverview = () => {
    api
      .getOverview()
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((caught) => setError(caught instanceof AdminApiError ? caught.kind : "unexpected"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const retry = () => {
    setLoading(true);
    setError(null);
    fetchOverview();
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-8">
      <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t("overview.title")}</h1>
      <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">{t("overview.subtitle")}</p>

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
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <StatCard label={t("overview.totalOrders")} value={data.total_orders} />
            <StatCard label={t("overview.pendingOrders")} value={data.pending_orders} tone="info" />
            <StatCard label={t("overview.confirmedOrders")} value={data.confirmed_orders} tone="info" />
            <StatCard label={t("overview.generatingOrders")} value={data.generating_orders} tone="warning" />
            <StatCard label={t("overview.generatedOrders")} value={data.generated_orders} tone="success" />
            <StatCard label={t("overview.failedOrders")} value={data.failed_orders} tone="danger" />
            <StatCard label={t("overview.flaggedOrders")} value={data.flagged_orders} tone="warning" />
          </div>

          {data.simulated_generation && (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
              {t("overview.simulatedNotice")}
            </div>
          )}
        </>
      )}
    </div>
  );
}
