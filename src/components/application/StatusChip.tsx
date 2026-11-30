import { cn } from "@/lib/utils";

export type DocumentState = "idle" | "uploading" | "uploaded" | "failed" | "verified" | "rejected" | "needs_reupload";

const stateLabels: Record<DocumentState, string> = {
  idle: "Not started",
  uploading: "Uploading",
  uploaded: "Awaiting verification",
  failed: "Upload failed",
  verified: "Verified",
  rejected: "Rejected",
  needs_reupload: "Needs re-upload",
};

const stateStyles: Record<DocumentState, string> = {
  idle: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  uploading: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  uploaded: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  failed: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  verified: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  rejected: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  needs_reupload: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
};

export function StatusChip({ state, className }: { state: DocumentState; className?: string }) {
  return (
    <span className={cn("inline-flex min-h-7 items-center rounded-full px-3 text-xs font-semibold", stateStyles[state], className)}>
      {stateLabels[state]}
    </span>
  );
}
