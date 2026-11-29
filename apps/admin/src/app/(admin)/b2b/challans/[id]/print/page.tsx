"use client";

import React, { useState, useEffect, use } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { Printer, ArrowLeft, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ChallanPrintDetail {
  id: string;
  challanNumber: string;
  saleId: string;
  sale?: {
    id: string;
    invoiceNumber: string;
    customer?: {
      id: string;
      name: string;
      phone: string;
      businessName?: string | null;
      deliveryAddress?: string | null;
      address?: string | null;
    } | null;
  };
  deliveryAddress?: string | null;
  vehicleNumber?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  notes?: string | null;
  status: "issued" | "delivered" | "cancelled";
  deliveredAt?: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    quantity: string | number;
    unitName?: string | null;
    saleItem?: {
      id: string;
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
    };
    productUnit?: {
      id: string;
      unitName: string;
    } | null;
    variant?: {
      id: string;
      sku: string;
      product: {
        name: string;
        baseUnit?: string | null;
      };
    };
  }>;
}

export default function ChallanPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const challanId = resolvedParams.id;
  const { apiFetch, user } = useAuth();

  const [challan, setChallan] = useState<ChallanPrintDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const res = await apiFetch(`/challans/${challanId}`);
        if (res.ok) {
          const json = await res.json();
          setChallan(json.data);
        } else {
          setError("চালান তথ্য পাওয়া যায়নি");
        }
      } catch {
        setError("নেটওয়ার্ক ত্রুটি");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [apiFetch, challanId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-muted-foreground text-sm">
        চালান লোড হচ্ছে...
      </div>
    );
  }

  if (error || !challan) {
    return (
      <div className="p-8 text-center text-destructive">
        {error || "চালান পাওয়া যায়নি"}
      </div>
    );
  }

  const cust = challan.sale?.customer;
  const deliveryAddress = challan.deliveryAddress || cust?.deliveryAddress || cust?.address || "—";

  return (
    <div className="bg-background min-h-screen p-4 sm:p-8 print:p-0">
      {/* Top action bar - Hidden when printing */}
      <div className="max-w-[210mm] mx-auto mb-6 flex items-center justify-between print:hidden">
        <Link
          href={`/sales/${challan.saleId}`}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" />
          বিক্রির বিবরণে ফিরে যান
        </Link>
        <Button onClick={() => window.print()} className="gap-2 text-xs">
          <Printer className="h-4 w-4" />
          প্রিন্ট করুন (Print A4)
        </Button>
      </div>

      {/* A4 Printable Sheet */}
      <div data-testid="challan-a4-sheet" className="max-w-[210mm] mx-auto bg-card border border-border print:border-none shadow-sm print:shadow-none p-8 sm:p-12 print:p-8 rounded-lg text-foreground print:text-black min-h-[297mm] flex flex-col justify-between">
        <div>
          {/* Header */}
          <div className="border-b border-border pb-6 flex justify-between items-start">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                {user?.tenantName || "দোকানের নাম"}
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                ডেলিভারি চালান (Delivery Challan)
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block px-2.5 py-1 rounded bg-muted border border-border text-foreground text-xs font-bold uppercase tracking-wider">
                পণ্য ডেলিভারি চালান
              </span>
              <div className="font-mono text-sm font-bold mt-2">
                চালান নং: {challan.challanNumber}
              </div>
              <div className="text-xs text-muted-foreground font-mono mt-0.5">
                ইনভয়েস নং: {challan.sale?.invoiceNumber || "—"}
              </div>
            </div>
          </div>

          {/* Delivery & Recipient Details Grid */}
          <div className="grid grid-cols-2 gap-6 my-6 p-4 rounded-lg bg-muted/20 border border-border/50 text-xs">
            <div>
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                প্রাপক ও প্রতিষ্ঠান (Recipient)
              </div>
              <div className="font-bold text-sm text-foreground">
                {cust?.businessName || cust?.name || "সম্মানিত গ্রাহক"}
              </div>
              {cust?.businessName && cust?.name !== cust?.businessName && (
                <div className="text-muted-foreground mt-0.5">যোগাযোগ: {cust.name}</div>
              )}
              <div className="text-muted-foreground mt-1 font-mono">মোবাইল: {cust?.phone}</div>
              <div className="text-muted-foreground mt-1">
                <span className="font-semibold text-foreground">ডেলিভারি ঠিকানা: </span>
                {deliveryAddress}
              </div>
            </div>

            <div className="text-right flex flex-col justify-between">
              <div>
                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                  পরিবহন বিবরণ
                </div>
                <div>
                  <span className="text-muted-foreground">চালান তারিখ: </span>
                  <span className="font-medium font-mono">
                    {new Date(challan.createdAt).toLocaleDateString("bn-BD")}
                  </span>
                </div>
                {challan.vehicleNumber && (
                  <div className="mt-1">
                    <span className="text-muted-foreground">গাড়ি নং: </span>
                    <span className="font-medium font-mono">{challan.vehicleNumber}</span>
                  </div>
                )}
                {challan.driverName && (
                  <div className="mt-1">
                    <span className="text-muted-foreground">চালক: </span>
                    <span className="font-medium">
                      {challan.driverName} {challan.driverPhone ? `(${challan.driverPhone})` : ""}
                    </span>
                  </div>
                )}
                <div className="mt-2">
                  <span
                    className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                      challan.status === "delivered"
                        ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
                        : challan.status === "cancelled"
                        ? "bg-destructive/10 text-destructive border border-destructive/20"
                        : "bg-blue-500/10 text-blue-600 border border-blue-500/20"
                    }`}
                  >
                    {challan.status === "delivered"
                      ? "পণ্য সরবরাহ সম্পন্ন (Delivered)"
                      : challan.status === "cancelled"
                      ? "চালান বাতিল (Cancelled)"
                      : "পথে রয়েছে (In Transit / Issued)"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Line Items Table - NOTE: PROMPT SAYS "No prices on the challan" */}
          <div className="border border-border rounded-lg overflow-hidden my-6">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/50 border-b border-border">
                <tr>
                  <th className="p-2.5 font-semibold text-center w-12">ক্রম</th>
                  <th className="p-2.5 font-semibold">পণ্যের নাম ও বিবরণ</th>
                  <th className="p-2.5 font-semibold text-center w-32">প্যাকেজিং / ইউনিট</th>
                  <th className="p-2.5 font-semibold text-right w-36">ডেলিভারি পরিমাণ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {challan.items.map((item, idx) => {
                  const variant = item.saleItem?.variant || item.variant;
                  const productName = variant?.product?.name || "Product";
                  const sku = variant?.sku || "";
                  const unitDisplay = item.unitName || item.saleItem?.unitName || item.saleItem?.productUnit?.unitName || item.productUnit?.unitName || variant?.product?.baseUnit || "পিস";
                  return (
                    <tr key={item.id} className="hover:bg-muted/10">
                      <td className="p-3 text-center font-mono text-muted-foreground">{idx + 1}</td>
                      <td className="p-3">
                        <div className="font-semibold text-foreground text-sm">
                          {productName}
                        </div>
                        {sku && (
                          <div className="text-xs text-muted-foreground font-mono mt-0.5">
                            SKU: {sku}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center font-medium text-foreground">{unitDisplay}</td>
                      <td className="p-3 text-right font-mono font-bold text-sm text-foreground">
                        {item.quantity} {unitDisplay}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Notes */}
          {challan.notes && (
            <div className="mt-4 p-3 rounded-lg border border-border/40 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">মন্তব্য: </span>
              <span>{challan.notes}</span>
            </div>
          )}

          <div className="p-3 mt-4 rounded bg-muted/20 border border-border/30 text-[11px] text-muted-foreground">
            * প্রাপ্ত পণ্যসমূহ সঠিক অবস্থায় এবং যথাযথ পরিমাপে বুঝে পেলাম।
          </div>
        </div>

        {/* Signatures Footer: "প্রদানকারী" and "গ্রহণকারী" */}
        <div className="mt-24 pt-8 border-t border-border grid grid-cols-2 text-xs">
          <div>
            <div className="border-t border-dashed border-border w-52 pt-2 text-center">
              <div className="font-semibold text-foreground">প্রদানকারী</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                (দোকান / গোডাউন কর্তৃপক্ষ)
              </div>
            </div>
          </div>
          <div className="text-right flex flex-col items-end">
            <div className="border-t border-dashed border-border w-52 pt-2 text-center">
              <div className="font-semibold text-foreground">গ্রহণকারী</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                (গ্রাহক বা প্রতিনিধির স্বাক্ষর ও সিল)
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
