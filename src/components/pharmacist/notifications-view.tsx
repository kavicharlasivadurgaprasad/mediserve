"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Bell, Check, CheckCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PharmacistNotificationsResponse } from "@/types/pharmacist";

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function NotificationsViewClient({
  initialData,
}: {
  initialData: PharmacistNotificationsResponse;
}) {
  const [data, setData] = React.useState<PharmacistNotificationsResponse>(initialData);
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const reload = React.useCallback(
    async (filterUnread?: boolean) => {
      setLoading(true);
      try {
        const useUnread = filterUnread ?? unreadOnly;
        const res = await fetch(
          `/api/pharmacist/notifications${useUnread ? "?unreadOnly=1" : ""}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as PharmacistNotificationsResponse;
        setData(json);
      } finally {
        setLoading(false);
      }
    },
    [unreadOnly]
  );

  const markRead = async (notificationId: string) => {
    try {
      const res = await fetch("/api/pharmacist/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      if (!res.ok) {
        toast.error("Unable to update notification state");
        return;
      }
      await reload();
      if (notificationId === "ALL") {
        toast.success("All pharmacist notifications marked as read");
      }
    } catch {
      toast.error("Network error updating notification");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setUnreadOnly(false);
              void reload(false);
            }}
            className={cn(
              "min-h-[40px] cursor-pointer rounded-xl px-4 text-xs font-semibold",
              !unreadOnly
                ? "bg-[#2563EB] text-white"
                : "bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF4F8]"
            )}
          >
            All Events
          </button>
          <button
            type="button"
            onClick={() => {
              setUnreadOnly(true);
              void reload(true);
            }}
            className={cn(
              "inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-semibold",
              unreadOnly
                ? "bg-[#2563EB] text-white"
                : "bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF4F8]"
            )}
          >
            <span>Unread</span>
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] tabular-nums">
              {data.unreadCount}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={data.unreadCount === 0}
            onClick={() => void markRead("ALL")}
            data-testid="mark-all-notifications-read-btn"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>Mark All Read</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {data.notifications.length === 0 ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center">
          <Bell className="h-9 w-9 text-[#2563EB]" />
          <p className="font-display mt-3 text-base font-bold text-[#0F172A]">
            No operational notifications
          </p>
          <p className="mt-1 text-xs text-slate-500">
            All clinical queues, stock levels, and fulfillment alerts are caught up.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.notifications.map((n) => (
            <div
              key={n.id}
              data-testid={`notification-row-${n.id}`}
              className={cn(
                "flex flex-col justify-between gap-3 rounded-2xl border p-4 shadow-2xs transition-colors sm:flex-row sm:items-center",
                n.isRead
                  ? "border-[#DCE6F2] bg-white/75"
                  : "border-[#2563EB]/40 bg-white ring-1 ring-[#2563EB]/10"
              )}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.isRead && (
                    <span className="h-2 w-2 rounded-full bg-[#2563EB]" aria-label="Unread" />
                  )}
                  <p className="text-sm font-bold text-[#0F172A]">{n.title}</p>
                  <Badge
                    variant={
                      n.severity === "CRITICAL"
                        ? "danger"
                        : n.severity === "WARNING"
                          ? "rx"
                          : "sapphire"
                    }
                  >
                    {n.type.replace(/_/g, " ")}
                  </Badge>
                  <span className="text-[11px] text-slate-400">{formatTime(n.createdAt)}</span>
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {!n.isRead && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void markRead(n.id)}
                    data-testid={`mark-read-${n.id}`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Mark Read</span>
                  </Button>
                )}
                <Link
                  href={n.href}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#2563EB] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <span>Inspect</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
