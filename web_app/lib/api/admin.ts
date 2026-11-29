/**
 * Typed client for the operator-only admin dashboard API
 * (`backend/app/api/routes/admin.py`). Every call here requires the
 * signed-in session's user to have `role: "operator"` — the backend
 * enforces that; this module just surfaces a `forbidden` error kind when
 * it doesn't, so the UI can send a non-operator back to `/dashboard`
 * instead of showing a raw 403.
 *
 * GET-only: there is deliberately no mutating call in this client. CSRF
 * therefore never applies here (it only guards unsafe methods).
 */

import type { AnsweredView, AssetView, FormatChoice, Locale, OrderStatus } from "@/lib/api/orders";

export type AdminChannel = "web" | "whatsapp";

export type AdminCustomerView = {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
};

export type AdminOverviewView = {
  total_orders: number;
  pending_orders: number;
  confirmed_orders: number;
  generating_orders: number;
  generated_orders: number;
  failed_orders: number;
  flagged_orders: number;
  by_status: Record<string, number>;
  simulated_generation: boolean;
};

export type AdminOrderSummaryView = {
  id: string;
  number: string;
  title: string;
  status: OrderStatus;
  channel: AdminChannel;
  format: FormatChoice;
  customer: AdminCustomerView;
  flagged: boolean;
  flag_count: number;
  created_at: string;
  updated_at: string;
};

export type AdminPagination = { page: number; page_size: number; total: number; total_pages: number };

export type AdminOrderListView = { items: AdminOrderSummaryView[]; pagination: AdminPagination };

export type AdminShotPromptView = {
  index: number;
  role: string;
  template_id: string;
  prompt: string;
  negative_prompt: string;
  change_note: string | null;
  generates_video: boolean;
};

export type AdminPlanView = {
  revision: number;
  kind: "product" | "service";
  group: string | null;
  scenario: string | null;
  variant: string | null;
  category: string;
  product_description: string;
  group_answers: Record<string, string>;
  format: FormatChoice;
  aspect_ratio: string;
  deliverables: string[];
  operator_flags: string[];
  shots: AdminShotPromptView[];
};

export type AdminGenerationShotView = {
  shot_index: number;
  template_id: string;
  status: string;
  tries: number;
  error: string | null;
};

export type AdminGenerationView = {
  id: string;
  status: string;
  provider: string;
  simulated: boolean;
  plan_revision: number;
  shots: AdminGenerationShotView[];
  submitted_at: string;
  completed_at: string | null;
};

export type AdminEventView = { at: string; type: string; data: Record<string, unknown> };

export type AdminOrderDetailView = {
  id: string;
  number: string;
  title: string;
  channel: AdminChannel;
  locale: Locale;
  status: OrderStatus;
  format: FormatChoice;
  customer: AdminCustomerView;
  photos: AssetView[];
  logo: AssetView | null;
  answered: AnsweredView[];
  plan: AdminPlanView | null;
  generation: AdminGenerationView | null;
  flags: string[];
  order_line: string;
  confirmation_history: AdminEventView[];
  simulated_generation: boolean;
  created_at: string;
  updated_at: string;
};

export type AdminOrderSortField = "created_at" | "updated_at" | "status" | "number";
export type AdminSortDirection = "asc" | "desc";

export type AdminOrdersQuery = {
  page?: number;
  page_size?: number;
  search?: string;
  status?: OrderStatus[];
  channel?: AdminChannel;
  flagged?: boolean;
  sort_by?: AdminOrderSortField;
  sort_dir?: AdminSortDirection;
};

// ---- Errors ----------------------------------------------------------------------

export type AdminApiErrorKind = "unavailable" | "forbidden" | "unauthorized" | "not_found" | "unexpected";

export class AdminApiError extends Error {
  readonly kind: AdminApiErrorKind;
  readonly code: string | null;
  readonly status: number | null;

  constructor(kind: AdminApiErrorKind, options: { code?: string | null; status?: number | null; detail?: string } = {}) {
    super(options.detail ?? options.code ?? kind);
    this.name = "AdminApiError";
    this.kind = kind;
    this.code = options.code ?? null;
    this.status = options.status ?? null;
  }
}

function kindForStatus(status: number): AdminApiErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status >= 500) return "unavailable";
  return "unexpected";
}

function buildQuery(query: AdminOrdersQuery): string {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.page_size) params.set("page_size", String(query.page_size));
  if (query.search) params.set("search", query.search);
  if (query.channel) params.set("channel", query.channel);
  if (query.flagged !== undefined) params.set("flagged", String(query.flagged));
  if (query.sort_by) params.set("sort_by", query.sort_by);
  if (query.sort_dir) params.set("sort_dir", query.sort_dir);
  for (const status of query.status ?? []) params.append("status", status);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type AdminApi = ReturnType<typeof createAdminApi>;

export function createAdminApi(baseUrl: string, fetchImpl: FetchLike = fetch, timeoutMs = 20000) {
  const base = baseUrl.replace(/\/+$/, "");

  async function request<T>(path: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, { method: "GET", credentials: "include", signal: controller.signal });
    } catch (error) {
      throw new AdminApiError("unavailable", { detail: error instanceof Error ? error.message : "network error" });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      let body: { error_code?: string; detail?: string } = {};
      try {
        body = await response.json();
      } catch {
        // A non-JSON error body carries nothing usable.
      }
      throw new AdminApiError(kindForStatus(response.status), {
        code: body.error_code ?? null,
        status: response.status,
        detail: body.detail,
      });
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new AdminApiError("unavailable", { detail: "The backend returned an unreadable response." });
    }
  }

  return {
    baseUrl: base,
    assetUrl: (orderId: string, assetId: string) => `${base}/api/admin/orders/${orderId}/assets/${assetId}/content`,
    getOverview: () => request<AdminOverviewView>("/api/admin/overview"),
    listOrders: (query: AdminOrdersQuery = {}) => request<AdminOrderListView>(`/api/admin/orders${buildQuery(query)}`),
    getOrder: (orderId: string) => request<AdminOrderDetailView>(`/api/admin/orders/${orderId}`),
  };
}
