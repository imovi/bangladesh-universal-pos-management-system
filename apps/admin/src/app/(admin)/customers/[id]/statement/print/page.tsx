"use client";

import React, { useState, useEffect, use } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { formatMoney, formatDateTime } from "@/lib/utils";
import { Printer, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

interface StatementItem {
  id: string;
  type: "sale" | "payment" | "return";
  date: string;
  reference: string;
  debitMinor: number;
  creditMinor: number;
  amountMinor: number;
  runningBalanceMinor: number;
  description?: string;
}

interface CustomerStatement {
  customer: {
    id: string;
    name: string;
    phone: string;
    businessName?: string | null;
    binNumber?: string | null;
    address?: string | null;
    creditLimitMinor: number;
  };
  openingBalanceMinor: number;
  closingBalanceMinor: number;
  items: StatementItem[];
}

export default function CustomerStatementPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const customerId = resolvedParams.id;
  const { apiFetch, user } = useAuth();

  const [statement, setStatement] = useState<CustomerStatement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const res = await apiFetch(`/customers/${customerId}/statement?limit=500`);
        if (res.ok) {
          const json = await res.json();
          setStatement(json.data);
        } else {
          setError("স্টেটমেন্ট লোড করা যায়নি");
        }
      } catch {
        setError("নেটওয়ার্ক ত্রুটি");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [apiFetch, customerId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-muted-foreground text-sm">
        স্টেটমেন্ট লোড হচ্ছে...
      </div>
    );
  }

  if (error || !statement) {
    return (
      <div className="p-8 text-center text-destructive">
        {error || "স্টেটমেন্ট পাওয়া যায়নি"}
      </div>
    );
  }

  const cust = statement.customer;

  return (
    <div className="bg-background min-h-screen p-4 sm:p-8 print:p-0">
      {/* Top action bar - Hidden when printing */}
      <div className="max-w-[210mm] mx-auto mb-6 flex items-center justify-between print:hidden">
        <Link
          href={`/customers/${customerId}`}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" />
          গ্রাহকের প্রোফাইলে ফিরে যান
        </Link>
        <Button onClick={() => window.print()} className="gap-2 text-xs">
          <Printer className="h-4 w-4" />
          প্রিন্ট করুন (Print A4)
        </Button>
      </div>

      {/* A4 Printable Sheet */}
      <div className="max-w-[210mm] mx-auto bg-card border border-border print:border-none shadow-sm print:shadow-none p-8 sm:p-12 print:p-8 rounded-lg text-foreground print:text-black">
        {/* Header */}
        <div className="border-b border-border pb-6 flex justify-between items-start">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {user?.tenantName || "দোকানের নাম"}
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              গ্রাহক হিসাব বিবরণী (Customer Account Statement)
            </p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <div>তারিখ: {new Date().toLocaleDateString("bn-BD")}</div>
            <div className="font-mono mt-0.5">সময়: {new Date().toLocaleTimeString("bn-BD")}</div>
          </div>
        </div>

        {/* Customer Info Card */}
        <div className="grid grid-cols-2 gap-6 my-6 p-4 rounded-lg bg-muted/20 border border-border/50 text-xs">
          <div>
            <div className="font-semibold text-foreground text-sm">
              {cust.businessName || cust.name}
            </div>
            {cust.businessName && cust.name !== cust.businessName && (
              <div className="text-muted-foreground mt-0.5">যোগাযোগ: {cust.name}</div>
            )}
            <div className="text-muted-foreground mt-1 font-mono">মোবাইল: {cust.phone}</div>
            {cust.address && <div className="text-muted-foreground mt-0.5">ঠিকানা: {cust.address}</div>}
            {cust.binNumber && <div className="text-muted-foreground mt-0.5 font-mono">BIN: {cust.binNumber}</div>}
          </div>

          <div className="text-right flex flex-col justify-between">
            <div>
              <span className="text-muted-foreground">ক্রেডিট সীমা: </span>
              <span className="font-semibold font-mono">{formatMoney(cust.creditLimitMinor || 0)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">প্রারম্ভিক ব্যালেন্স: </span>
              <span className="font-semibold font-mono">{formatMoney(statement.openingBalanceMinor || 0)}</span>
            </div>
            <div className="pt-2 border-t border-border/40">
              <span className="font-semibold">বর্তমান বকেয়া (Closing Due): </span>
              <span className="font-bold text-sm font-mono text-destructive">
                {formatMoney(statement.closingBalanceMinor || 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Transactions Table */}
        <div className="mt-6 border border-border rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/50 border-b border-border">
              <tr>
                <th className="p-2.5 font-semibold">তারিখ</th>
                <th className="p-2.5 font-semibold">বিবরণ / রেফারেন্স</th>
                <th className="p-2.5 font-semibold text-right">ডেবিট / বিক্রয় (৳)</th>
                <th className="p-2.5 font-semibold text-right">ক্রেডিট / জমা (৳)</th>
                <th className="p-2.5 font-semibold text-right">জের / বকেয়া (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 font-mono">
              <tr className="bg-muted/10 font-sans">
                <td className="p-2 text-muted-foreground">—</td>
                <td className="p-2 font-medium">প্রারম্ভিক স্থিতি (Opening Balance)</td>
                <td className="p-2 text-right">—</td>
                <td className="p-2 text-right">—</td>
                <td className="p-2 text-right font-semibold font-mono">
                  {formatMoney(statement.openingBalanceMinor || 0)}
                </td>
              </tr>

              {statement.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-muted-foreground font-sans">
                    কোনো লেনদেন পাওয়া যায়নি
                  </td>
                </tr>
              ) : (
                statement.items.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/20">
                    <td className="p-2 text-muted-foreground font-sans">
                      {new Date(item.date).toLocaleDateString("bn-BD")}
                    </td>
                    <td className="p-2 font-sans">
                      <div className="font-medium text-foreground">{item.reference}</div>
                      {item.description && (
                        <div className="text-[11px] text-muted-foreground">{item.description}</div>
                      )}
                    </td>
                    <td className="p-2 text-right font-medium text-destructive">
                      {item.debitMinor > 0 ? formatMoney(item.debitMinor) : "—"}
                    </td>
                    <td className="p-2 text-right font-medium text-emerald-600 dark:text-emerald-400">
                      {item.creditMinor > 0 ? formatMoney(item.creditMinor) : "—"}
                    </td>
                    <td className="p-2 text-right font-semibold">
                      {formatMoney(item.runningBalanceMinor)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-muted/50 border-t border-border font-semibold">
              <tr>
                <td colSpan={4} className="p-3 text-right font-sans">
                  সমাপনী বকেয়া (Closing Balance):
                </td>
                <td className="p-3 text-right font-mono text-sm text-destructive">
                  {formatMoney(statement.closingBalanceMinor)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Signatures */}
        <div className="mt-16 pt-8 border-t border-border grid grid-cols-2 text-xs">
          <div>
            <div className="border-t border-dashed border-border w-48 pt-1 text-center text-muted-foreground">
              গ্রাহকের স্বাক্ষর
            </div>
          </div>
          <div className="text-right flex flex-col items-end">
            <div className="border-t border-dashed border-border w-48 pt-1 text-center text-muted-foreground">
              অনুমোদিত স্বাক্ষর (দোকান কর্তৃপক্ষ)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
