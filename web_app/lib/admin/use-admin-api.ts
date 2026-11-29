"use client";

import { useMemo } from "react";
import { createAdminApi } from "@/lib/api/admin";
import { getOrderApiUrl } from "@/lib/api/orders";

const DEFAULT_API_URL = "http://localhost:8000";

/** Same backend base URL as the order/auth clients — one `NEXT_PUBLIC_CHAT_API_URL`. */
export function useAdminApi() {
  const apiUrl = getOrderApiUrl() ?? DEFAULT_API_URL;
  return useMemo(() => createAdminApi(apiUrl), [apiUrl]);
}
