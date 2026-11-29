"use client";

import React, { useState, useEffect, use } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/utils";
import { amountInWordsBn } from "@universal-pos/shared";
import { Printer, ArrowLeft, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

interface QuotationPrintDetail {
  id: string;
  quotationNumber: string;
  status: string;
  validUntil: string;
  subtotalMinor: number;
  totalMinor: number;
  notes?: string | null;
  createdAt: string;
  customer?: {
    id: string;
    name: string;
    phone: string;
    customerType?: string;
    businessName?: string | null;
    binNumber?: string | null;
    address?: string | null;
    deliveryAddress?: string | null;
  };
  items: Array<{
    id: string;
    quantity: string | number;
    unitPriceMinor: number;
    totalMinor: number;
    unitName?: string | null;
    productUnit?: {
      id: string;
      unitName: string;
    } | null;
    variant: {
      id: string;
      sku: string;
      product: {
        name: string;
        baseUnit?: string | null;
      };
    };
  }>;
}

export default function QuotationPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const quotationId = resolvedParams.id;
  const { apiFetch, user } = useAuth();

  const [quotation, setQuotation] = useState<QuotationPrintDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const res = await apiFetch(`/quotations/${quotationId}`);
        if (res.ok) {
          const json = await res.json();
          setQuotation(json.data);
        } else {
          setError("কোটেশন তথ্য লোড করা যায়নি");
        }
      } catch {
        setError("নেটওয়ার্ক ত্রুটি");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [apiFetch, quotationId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-muted-foreground text-sm">
        কোটেশন লোড হচ্ছে...
      </div>
    );
  }

  if (error || !quotation) {
    return (
      <div className="p-8 text-center text-destructive">
        {error || "কোটেশন পাওয়া যায়নি"}
      </div>
    );
  }

  const cust = quotation.customer;
  const wordsBn = amountInWordsBn(quotation.totalMinor);

  return (
    <div className="bg-background min-h-screen p-4 sm:p-8 print:p-0">
      {/* Top action bar - Hidden when printing */}
      <div className="max-w-[210mm] mx-auto mb-6 flex items-center justify-between print:hidden">
        <Link
          href="/b2b/quotations"
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" />
          কোটেশন তালিকায় ফিরে যান
        </Link>
        <Button onClick={() => window.print()} className="gap-2 text-xs">
          <Printer className="h-4 w-4" />
          প্রিন্ট করুন (Print A4)
        </Button>
      </div>

      {/* A4 Printable Sheet */}
      <div data-testid="quotation-a4-sheet" className="max-w-[210mm] mx-auto bg-card border border-border print:border-none shadow-sm print:shadow-none p-8 sm:p-12 print:p-8 rounded-lg text-foreground print:text-black min-h-[297mm] flex flex-col justify-between">
        <div>
          {/* Header */}
          <div className="border-b border-border pb-6 flex justify-between items-start">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {user?.tenantName || "দোকানের নাম"}
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                প্রধান শাখা ও কর্পোরেট বিক্রয়
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block px-2.5 py-1 rounded bg-primary/10 border border-primary/20 text-primary text-xs font-bold uppercase tracking-wider">
                কোটেশন / দরপত্র
              </span>
              <div className="font-mono text-sm font-bold mt-2">
                {quotation.quotationNumber}
              </div>
            </div>
          </div>

          {/* Parties & Dates Grid */}
          <div className="grid grid-cols-2 gap-6 my-6 p-4 rounded-lg bg-muted/20 border border-border/50 text-xs">
            <div>
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                গ্রাহকের বিবরণ (Customer Info)
              </div>
              <div className="font-bold text-sm text-foreground">
                {cust?.businessName || cust?.name || "সম্মানিত গ্রাহক"}
              </div>
              {cust?.businessName && cust?.name !== cust?.businessName && (
                <div className="text-muted-foreground mt-0.5">যোগাযোগ: {cust.name}</div>
              )}
              <div className="text-muted-foreground mt-1 font-mono">মোবাইল: {cust?.phone}</div>
              {cust?.address && <div className="text-muted-foreground mt-0.5">ঠিকানা: {cust.address}</div>}
              {cust?.binNumber && (
                <div className="text-muted-foreground mt-0.5 font-mono">BIN নম্বর: {cust.binNumber}</div>
              )}
            </div>

            <div className="text-right flex flex-col justify-between">
              <div>
                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                  কোটেশন বিবরণী
                </div>
                <div>
                  <span className="text-muted-foreground">তৈরির তারিখ: </span>
                  <span className="font-medium font-mono">
                    {new Date(quotation.createdAt).toLocaleDateString("bn-BD")}
                  </span>
                </div>
                <div className="mt-1">
                  <span className="text-muted-foreground">কার্যকর মেয়াদ শেষ: </span>
                  <span className="font-semibold font-mono text-destructive">
                    {new Date(quotation.validUntil).toLocaleDateString("bn-BD")}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="border border-border rounded-lg overflow-hidden my-6">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/50 border-b border-border">
                <tr>
                  <th className="p-2.5 font-semibold text-center w-10">ক্রম</th>
                  <th className="p-2.5 font-semibold">পণ্যের বিবরণ</th>
                  <th className="p-2.5 font-semibold">ইউনিট</th>
                  <th className="p-2.5 font-semibold text-right">পরিমাণ</th>
                  <th className="p-2.5 font-semibold text-right">একক দর (৳)</th>
                  <th className="p-2.5 font-semibold text-right">মোট টাকা (৳)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {quotation.items.map((item, idx) => {
                  const unitDisplay = item.unitName || item.productUnit?.unitName || item.variant.product.baseUnit || "পিস";
                  return (
                    <tr key={item.id} className="hover:bg-muted/10">
                      <td className="p-2.5 text-center font-mono text-muted-foreground">{idx + 1}</td>
                      <td className="p-2.5">
                        <div className="font-medium text-foreground">{item.variant.product.name}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{item.variant.sku}</div>
                      </td>
                      <td className="p-2.5 font-medium text-foreground">{unitDisplay}</td>
                      <td className="p-2.5 text-right font-mono font-semibold">{item.quantity}</td>
                      <td className="p-2.5 text-right font-mono">{formatMoney(item.unitPriceMinor)}</td>
                      <td className="p-2.5 text-right font-mono font-bold text-foreground">
                        {formatMoney(item.totalMinor)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-muted/40 border-t border-border font-semibold">
                <tr>
                  <td colSpan={5} className="p-3 text-right">
                    সর্বমোট পরিমাণ (Grand Total):
                  </td>
                  <td className="p-3 text-right font-mono text-sm font-bold text-primary">
                    {formatMoney(quotation.totalMinor)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Amount in Words */}
          <div data-testid="quotation-amount-words" className="p-3.5 rounded-lg bg-muted/20 border border-border/50 text-xs">
            <span className="font-semibold text-foreground">কথায় (In Words): </span>
            <span className="font-medium text-foreground">{wordsBn}</span>
          </div>

          {/* Notes */}
          {quotation.notes && (
            <div className="mt-4 p-3 rounded-lg border border-border/40 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">শর্তাবলী ও নোট: </span>
              <span>{quotation.notes}</span>
            </div>
          )}
        </div>

        {/* Signatures Footer */}
        <div className="mt-20 pt-8 border-t border-border grid grid-cols-2 text-xs">
          <div>
            <div className="border-t border-dashed border-border w-48 pt-1.5 text-center text-muted-foreground">
              গ্রাহকের স্বাক্ষর ও সিল
            </div>
          </div>
          <div className="text-right flex flex-col items-end">
            <div className="border-t border-dashed border-border w-48 pt-1.5 text-center text-muted-foreground">
              কর্তৃপক্ষের অনুমোদিত স্বাক্ষর
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
