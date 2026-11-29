"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/lib/auth/auth-context";
import { Link, useRouter } from "@/i18n/navigation";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { Button } from "@/components/ui/Button";
import { MenuIcon, XIcon } from "@/components/ui/icons";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, isLoading, refresh } = useAuth();
  const t = useTranslations("admin");
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);

  // `user` can be stale: it was set once at login/page-load and an
  // operator promotion made later in the same session never updates it
  // on its own (see lib/auth/auth-context.tsx). Re-validate against the
  // backend every time this section is entered instead of trusting the
  // cached role, so a promotion takes effect without forcing a logout.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refresh();
      if (!cancelled) setCheckingRole(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isLoading && !checkingRole && !user) {
      router.replace("/login");
    }
  }, [isLoading, checkingRole, user, router]);

  if (isLoading || checkingRole || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-900 dark:border-neutral-700 dark:border-t-white" />
      </div>
    );
  }

  // Server-side enforcement (`require_operator`) is what actually protects
  // every admin API route; this is only a UX gate so a non-operator never
  // sees a half-loaded admin page before being sent back.
  if (user.role !== "operator") {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t("forbidden.title")}</h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("forbidden.body")}</p>
        <Link href="/dashboard">
          <Button variant="secondary" size="sm" className="mt-2">
            {t("forbidden.backLink")}
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden">
      <div className="hidden w-64 shrink-0 md:block">
        <AdminSidebar />
      </div>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative h-full w-72 max-w-[80vw]">
            <AdminSidebar />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-neutral-200 px-4 py-3 md:hidden dark:border-neutral-800">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="rounded-lg p-1.5 text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            {mobileNavOpen ? <XIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
          <span className="text-sm font-semibold">Blinkora Studio — Admin</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
