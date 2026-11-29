"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAdminApi } from "@/lib/admin/use-admin-api";
import { AdminApiError, type AdminOrderDetailView } from "@/lib/api/admin";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { ChevronLeftIcon, FlagIcon } from "@/components/ui/icons";

function formatDate(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function AdminOrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const t = useTranslations("admin");
  const api = useAdminApi();

  const [order, setOrder] = useState<AdminOrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // No synchronous setState before the promise settles (see the overview
  // page for why) — safe to call directly from the effect below.
  const fetchOrder = () => {
    api
      .getOrder(orderId)
      .then((result) => {
        setOrder(result);
        setError(null);
      })
      .catch((caught) => setError(caught instanceof AdminApiError ? caught.kind : "unexpected"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const retry = () => {
    setLoading(true);
    setError(null);
    fetchOrder();
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 md:px-8">
      <Link href="/admin/orders" className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100">
        <ChevronLeftIcon className="h-4 w-4" />
        {t("detail.backToOrders")}
      </Link>

      {loading && <p className="mt-6 text-sm text-neutral-500 dark:text-neutral-400">{t("common.loading")}</p>}

      {error && !loading && (
        <div className="mt-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          <span>{error === "not_found" ? t("common.notFound") : t("common.unavailable")}</span>
          {error !== "not_found" && (
            <Button size="sm" variant="secondary" onClick={retry}>
              {t("common.retry")}
            </Button>
          )}
        </div>
      )}

      {order && !loading && (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{order.number}</h1>
            <StatusBadge status={order.status} />
            {order.simulated_generation && <Badge tone="warning">{t("common.simulatedBadge")}</Badge>}
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">{order.title}</p>

          <Section title={t("detail.customer")}>
            <p className="text-sm text-neutral-900 dark:text-neutral-100">{order.customer.display_name}</p>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">{order.customer.email}</p>
            <p className="mt-1 text-xs text-neutral-400 dark:text-neutral-500">
              {t("detail.memberSince", { date: formatDate(order.customer.created_at) })}
            </p>
          </Section>

          <Section title={t("detail.orderMeta")}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-neutral-500 dark:text-neutral-400">{t("detail.channel")}</dt>
                <dd className="text-neutral-900 dark:text-neutral-100">{order.channel}</dd>
              </div>
              <div>
                <dt className="text-xs text-neutral-500 dark:text-neutral-400">{t("detail.format")}</dt>
                <dd className="text-neutral-900 dark:text-neutral-100">{order.format}</dd>
              </div>
              <div>
                <dt className="text-xs text-neutral-500 dark:text-neutral-400">{t("detail.locale")}</dt>
                <dd className="text-neutral-900 dark:text-neutral-100">{order.locale}</dd>
              </div>
              <div>
                <dt className="text-xs text-neutral-500 dark:text-neutral-400">{t("detail.updated")}</dt>
                <dd className="text-neutral-900 dark:text-neutral-100">{formatDate(order.updated_at)}</dd>
              </div>
            </dl>
          </Section>

          <Section title={`${t("detail.flags")} (${order.flags.length})`}>
            {order.flags.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("detail.noFlags")}</p>
            ) : (
              <ul className="space-y-1.5">
                {order.flags.map((flag, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                    <FlagIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {flag}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={t("detail.assets")}>
            {order.photos.length === 0 && !order.logo ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("detail.noAssets")}</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {order.photos.map((asset) => (
                  <figure key={asset.id} className="w-28">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${api.baseUrl}${asset.content_path}`}
                      alt={asset.filename}
                      className="h-28 w-28 rounded-lg border border-neutral-200 object-cover dark:border-neutral-700"
                    />
                    {asset.status === "WARNING" && (
                      <Badge tone="warning">{asset.warning_code}</Badge>
                    )}
                  </figure>
                ))}
                {order.logo && (
                  <figure className="w-28">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${api.baseUrl}${order.logo.content_path}`}
                      alt={order.logo.filename}
                      className="h-28 w-28 rounded-lg border border-neutral-200 object-contain bg-white dark:border-neutral-700"
                    />
                    <figcaption className="mt-1 text-center text-xs text-neutral-500 dark:text-neutral-400">
                      {t("detail.logo")}
                    </figcaption>
                  </figure>
                )}
              </div>
            )}
          </Section>

          <Section title={t("detail.answers")}>
            {order.answered.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("detail.noAnswers")}</p>
            ) : (
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {order.answered.map((a) => (
                  <div key={a.code} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-800/60">
                    <dt className="text-xs text-neutral-500 dark:text-neutral-400">
                      {a.code} · {a.question.text}
                    </dt>
                    <dd className="text-sm text-neutral-900 dark:text-neutral-100">{a.display}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Section>

          <Section title={t("detail.plan")}>
            {order.plan === null ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("detail.noPlan")}</p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
                  {t("detail.internalNotice")}
                </div>
                {order.plan.operator_flags.length > 0 && (
                  <ul className="space-y-1">
                    {order.plan.operator_flags.map((f, i) => (
                      <li key={i} className="text-sm text-amber-800 dark:text-amber-300">
                        ⚑ {f}
                      </li>
                    ))}
                  </ul>
                )}
                {order.plan.shots.map((shot) => (
                  <div key={shot.index} className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-700">
                    <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {t("detail.shot", { n: shot.index })} — {shot.template_id} ({shot.role})
                      {!shot.generates_video && (
                        <span className="ml-2 text-xs font-normal text-neutral-500 dark:text-neutral-400">(no generation)</span>
                      )}
                    </p>
                    {shot.generates_video && (
                      <>
                        <p className="mt-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">{t("detail.prompt")}</p>
                        <p className="font-mono text-xs text-neutral-700 dark:text-neutral-300">{shot.prompt}</p>
                        <p className="mt-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">{t("detail.negativePrompt")}</p>
                        <p className="font-mono text-xs text-neutral-700 dark:text-neutral-300">{shot.negative_prompt}</p>
                      </>
                    )}
                    {shot.change_note && (
                      <p className="mt-1.5 text-xs text-indigo-700 dark:text-indigo-300">
                        {t("detail.changeNote")}: {shot.change_note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title={t("detail.generation")}>
            {order.generation === null ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("detail.noGeneration")}</p>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={order.status} />
                  <Badge tone={order.generation.simulated ? "warning" : "success"}>
                    {order.generation.simulated ? t("common.simulatedBadge") : t("common.realBadge")}
                  </Badge>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t("detail.provider")}: {order.generation.provider}
                  </span>
                </div>
                <ul className="space-y-1">
                  {order.generation.shots.map((s) => (
                    <li key={s.shot_index} className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                      <span className="font-mono">{s.template_id}</span>
                      <span>{s.status}</span>
                      <span>tries: {s.tries}</span>
                      {s.error && <span className="text-red-600 dark:text-red-400">{s.error}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>

          <Section title={t("detail.history")}>
            {order.confirmation_history.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("detail.noHistory")}</p>
            ) : (
              <ol className="space-y-2 border-l border-neutral-200 pl-4 dark:border-neutral-700">
                {order.confirmation_history.map((e, i) => (
                  <li key={i} className="text-sm">
                    <span className="font-medium text-neutral-900 dark:text-neutral-100">{e.type}</span>
                    <span className="ml-2 text-xs text-neutral-500 dark:text-neutral-400">{formatDate(e.at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title={t("detail.orderLine")}>
            <p className="break-all font-mono text-xs text-neutral-600 dark:text-neutral-400">{order.order_line}</p>
          </Section>
        </div>
      )}
    </div>
  );
}
