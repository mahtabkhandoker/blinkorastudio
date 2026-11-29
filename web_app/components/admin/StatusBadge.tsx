import { Badge } from "@/components/ui/Badge";
import type { OrderStatus } from "@/lib/api/orders";

const TONE: Record<OrderStatus, "neutral" | "info" | "warning" | "success" | "danger"> = {
  DRAFT: "neutral",
  PLAN_READY: "info",
  CONFIRMED: "info",
  GENERATING: "warning",
  GENERATED: "success",
  FAILED: "danger",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={TONE[status]}>{status}</Badge>;
}
