"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PharmacistNotificationsResponse } from "@/types/pharmacist";
import { formatDateTimeIN } from "@/lib/utils";

export function DeliveryNotificationsView({
  initialData,
}: {
  initialData: PharmacistNotificationsResponse;
}) {
  const [data, setData] = React.useState(initialData);
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const reload = React.useCallback(async (onlyUnread: boolean) => {
    const res = await fetch(`/api/delivery/notifications${onlyUnread ? "?unreadOnly=1" : ""}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const payload = (await res.json()) as PharmacistNotificationsResponse;
    setData(payload);
  }, []);

  const markRead = async (notificationId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/delivery/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      if (!res.ok) {
        toast.error("Unable to mark notification read.");
        return;
      }
      await reload(unreadOnly);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={!unreadOnly ? "default" : "outline"}
            onClick={() => {
              setUnreadOnly(false);
              void reload(false);
            }}
            className="min-h-[44px]"
          >
            All Alerts
          </Button>
          <Button
            size="sm"
            variant={unreadOnly ? "default" : "outline"}
            onClick={() => {
              setUnreadOnly(true);
              void reload(true);
            }}
            className="min-h-[44px]"
          >
            Unread ({data.unreadCount})
          </Button>
        </div>

        <Button
          size="sm"
          variant="outline"
          disabled={busy || data.unreadCount === 0}
          onClick={() => void markRead("ALL")}
          className="min-h-[44px]"
        >
          <CheckCheck className="mr-1.5 h-4 w-4" />
          Mark All Read
        </Button>
      </div>

      <section className="space-y-2.5 rounded-3xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        {data.notifications.length === 0 ? (
          <div className="p-8 text-center">
            <Bell className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm font-bold text-[#0F172A]">No delivery alerts</p>
            <p className="mt-1 text-xs text-slate-500">
              New assignments, pickup readiness, and settlement confirmations appear here.
            </p>
          </div>
        ) : (
          data.notifications.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4 text-xs ${
                n.isRead ? "border-[#DCE6F2] bg-[#F8FAFC]" : "border-[#2563EB]/30 bg-blue-50/50"
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      n.severity === "CRITICAL"
                        ? "danger"
                        : n.severity === "WARNING"
                          ? "rx"
                          : "sapphire"
                    }
                  >
                    {n.severity}
                  </Badge>
                  <strong className="text-sm text-[#0F172A]">{n.title}</strong>
                </div>
                <p className="mt-1 text-slate-600">{n.message}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  {formatDateTimeIN(n.createdAt, { dateStyle: "short", timeStyle: "medium" })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={n.href}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-[#DCE6F2] bg-white px-3 font-bold text-[#2563EB] hover:bg-slate-50"
                >
                  Open
                </Link>
                {!n.isRead && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void markRead(n.id)}
                    className="min-h-[40px]"
                  >
                    Mark Read
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
