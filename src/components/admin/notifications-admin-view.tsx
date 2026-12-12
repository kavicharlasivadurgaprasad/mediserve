"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Bell, Check, CheckCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PharmacistNotificationsResponse } from "@/types/pharmacist";

export function AdminNotificationsClient({
  initialData,
}: {
  initialData: PharmacistNotificationsResponse;
}) {
  const [data, setData] = React.useState<PharmacistNotificationsResponse>(initialData);
  const [unreadOnly, setUnreadOnly] = React.useState(false);

  const reload = async (filterUnread?: boolean) => {
    const flag = filterUnread ?? unreadOnly;
    const res = await fetch(`/api/admin/notifications${flag ? "?unreadOnly=1" : ""}`, {
      cache: "no-store",
    });
    if (res.ok) setData(await res.json());
  };

  const markRead = async (notificationId: string) => {
    const res = await fetch("/api/admin/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId }),
    });
    if (!res.ok) return;
    if (notificationId === "ALL") toast.success("All admin notifications marked as read");
    await reload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCE6F2] bg-white p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setUnreadOnly(false);
              void reload(false);
            }}
            className={cn(
              "min-h-[40px] rounded-xl px-4 text-xs font-semibold",
              !unreadOnly ? "bg-[#2563EB] text-white" : "bg-[#F8FAFC] text-slate-700"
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
              "min-h-[40px] rounded-xl px-4 text-xs font-semibold",
              unreadOnly ? "bg-[#2563EB] text-white" : "bg-[#F8FAFC] text-slate-700"
            )}
          >
            Unread ({data.unreadCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={data.unreadCount === 0}
            onClick={() => void markRead("ALL")}
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>

      {data.notifications.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center text-xs text-slate-500">
          <Bell className="mx-auto mb-2 h-8 w-8 text-[#2563EB]" />
          No operational notifications match this filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {data.notifications.map((n) => (
            <div
              key={n.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-4 text-xs sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-[#0F172A]">{n.title}</p>
                  <Badge variant={n.severity === "CRITICAL" ? "danger" : "sapphire"}>
                    {n.type}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-600">{n.message}</p>
              </div>
              <div className="flex items-center gap-2">
                {!n.isRead && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void markRead(n.id)}
                  >
                    <Check className="h-3.5 w-3.5" /> Read
                  </Button>
                )}
                <Link
                  href={n.href}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#2563EB] px-3.5 font-semibold text-white"
                >
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
