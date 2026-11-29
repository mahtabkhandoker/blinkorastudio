type Tone = "neutral" | "warning" | "danger" | "success" | "info";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "text-neutral-900 dark:text-neutral-100",
  success: "text-emerald-700 dark:text-emerald-400",
  warning: "text-amber-700 dark:text-amber-400",
  danger: "text-red-700 dark:text-red-400",
  info: "text-blue-700 dark:text-blue-400",
};

export function StatCard({ label, value, tone = "neutral" }: { label: string; value: number | string; tone?: Tone }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{label}</p>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${TONE_CLASSES[tone]}`}>{value}</p>
    </div>
  );
}
