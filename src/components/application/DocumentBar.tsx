"use client";

import { useId, useRef } from "react";
import { FileText, RefreshCw, Trash2, UploadCloud } from "lucide-react";

import { StatusChip, type DocumentState } from "@/components/application/StatusChip";

export type RequiredDocument = {
  key: string;
  label: string;
  accepted_types: string[];
  max_size_bytes: number;
  required: boolean;
  sort_order: number;
};

export type UploadedDocument = {
  id: string;
  doc_key: string;
  original_name: string | null;
  status: string;
  reviewer_comment: string | null;
};

export type DocumentBarModel = {
  config: RequiredDocument;
  document: UploadedDocument | null;
  state: DocumentState;
  progress: number;
  error: string | null;
  previewUrl: string | null;
};

function humanSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(0)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function DocumentBar({
  model,
  onUpload,
  onRetry,
  onRemove,
}: {
  model: DocumentBarModel;
  onUpload: (file: File) => void;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { config, document, state, progress, error, previewUrl } = model;
  const canReplace = state !== "uploading" && state !== "verified";
  const acceptedTypes = config.accepted_types.join(",");

  function chooseFile(file: File | undefined) {
    if (!file) return;
    onUpload(file);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <article
      className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        chooseFile(event.dataTransfer.files[0]);
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-primary">
            {previewUrl ? (
              // The signed URL is short-lived and the view has already been audited.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt={`Preview of ${config.label}`} className="size-11 rounded-xl object-cover" />
            ) : <FileText aria-hidden="true" className="size-5" />}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold">{config.label} {!config.required && <span className="font-normal text-muted-foreground">(Optional)</span>}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {config.accepted_types.map((type) => type.replace("application/", "").replace("image/", "").toUpperCase()).join(", ")} · Up to {humanSize(config.max_size_bytes)}
            </p>
            {document?.original_name && <p className="mt-2 truncate text-sm text-muted-foreground">{document.original_name}</p>}
            {document?.reviewer_comment && (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-100">
                Reviewer: {document.reviewer_comment}
              </p>
            )}
          </div>
        </div>
        <StatusChip state={state} className="self-start" />
      </div>

      {state === "uploading" && (
        <div className="mt-4" aria-label={`${config.label} upload progress`}>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-right text-xs text-muted-foreground">{progress}%</p>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-100">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={acceptedTypes}
          className="sr-only"
          aria-label={`Choose ${config.label}`}
          onChange={(event) => chooseFile(event.currentTarget.files?.[0])}
        />
        {canReplace && (
          <label
            htmlFor={inputId}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 focus-within:outline-2 focus-within:outline-ring"
          >
            <UploadCloud aria-hidden="true" className="size-4" />
            {state === "failed" ? "Choose another file" : document ? "Replace" : "Browse or drop file"}
          </label>
        )}
        {state === "failed" && (
          <button type="button" onClick={onRetry} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">
            <RefreshCw aria-hidden="true" className="size-4" /> Retry
          </button>
        )}
        {document && state !== "verified" && (
          <button type="button" onClick={onRemove} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10">
            <Trash2 aria-hidden="true" className="size-4" /> Remove
          </button>
        )}
      </div>
    </article>
  );
}

export function DocumentChecklist({
  rows,
  onUpload,
  onRetry,
  onRemove,
}: {
  rows: DocumentBarModel[];
  onUpload: (key: string, file: File) => void;
  onRetry: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  return (
    <div className="grid gap-3">
      {rows.map((row) => (
        <DocumentBar
          key={row.config.key}
          model={row}
          onUpload={(file) => onUpload(row.config.key, file)}
          onRetry={() => onRetry(row.config.key)}
          onRemove={() => onRemove(row.config.key)}
        />
      ))}
    </div>
  );
}
