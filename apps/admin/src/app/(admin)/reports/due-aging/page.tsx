"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/i18n/context";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { formatMoney } from "@/lib/utils";
import Link from "next/link";
import {
  DollarSign,
  Download,
  Clock,
  Users,
  RefreshCw,
  Building,
  FileText,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface DueAgingCustomerBucket {
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerType: string;
  businessName: string | null;
  branchName: string;
  totalDueMinor: number;
  bucket0to30Minor: number;
  bucket31to60Minor: number;
  bucket61to90Minor: number;
  bucketOver90Minor: number;
  oldestDueDate: string | null;
  unpaidInvoicesCount: number;
}

interface DueAgingReportData {
  summary: {
    totalDueMinor: number;
    bucket0to30Minor: number;
    bucket31to60Minor: number;
    bucket61to90Minor: number;
    bucketOver90Minor: number;
    customerCount: number;
    invoiceCount: number;
  };
  customers: DueAgingCustomerBucket[];
}

export default function DueAgingReportPage() {
  const { currentBranch, user, apiFetch } = useAuth();
  const branches = user?.branches || [];
  const { locale } = useTranslation();
  const isBn = locale === "bn";

  const [selectedBranchId, setSelectedBranchId] = useState<string>(currentBranch?.id || "");
  const [downloadingCsv, setDownloadingCsv] = useState(false);

  const { data, isLoading, refetch, isRefetching } = useQuery<DueAgingReportData>({
    queryKey: ["b2b-due-aging-report", selectedBranchId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (selectedBranchId) params.set("branchId", selectedBranchId);

      const res = await apiFetch(`/reports/due-aging?${params.toString()}`);
      if (!res.ok) {
        return {
          summary: {
            totalDueMinor: 0,
            bucket0to30Minor: 0,
            bucket31to60Minor: 0,
            bucket61to90Minor: 0,
            bucketOver90Minor: 0,
            customerCount: 0,
            invoiceCount: 0,
          },
          customers: [],
        };
      }
      const json = await res.json();
      return json.data || json;
    },
  });

  const handleExportCsv = async () => {
    try {
      setDownloadingCsv(true);
      const params = new URLSearchParams();
      if (selectedBranchId) params.set("branchId", selectedBranchId);
      params.set("format", "csv");

      const res = await apiFetch(`/reports/due-aging?${params.toString()}`);
      if (!res.ok) return;

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `due-aging-report-${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to export CSV", err);
    } finally {
      setDownloadingCsv(false);
    }
  };

  const summary = data?.summary || {
    totalDueMinor: 0,
    bucket0to30Minor: 0,
    bucket31to60Minor: 0,
    bucket61to90Minor: 0,
    bucketOver90Minor: 0,
    customerCount: 0,
    invoiceCount: 0,
  };

  const customers = data?.customers || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isBn ? "বকেয়া বয়স বিশ্লেষণ (Due Aging)" : "Due Aging Report"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isBn
              ? "নির্ধারিত তারিখ (Due Date) অনুযায়ী গ্রাহকভিত্তিক বকেয়ার মেয়াদ ও বিশ্লেষণ"
              : "Customer due aging analysis grouped by days past invoice due date"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {branches.length > 1 && (
            <div className="flex items-center gap-2">
              <Building className="h-4 w-4 text-muted-foreground" />
              <select
                className="h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
              >
                <option value="">{isBn ? "সকল শাখা" : "All Branches"}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isLoading || isRefetching}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefetching ? "animate-spin" : ""}`} />
            {isBn ? "রিফ্রেশ" : "Refresh"}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={downloadingCsv || customers.length === 0}
          >
            <Download className="h-4 w-4 mr-2" />
            {downloadingCsv
              ? isBn
                ? "ডাউনলোড হচ্ছে..."
                : "Exporting..."
              : isBn
              ? "CSV ডাউনলোড"
              : "Export CSV"}
          </Button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card className="border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {isBn ? "মোট বকেয়া" : "Total Due"}
            </CardTitle>
            <DollarSign className="h-4 w-4 text-rose-500" />
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-rose-600 dark:text-rose-400">
              {formatMoney(summary.totalDueMinor)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {summary.customerCount} {isBn ? "জন গ্রাহক" : "customers"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {isBn ? "০–৩০ দিন" : "0–30 Days"}
            </CardTitle>
            <Clock className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
              {formatMoney(summary.bucket0to30Minor)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {isBn ? "চলতি মেয়াদ" : "Current"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {isBn ? "৩১–৬০ দিন" : "31–60 Days"}
            </CardTitle>
            <Clock className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-amber-600 dark:text-amber-400">
              {formatMoney(summary.bucket31to60Minor)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {isBn ? "১-২ মাস বিলম্ব" : "1-2 months"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {isBn ? "৬১–৯০ দিন" : "61–90 Days"}
            </CardTitle>
            <Clock className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-orange-600 dark:text-orange-400">
              {formatMoney(summary.bucket61to90Minor)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {isBn ? "২-৩ মাস বিলম্ব" : "2-3 months"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {isBn ? ">৯০ দিন (অতিবকেয়া)" : ">90 Days (Overdue)"}
            </CardTitle>
            <Clock className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-red-600 dark:text-red-400">
              {formatMoney(summary.bucketOver90Minor)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {isBn ? "ঝুঁকিপূর্ণ" : "High risk"}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              {isBn ? "বাকি ইনভয়েস" : "Unpaid Invoices"}
            </CardTitle>
            <Users className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold">
              {summary.invoiceCount}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              {isBn ? "মোট অপরিশোধিত" : "Total unpaid"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Table */}
      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-base font-semibold">
            {isBn ? "গ্রাহকভিত্তিক বকেয়া তালিকা" : "Customer Due Aging Breakdown"}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-muted-foreground font-medium border-b border-border text-xs">
                <tr>
                  <th className="py-3 px-4">{isBn ? "গ্রাহক / প্রতিষ্ঠান" : "Customer / Business"}</th>
                  <th className="py-3 px-3">{isBn ? "ফোন নম্বর" : "Phone"}</th>
                  <th className="py-3 px-3 text-right">{isBn ? "০–৩০ দিন" : "0–30 Days"}</th>
                  <th className="py-3 px-3 text-right">{isBn ? "৩১–৬০ দিন" : "31–60 Days"}</th>
                  <th className="py-3 px-3 text-right">{isBn ? "৬১–৯০ দিন" : "61–90 Days"}</th>
                  <th className="py-3 px-3 text-right text-red-600 dark:text-red-400">
                    {isBn ? ">৯০ দিন" : ">90 Days"}
                  </th>
                  <th className="py-3 px-4 text-right font-semibold">{isBn ? "মোট বকেয়া" : "Total Due"}</th>
                  <th className="py-3 px-4 text-center">{isBn ? "অ্যাকশন" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted-foreground">
                      <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
                      {isBn ? "তথ্য লোড হচ্ছে..." : "Loading aging data..."}
                    </td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted-foreground">
                      {isBn ? "কোন বকেয়া পাওয়া যায়নি" : "No due records found"}
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.customerId} className="hover:bg-muted/30">
                      <td className="py-3 px-4">
                        <Link
                          href={`/customers/${c.customerId}`}
                          className="font-medium text-foreground hover:text-primary hover:underline block"
                        >
                          {c.customerName}
                        </Link>
                        {c.businessName && (
                          <span className="text-xs text-muted-foreground block font-mono">
                            {c.businessName}
                          </span>
                        )}
                        {c.customerType === "business" && (
                          <Badge variant="outline" className="text-[10px] h-4 mt-0.5">
                            {isBn ? "ব্যবসায়িক" : "B2B"}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-muted-foreground">
                        {c.customerPhone}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {c.bucket0to30Minor > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {formatMoney(c.bucket0to30Minor)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {c.bucket31to60Minor > 0 ? (
                          <span className="text-amber-600 dark:text-amber-400">
                            {formatMoney(c.bucket31to60Minor)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {c.bucket61to90Minor > 0 ? (
                          <span className="text-orange-600 dark:text-orange-400">
                            {formatMoney(c.bucket61to90Minor)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {c.bucketOver90Minor > 0 ? (
                          <span className="font-semibold text-red-600 dark:text-red-400">
                            {formatMoney(c.bucketOver90Minor)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-foreground">
                        {formatMoney(c.totalDueMinor)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Link
                            href={`/customers/${c.customerId}/statement/print`}
                            target="_blank"
                            title={isBn ? "স্টেটমেন্ট প্রিন্ট" : "Print Statement"}
                          >
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                              <Printer className="h-3.5 w-3.5 mr-1" />
                              {isBn ? "স্টেটমেন্ট" : "Statement"}
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {customers.length > 0 && (
                <tfoot className="bg-muted/70 font-semibold border-t-2 border-border text-xs">
                  <tr>
                    <td colSpan={2} className="py-3 px-4">
                      {isBn ? "মোট সর্বমোট (Total)" : "Grand Total"}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      {formatMoney(summary.bucket0to30Minor)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                      {formatMoney(summary.bucket31to60Minor)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-orange-600 dark:text-orange-400">
                      {formatMoney(summary.bucket61to90Minor)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-red-600 dark:text-red-400">
                      {formatMoney(summary.bucketOver90Minor)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-base font-bold text-foreground">
                      {formatMoney(summary.totalDueMinor)}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
