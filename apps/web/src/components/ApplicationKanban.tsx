"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { STATUS_LABELS, type AppStatus, type StoredApplication } from "@/lib/applications";

const COLUMNS: AppStatus[] = ["applied", "screening", "interview", "offer", "rejected", "ghosted"];

const DOT: Record<AppStatus, string> = {
  applied: "bg-blue-500",
  screening: "bg-amber-500",
  interview: "bg-purple-500",
  offer: "bg-emerald-500",
  rejected: "bg-rose-500",
  ghosted: "bg-gray-400",
  ignored: "bg-orange-400",
};

function daysSince(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return "";
  if (days === 0) return "hoy";
  if (days === 1) return "hace 1 día";
  return `hace ${days} días`;
}

// Drag a card to another column to change its status. Each card also has a
// status select, so the board works without a mouse and on touch screens.
export function ApplicationKanban({
  apps,
  onStatus,
}: {
  apps: StoredApplication[];
  onStatus: (id: string, status: AppStatus) => void;
}) {
  const [over, setOver] = useState<AppStatus | null>(null);

  return (
    <div className="flex gap-3 overflow-x-auto pb-3 -mx-4 px-4 lg:mx-0 lg:px-0">
      {COLUMNS.map((status) => {
        const column = apps.filter((app) => app.status === status);
        return (
          <section
            key={status}
            aria-label={STATUS_LABELS[status]}
            className={`w-64 shrink-0 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-100/60 dark:bg-gray-900/60 p-2 transition-shadow ${
              over === status ? "ring-2 ring-primary-500" : ""
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(status);
            }}
            onDragLeave={() => setOver((current) => (current === status ? null : current))}
            onDrop={(event) => {
              event.preventDefault();
              setOver(null);
              const id = event.dataTransfer.getData("text/plain");
              if (id) onStatus(id, status);
            }}
          >
            <header className="flex items-center gap-2 px-2 py-1.5">
              <span className={`size-2 rounded-full ${DOT[status]}`} />
              <h3 className="text-sm font-medium text-gray-800 dark:text-gray-200">{STATUS_LABELS[status]}</h3>
              <span className="ml-auto text-xs tabular-nums text-gray-500">{column.length}</span>
            </header>

            <div className="space-y-2 max-h-[calc(100vh-18rem)] overflow-y-auto pr-0.5">
              {column.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-gray-400">Arrastrá una postulación acá</p>
              ) : (
                column.map((app) => (
                  <article
                    key={app.id}
                    draggable
                    onDragStart={(event) => {
                      if (event.target instanceof Element && event.target.closest("[data-no-drag]")) {
                        event.preventDefault();
                        return;
                      }
                      event.dataTransfer.setData("text/plain", app.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    className="cursor-grab active:cursor-grabbing rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 shadow-sm"
                  >
                    <Link href={`/postulaciones/${app.id}`} className="block">
                      <p className="text-sm font-medium leading-snug text-gray-900 dark:text-gray-100 hover:text-primary-700">
                        {app.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">{app.company}</p>
                    </Link>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-gray-400">{daysSince(app.appliedAt)}</span>
                      <div data-no-drag className="flex items-center gap-1">
                        {app.applyUrl && (
                          <a
                            href={app.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Abrir la oferta"
                            className="p-1 text-gray-400 hover:text-primary-700"
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                        <select
                          value={app.status}
                          onChange={(event) => onStatus(app.id, event.target.value as AppStatus)}
                          aria-label="Cambiar estado"
                          className="rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-1.5 py-1 text-[11px] text-gray-700 dark:text-gray-300 outline-none focus:border-primary-400"
                        >
                          {[...COLUMNS, "ignored" as AppStatus].map((value) => (
                            <option key={value} value={value}>
                              {STATUS_LABELS[value]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
