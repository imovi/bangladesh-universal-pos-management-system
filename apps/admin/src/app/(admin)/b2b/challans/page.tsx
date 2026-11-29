"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useModules } from "@/lib/auth-context";
import { useTranslation } from "@/i18n/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Truck,
  Search,
  Printer,
  Check,
  XCircle,
  AlertCircle,
  CheckCircle2,
  Calendar,
} from "lucide-react";

interface ChallanListItem {
  id: string;
  challanNumber: string;
  saleId: string;
  sale?: {
    id: string;
    invoiceNumber: string;
    customer?: {
      id: string;
      name: string;
      businessName?: string | null;
      phone: string;
    } | null;
  };
  deliveryAddress?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  status: "issued" | "delivered" | "cancelled";
  createdAt: string;
}

export default function ChallansListPage() {
  const router = useRouter();
  const { apiFetch, hasPermission } = useAuth();
  const { activeModules, isModuleActive } = useModules();
  const { strings } = useTranslation();

  useEffect(() => {
    if (activeModules.length > 0 && !isModuleActive("b2b_wholesale")) {
      router.replace("/dashboard");
    }
  }, [activeModules, isModuleActive, router]);

  const [challans, setChallans] = useState<ChallanListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchChallans = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const queryParams = new URLSearchParams();
      if (statusFilter !== "ALL") queryParams.set("status", statusFilter);

      const res = await apiFetch(`/challans?${queryParams.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setChallans(Array.isArray(json.data) ? json.data : []);
      } else {
        const err = await res.json().catch(() => null);
        setErrorMessage(err?.error?.message || "চালান তালিকা লোড করা যায়নি");
      }
    } catch {
      setErrorMessage("নেটওয়ার্ক ত্রুটি");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, statusFilter]);

  useEffect(() => {
    fetchChallans();
  }, [fetchChallans]);

  const handleStatusTransition = async (id: string, action: "deliver" | "cancel") => {
    try {
      const res = await apiFetch(`/challans/${id}/${action}`, { method: "POST" });
      if (res.ok) {
        fetchChallans();
      } else {
        const err = await res.json().catch(() => null);
        alert(err?.error?.message || "পদক্ষেপ ব্যর্থ হয়েছে");
      }
    } catch {
      alert("নেটওয়ার্ক ত্রুটি");
    }
  };

  const filteredChallans = challans.filter((c) => {
    const q = search.toLowerCase();
    return (
      c.challanNumber.toLowerCase().includes(q) ||
      (c.sale?.invoiceNumber || "").toLowerCase().includes(q) ||
      (c.sale?.customer?.name || "").toLowerCase().includes(q) ||
      (c.sale?.customer?.businessName || "").toLowerCase().includes(q)
    );
  });

  const getStatusBadge = (status: ChallanListItem["status"]) => {
    switch (status) {
      case "delivered":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">সরবরাহ সম্পন্ন (Delivered)</span>;
      case "cancelled":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-destructive/10 text-destructive border border-destructive/20">বাতিল (Cancelled)</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-600 border border-blue-500/20">পথে রয়েছে (Issued)</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Truck className="h-6 w-6 text-primary" />
            ডেলিভারি চালান (Delivery Challans)
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            বিক্রিত পণ্যের ডেলিভারি চালান ব্যবস্থাপনা, মাল খালাস ট্র্যাকিং ও প্রিন্ট
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 max-w-sm w-full">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="চালান নং, ইনভয়েস বা গ্রাহক খুঁজুন..."
            className="pl-9 h-9 text-sm"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {["ALL", "issued", "delivered", "cancelled"].map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "default" : "outline"}
              className="text-xs h-8"
              onClick={() => setStatusFilter(st)}
            >
              {st === "ALL" ? "সকল চালান" : getStatusBadge(st as any)}
            </Button>
          ))}
        </div>
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Challans Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden" data-testid="challans-table">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="font-semibold text-xs text-foreground">চালান নং</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">বিক্রি ইনভয়েস</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">গ্রাহক / প্রতিষ্ঠান</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">তারিখ</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">পরিবহন</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-center">অবস্থা</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-right">পদক্ষেপ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-muted-foreground text-sm">
                  চালান লোড হচ্ছে...
                </TableCell>
              </TableRow>
            ) : filteredChallans.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-muted-foreground text-sm">
                  কোনো চালান পাওয়া যায়নি
                </TableCell>
              </TableRow>
            ) : (
              filteredChallans.map((c) => (
                <TableRow key={c.id} className="hover:bg-muted/30" data-testid="challan-row">
                  <TableCell className="font-mono text-xs font-semibold text-foreground">
                    {c.challanNumber}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-primary">
                    <Link href={`/sales/${c.saleId}`} className="hover:underline">
                      {c.sale?.invoiceNumber || "—"}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">
                    <div className="font-medium text-foreground">
                      {c.sale?.customer?.businessName || c.sale?.customer?.name || "—"}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground font-mono">
                    {new Date(c.createdAt).toLocaleDateString("bn-BD")}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {c.vehicleNumber ? `গাড়ি: ${c.vehicleNumber}` : "—"}
                  </TableCell>
                  <TableCell className="text-center">
                    {getStatusBadge(c.status)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link href={`/b2b/challans/${c.id}/print`} data-testid="print-challan-link">
                        <Button size="sm" variant="outline" className="h-8 px-2 text-xs gap-1">
                          <Printer className="h-3.5 w-3.5" />
                          প্রিন্ট (A4)
                        </Button>
                      </Link>

                      {hasPermission("challan.manage") && c.status === "issued" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            data-testid="mark-delivered-btn"
                            className="h-8 px-2 text-xs gap-1 text-emerald-600 dark:text-emerald-400"
                            onClick={() => handleStatusTransition(c.id, "deliver")}
                          >
                            <Check className="h-3.5 w-3.5" />
                            পৌঁছেছে
                          </Button>

                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                            onClick={() => handleStatusTransition(c.id, "cancel")}
                            title="বাতিল করুন"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
