"use client";

import React, { useState, useEffect, useCallback, use } from "react";
import Link from "next/link";
import { useAuth, useModules } from "@/lib/auth-context";
import { useTranslation } from "@/i18n/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Printer,
  Ban,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  RotateCcw,
  Truck,
  Plus,
} from "lucide-react";
import { formatMoney, formatDateTime } from "@/lib/utils";
import { formatPaymentMethod, formatSaleStatus } from "@/i18n/formatters";

interface SalePayment {
  id: string;
  paymentMethod: string;
  amountMinor: number;
  reference?: string | null;
}

interface SaleItem {
  id: string;
  variantId: string;
  quantity: number;
  returnedQuantity?: number;
  returnableQuantity?: number;
  unitPriceMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  productUnit?: { id: string; unitName: string } | null;
  variant?: {
    id: string;
    sku: string;
    product?: {
      id: string;
      name: string;
      baseUnit?: string | null;
    } | null;
  } | null;
}

interface SaleReturnSummary {
  id: string;
  returnNumber: string;
  refundMethod: string;
  totalRefundMinor: number;
  createdAt: string;
  reason?: string | null;
  cashierUser?: {
    id: string;
    name: string;
  } | null;
  items?: Array<{
    id: string;
    quantity: number;
    condition: string;
    totalRefundMinor: number;
  }>;
}

interface SaleDetail {
  id: string;
  invoiceNumber: string;
  status: string;
  subtotalMinor: number;
  totalDiscountMinor: number;
  taxAmountMinor: number;
  totalMinor: number;
  changeMinor?: number | null;
  notes?: string | null;
  voidReason?: string | null;
  createdAt: string;
  customer?: {
    id: string;
    name: string;
    phone: string;
    address?: string | null;
  } | null;
  cashierUser?: {
    id: string;
    name: string;
  } | null;
  branch?: {
    id: string;
    name: string;
    code: string;
    address?: string | null;
  } | null;
  shift?: {
    id: string;
    status: string;
  } | null;
  items: SaleItem[];
  payments: SalePayment[];
  returns?: SaleReturnSummary[];
}

interface ChallanSummaryItem {
  saleItemId: string;
  variantId: string;
  variantName: string;
  unitName?: string | null;
  soldQuantity: number;
  returnedQuantity: number;
  activeChallanQuantity: number;
  deliveredQuantity: number;
  remainingToDeliver: number;
}

interface DeliveryChallanSummary {
  id: string;
  challanNumber: string;
  status: string;
  vehicleNumber?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  createdAt: string;
  _count?: { items: number };
}

export default function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const saleId = resolvedParams.id;

  const { apiFetch, hasPermission } = useAuth();
  const { isModuleActive } = useModules();
  const isB2bActive = isModuleActive("b2b_wholesale");
  const { strings, locale } = useTranslation();

  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Delivery challans state
  const [deliverySummary, setDeliverySummary] = useState<ChallanSummaryItem[]>([]);
  const [challans, setChallans] = useState<DeliveryChallanSummary[]>([]);
  const [showChallanModal, setShowChallanModal] = useState(false);
  const [challanQuantities, setChallanQuantities] = useState<Record<string, number>>({});
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [challanNotes, setChallanNotes] = useState("");
  const [challanLoading, setChallanLoading] = useState(false);
  const [challanError, setChallanError] = useState<string | null>(null);

  // Void modal state
  const [showVoidModal, setShowVoidModal] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidLoading, setVoidLoading] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voidSuccess, setVoidSuccess] = useState(false);

  const fetchChallanData = useCallback(async () => {
    try {
      const [sumRes, listRes] = await Promise.all([
        apiFetch(`/challans/sale/${saleId}/summary`),
        apiFetch(`/challans?saleId=${saleId}`),
      ]);
      if (sumRes.ok) {
        const sumJson = await sumRes.json();
        const items = sumJson.data || [];
        setDeliverySummary(items);
        // Default modal quantities to remainingToDeliver
        const initQtys: Record<string, number> = {};
        for (const it of items) {
          initQtys[it.saleItemId] = it.remainingToDeliver;
        }
        setChallanQuantities(initQtys);
      }
      if (listRes.ok) {
        const listJson = await listRes.json();
        setChallans(listJson.data || []);
      }
    } catch (err) {
      console.error("Failed to fetch challan data", err);
    }
  }, [apiFetch, saleId]);

  const fetchSale = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const res = await apiFetch(`/sales/${saleId}`);
      if (res.ok) {
        const json = await res.json();
        setSale(json.data);
        if (json.data?.customer) {
          fetchChallanData();
        }
      } else {
        setErrorMessage("Failed to load sale details");
      }
    } catch {
      setErrorMessage("Network connection error");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, fetchChallanData, saleId]);

  const handleCreateChallan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setChallanLoading(true);
      setChallanError(null);

      const currentItems = deliverySummary.length > 0
        ? deliverySummary
        : (sale?.items || []).map((si) => ({
            saleItemId: si.id,
            remainingToDeliver: parseFloat(String(si.quantity)) || 0,
          }));

      const itemsToDeliver = currentItems
        .map((it) => {
          const qty = challanQuantities[it.saleItemId] !== undefined
            ? challanQuantities[it.saleItemId]
            : it.remainingToDeliver;
          return {
            saleItemId: it.saleItemId,
            quantity: qty,
          };
        })
        .filter((it) => it.quantity > 0);

      if (itemsToDeliver.length === 0) {
        setChallanError(locale === "bn" ? "কমপক্ষে একটি পণ্যের চালান পরিমাণ দিন" : "Enter delivery quantity for at least one item");
        return;
      }

      const res = await apiFetch("/challans", {
        method: "POST",
        body: JSON.stringify({
          saleId,
          vehicleNumber: vehicleNumber.trim() || undefined,
          driverName: driverName.trim() || undefined,
          driverPhone: driverPhone.trim() || undefined,
          notes: challanNotes.trim() || undefined,
          items: itemsToDeliver,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json();
        setChallanError(errJson.error?.message || errJson.message || "Failed to create challan");
        return;
      }

      setShowChallanModal(false);
      fetchChallanData();
      fetchSale();
    } catch {
      setChallanError("Network error while creating challan");
    } finally {
      setChallanLoading(false);
    }
  };

  useEffect(() => {
    fetchSale();
  }, [fetchSale]);

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidReason.trim() || voidReason.trim().length < 3) {
      setVoidError(strings.sales.voidReasonRequired);
      return;
    }

    try {
      setVoidLoading(true);
      setVoidError(null);
      const res = await apiFetch(`/sales/${saleId}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: voidReason.trim() }),
      });

      if (res.ok) {
        setVoidSuccess(true);
        setTimeout(() => {
          setShowVoidModal(false);
          setVoidSuccess(false);
          fetchSale();
        }, 1000);
      } else {
        const errJson = await res.json().catch(() => ({}));
        if (errJson.error?.code === "SHIFT_CLOSED" || res.status === 409) {
          setVoidError(strings.sales.shiftClosedError);
        } else if (res.status === 403) {
          setVoidError(strings.sales.voidForbidden);
        } else {
          setVoidError(errJson.message || errJson.error?.message || "Failed to void sale");
        }
      }
    } catch {
      setVoidError("Network error occurred");
    } finally {
      setVoidLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[300px]">
        <RefreshCw className="h-8 w-8 animate-spin text-primary mb-3" />
        <p className="text-sm text-muted-foreground">{strings.common.loading}</p>
      </div>
    );
  }

  if (errorMessage || !sale) {
    return (
      <div className="space-y-4">
        <Link href="/sales">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {strings.common.back}
          </Button>
        </Link>
        <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm font-medium">
          {errorMessage || "Sale not found"}
        </div>
      </div>
    );
  }

  const isVoided = sale.status === "voided";
  const canVoid = hasPermission("sale.void") && !isVoided;

  return (
    <div className="space-y-6">
      {/* Top Bar with Navigation & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <Link href="/sales">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-1" />
              {strings.common.back}
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground font-mono">
                {sale.invoiceNumber}
              </h1>
              <Badge
                variant={isVoided ? "destructive" : "success"}
                className="text-xs"
              >
                {formatSaleStatus(sale.status, strings)}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono tabular-nums">
              {formatDateTime(sale.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isB2bActive && sale.customer && sale.status === "completed" && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                setChallanError(null);
                await fetchChallanData();
                setShowChallanModal(true);
              }}
              className="border-blue-500 text-blue-700 dark:text-blue-400 hover:bg-blue-50"
            >
              <Truck className="h-4 w-4 mr-1.5" />
              {locale === "bn" ? "চালান তৈরি করুন" : "Create Challan"}
            </Button>
          )}

          {sale.status === "completed" && (
            <Link href={`/pos?returnInvoice=${sale.invoiceNumber}`}>
              <Button variant="outline" size="sm" className="border-amber-500 text-amber-700 dark:text-amber-400 hover:bg-amber-50">
                <RotateCcw className="h-4 w-4 mr-1.5" />
                {locale === "bn" ? "ফেরত / বদল" : "Return / Exchange"}
              </Button>
            </Link>
          )}

          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-1.5" />
            {strings.sales.printReceipt}
          </Button>

          {canVoid && (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setVoidReason("");
                setVoidError(null);
                setShowVoidModal(true);
              }}
            >
              <Ban className="h-4 w-4 mr-1.5" />
              {strings.sales.voidSale}
            </Button>
          )}
        </div>
      </div>

      {/* Void Notice if Voided */}
      {isVoided && (
        <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold">{strings.sales.statusVoided}</p>
            {sale.voidReason && (
              <p className="text-xs mt-1 text-destructive/90">
                <span className="font-medium">{strings.sales.voidReason}:</span> {sale.voidReason}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Main Grid: Details + Receipt Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Details & Items */}
        <div className="lg:col-span-2 space-y-6">
          {/* Metadata Card */}
          <div className="bg-card border border-border p-5 rounded-xl shadow-xs">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-4">
              {strings.sales.saleDetails}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <span className="text-xs text-muted-foreground block">{strings.sales.customer}</span>
                {sale.customer ? (
                  <div className="mt-1">
                    <span className="font-medium text-foreground block">{sale.customer.name}</span>
                    <span className="text-xs text-muted-foreground font-mono">{sale.customer.phone}</span>
                  </div>
                ) : (
                  <span className="text-muted-foreground italic text-xs mt-1 block">Walk-in Customer</span>
                )}
              </div>

              <div>
                <span className="text-xs text-muted-foreground block">{strings.sales.cashier}</span>
                <span className="font-medium text-foreground block mt-1">
                  {sale.cashierUser?.name || "Counter Cashier"}
                </span>
              </div>

              <div>
                <span className="text-xs text-muted-foreground block">{strings.sales.branch}</span>
                <span className="font-medium text-foreground block mt-1">
                  {sale.branch?.name || "Main Counter"}
                </span>
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-border">
              <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                {strings.sales.lineItems}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/50 text-muted-foreground font-medium border-b border-border text-xs">
                  <tr>
                    <th className="py-2.5 px-4">{strings.sales.item}</th>
                    <th className="py-2.5 px-3 text-center">{strings.sales.qty}</th>
                    <th className="py-2.5 px-3 text-right">{strings.sales.chargedPrice}</th>
                    <th className="py-2.5 px-3 text-right">{strings.sales.discount}</th>
                    <th className="py-2.5 px-3 text-right">{strings.sales.tax}</th>
                    {isB2bActive && (
                      <th className="py-2.5 px-3 text-center">
                        {locale === "bn" ? "ডেলিভারি" : "Delivery"}
                      </th>
                    )}
                    <th className="py-2.5 px-4 text-right">{strings.sales.total}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sale.items.map((it, idx) => (
                    <tr key={it.id || idx}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">
                          {it.variant?.product?.name || "Product"}
                        </div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {it.variant?.sku || it.variantId}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-medium">
                        <div>{it.quantity}</div>
                        {typeof it.returnedQuantity === "number" && it.returnedQuantity > 0 && (
                          <div className="text-[11px] text-amber-600 dark:text-amber-400 font-normal">
                            ({locale === "bn" ? "ফেরত" : "returned"}: {it.returnedQuantity})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right text-muted-foreground">
                        {formatMoney(it.unitPriceMinor)}
                      </td>
                      <td className="py-3 px-3 text-right text-muted-foreground">
                        {it.discountMinor > 0 ? formatMoney(it.discountMinor) : "-"}
                      </td>
                      <td className="py-3 px-3 text-right text-muted-foreground">
                        {it.taxMinor > 0 ? formatMoney(it.taxMinor) : "-"}
                      </td>
                      {isB2bActive && (
                        <td className="py-3 px-3 text-center">
                          {(() => {
                            const sum = deliverySummary.find((s) => s.saleItemId === it.id);
                            if (!sum) return <span className="text-muted-foreground">-</span>;
                            const effectiveSold = sum.soldQuantity - sum.returnedQuantity;
                            const isFull = sum.deliveredQuantity >= effectiveSold && effectiveSold > 0;
                            return (
                              <Badge
                                variant={isFull ? "success" : sum.deliveredQuantity > 0 ? "warning" : "outline"}
                                className="text-[11px]"
                              >
                                {sum.deliveredQuantity} / {effectiveSold}
                              </Badge>
                            );
                          })()}
                        </td>
                      )}
                      <td className="py-3 px-4 text-right font-medium text-foreground">
                        {formatMoney(it.totalMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payments List */}
          <div className="bg-card border border-border p-5 rounded-xl shadow-xs">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-3">
              {strings.sales.payments}
            </h2>
            <div className="space-y-2">
              {sale.payments.map((p, idx) => (
                <div
                  key={p.id || idx}
                  className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border text-sm"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-medium text-xs">
                      {formatPaymentMethod(p.paymentMethod, strings)}
                    </Badge>
                    {p.reference && (
                      <span className="text-xs text-muted-foreground font-mono">
                        Ref: {p.reference}
                      </span>
                    )}
                  </div>
                  <span className="font-semibold text-foreground">{formatMoney(p.amountMinor)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Returns & Exchanges List */}
          {sale.returns && sale.returns.length > 0 && (
            <div className="bg-card border border-amber-200 dark:border-amber-900/50 p-5 rounded-xl shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <RotateCcw className="h-4 w-4" />
                  {locale === "bn" ? "পণ্য ফেরত ও রিফান্ড ইতিহাস" : "Returns & Refund History"}
                </h2>
                <Badge variant="outline" className="border-amber-400 text-amber-700 bg-amber-50">
                  {sale.returns.length} {locale === "bn" ? "টি ফেরত" : "return(s)"}
                </Badge>
              </div>

              <div className="space-y-2">
                {sale.returns.map((ret) => (
                  <div
                    key={ret.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 text-sm"
                  >
                    <div>
                      <Link
                        href={`/sales/returns/${ret.id}`}
                        className="font-mono font-medium text-primary hover:underline"
                      >
                        {ret.returnNumber}
                      </Link>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {formatDateTime(ret.createdAt)} • {formatPaymentMethod(ret.refundMethod, strings)}
                        {ret.cashierUser ? ` • ${ret.cashierUser.name}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-semibold text-red-600 dark:text-red-400 font-mono">
                        -{formatMoney(ret.totalRefundMinor)}
                      </span>
                      <Link href={`/sales/returns/${ret.id}`} className="block ml-auto mt-1">
                        <Button variant="ghost" size="sm" className="h-6 px-2 text-xs">
                          {locale === "bn" ? "বিস্তারিত" : "View"}
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Delivery Challans List */}
          {isB2bActive && challans.length > 0 && (
            <div className="bg-card border border-blue-200 dark:border-blue-900/50 p-5 rounded-xl shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-blue-800 dark:text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="h-4 w-4" />
                  {locale === "bn" ? "ডেলিভারি চালান ইতিহাস" : "Delivery Challans"}
                </h2>
                <Badge variant="outline" className="border-blue-400 text-blue-700 bg-blue-50">
                  {challans.length} {locale === "bn" ? "টি চালান" : "challan(s)"}
                </Badge>
              </div>

              <div className="space-y-2">
                {challans.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40 text-sm"
                  >
                    <div>
                      <Link
                        href={`/b2b/challans/${ch.id}/print`}
                        target="_blank"
                        className="font-mono font-medium text-primary hover:underline"
                      >
                        {ch.challanNumber}
                      </Link>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {formatDateTime(ch.createdAt)}
                        {ch.vehicleNumber ? ` • ${ch.vehicleNumber}` : ""}
                        {ch.driverName ? ` • ${ch.driverName}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={ch.status === "delivered" ? "success" : ch.status === "cancelled" ? "destructive" : "outline"}>
                        {ch.status}
                      </Badge>
                      <Link href={`/b2b/challans/${ch.id}/print`} target="_blank">
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs">
                          <Printer className="h-3.5 w-3.5 mr-1" />
                          {locale === "bn" ? "প্রিন্ট" : "Print"}
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Col: Receipt & Financial Summary */}
        <div className="space-y-6">
          {/* Summary Card */}
          <div className="bg-card border border-border p-5 rounded-xl shadow-xs space-y-3">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-2">
              {strings.sales.subtotal} & {strings.sales.total}
            </h2>
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>{strings.sales.subtotal}</span>
              <span>{formatMoney(sale.subtotalMinor || sale.totalMinor)}</span>
            </div>

            {sale.totalDiscountMinor > 0 && (
              <div className="flex justify-between text-sm text-emerald-600 dark:text-emerald-400">
                <span>{strings.sales.discount}</span>
                <span>-{formatMoney(sale.totalDiscountMinor)}</span>
              </div>
            )}

            {sale.taxAmountMinor > 0 && (
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>{strings.sales.tax}</span>
                <span>+{formatMoney(sale.taxAmountMinor)}</span>
              </div>
            )}

            <div className="pt-3 border-t border-border flex justify-between text-base font-semibold text-foreground">
              <span>{strings.sales.netTotal}</span>
              <span className={isVoided ? "line-through text-muted-foreground" : "text-foreground font-semibold tabular-nums"}>
                {formatMoney(sale.totalMinor)}
              </span>
            </div>

            {sale.changeMinor && sale.changeMinor > 0 && (
              <div className="flex justify-between text-sm text-muted-foreground pt-1">
                <span>{strings.sales.changeAmount}</span>
                <span className="font-medium text-foreground">{formatMoney(sale.changeMinor)}</span>
              </div>
            )}
          </div>

          {/* Receipt Preview (Thermal 58/80mm layout) */}
          <div className="bg-card border border-border p-5 rounded-xl shadow-xs">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-3">
              {strings.sales.receiptPreview}
            </h2>
            <div className="bg-muted/30 border border-dashed border-border p-4 rounded-lg font-mono text-xs text-foreground space-y-3 print:border-none print:p-0">
              {/* Store & Header */}
              <div className="text-center space-y-1">
                <p className="font-bold text-sm tracking-wider uppercase">
                  {sale.branch?.name || "UNIVERSAL POS STORE"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {sale.branch?.address || "Dhaka, Bangladesh"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Invoice: {sale.invoiceNumber}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Date: {new Date(sale.createdAt).toLocaleDateString()} {new Date(sale.createdAt).toLocaleTimeString()}
                </p>
              </div>

              <div className="border-t border-dashed border-border" />

              {/* Items List */}
              <div className="space-y-1.5">
                {sale.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="truncate max-w-[160px]">
                      {it.variant?.product?.name || "Item"} x{it.quantity}
                    </span>
                    <span>{formatMoney(it.totalMinor)}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-border" />

              {/* Math */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>{formatMoney(sale.subtotalMinor || sale.totalMinor)}</span>
                </div>
                {sale.totalDiscountMinor > 0 && (
                  <div className="flex justify-between">
                    <span>Discount:</span>
                    <span>-{formatMoney(sale.totalDiscountMinor)}</span>
                  </div>
                )}
                {sale.taxAmountMinor > 0 && (
                  <div className="flex justify-between">
                    <span>VAT / Tax:</span>
                    <span>+{formatMoney(sale.taxAmountMinor)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-border">
                  <span>TOTAL:</span>
                  <span>{formatMoney(sale.totalMinor)}</span>
                </div>
              </div>

              {/* Payments */}
              <div className="border-t border-dashed border-border pt-1 space-y-1">
                {sale.payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between uppercase">
                    <span>Paid ({p.paymentMethod}):</span>
                    <span>{formatMoney(p.amountMinor)}</span>
                  </div>
                ))}
                {sale.changeMinor && sale.changeMinor > 0 ? (
                  <div className="flex justify-between">
                    <span>Change:</span>
                    <span>{formatMoney(sale.changeMinor)}</span>
                  </div>
                ) : null}
              </div>

              {/* Footer */}
              <div className="text-center pt-2 text-[10px] text-muted-foreground border-t border-dashed border-border">
                <p>Thank you for shopping with us!</p>
                <p>Universal POS System</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Void Modal */}
      {showVoidModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-destructive">
              <AlertTriangle className="h-6 w-6" />
              <h2 className="text-lg font-bold">{strings.sales.voidModalTitle}</h2>
            </div>

            <p className="text-xs text-muted-foreground">
              {strings.sales.voidWarning}
            </p>

            {voidSuccess ? (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 rounded-lg text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                {strings.sales.voidConfirmed}
              </div>
            ) : (
              <form onSubmit={handleVoid} className="space-y-4">
                {voidError && (
                  <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive rounded-lg text-xs font-medium">
                    {voidError}
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-foreground block mb-1">
                    {strings.sales.voidReason} *
                  </label>
                  <Input
                    value={voidReason}
                    onChange={(e) => setVoidReason(e.target.value)}
                    placeholder="e.g. Customer returned items / Cashier error"
                    required
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowVoidModal(false)}
                    disabled={voidLoading}
                  >
                    {strings.common.cancel}
                  </Button>
                  <Button type="submit" variant="destructive" disabled={voidLoading}>
                    {voidLoading ? strings.common.loading : strings.sales.voidButton}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Create Challan Modal */}
      {showChallanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-xs p-4">
          <div className="bg-card border border-border rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-primary">
              <Truck className="h-6 w-6" />
              <h2 className="text-lg font-bold">
                {locale === "bn" ? "নতুন ডেলিভারি চালান তৈরি" : "Create Delivery Challan"}
              </h2>
            </div>

            {challanError && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 text-destructive rounded-lg text-xs font-medium">
                {challanError}
              </div>
            )}

            <form onSubmit={handleCreateChallan} className="space-y-4">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase">
                  {locale === "bn" ? "চালানকৃত পণ্যের পরিমাণ" : "Items to Deliver"}
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto border border-border rounded-lg p-2">
                  {(deliverySummary.length > 0
                    ? deliverySummary
                    : (sale?.items || []).map((si) => ({
                        saleItemId: si.id,
                        variantName: si.variant?.product?.name || "Product",
                        sku: si.variant?.sku || "",
                        unitName: si.productUnit?.unitName || si.variant?.product?.baseUnit || null,
                        soldQuantity: parseFloat(String(si.quantity)) || 0,
                        deliveredQuantity: 0,
                        remainingToDeliver: parseFloat(String(si.quantity)) || 0,
                      }))
                  ).map((it) => (
                    <div key={it.saleItemId} className="flex items-center justify-between text-xs py-1">
                      <div className="flex-1">
                        <div className="font-medium text-foreground">{it.variantName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {locale === "bn" ? "বাকি আছে" : "Remaining"}: {it.remainingToDeliver} {it.unitName || ""}
                        </div>
                      </div>
                      <div className="w-24">
                        <Input
                          type="number"
                          min={0}
                          max={it.remainingToDeliver}
                          value={challanQuantities[it.saleItemId] ?? it.remainingToDeliver}
                          onChange={(e) => {
                            const val = Math.min(it.remainingToDeliver, Math.max(0, parseInt(e.target.value, 10) || 0));
                            setChallanQuantities((prev) => ({
                              ...prev,
                              [it.saleItemId]: val,
                            }));
                          }}
                          className="h-8 text-xs font-mono"
                          disabled={it.remainingToDeliver <= 0}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-foreground block mb-1">
                    {locale === "bn" ? "গাড়ির নম্বর" : "Vehicle Number"}
                  </label>
                  <Input
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="e.g. Dhaka Metro-Ka 12-3456"
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground block mb-1">
                    {locale === "bn" ? "চালকের নাম" : "Driver Name"}
                  </label>
                  <Input
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="e.g. Rafiqul Islam"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-foreground block mb-1">
                    {locale === "bn" ? "চালকের ফোন" : "Driver Phone"}
                  </label>
                  <Input
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="e.g. 01712345678"
                    className="h-8 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground block mb-1">
                    {locale === "bn" ? "নোট" : "Notes"}
                  </label>
                  <Input
                    value={challanNotes}
                    onChange={(e) => setChallanNotes(e.target.value)}
                    placeholder="Optional remarks"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowChallanModal(false)}
                  disabled={challanLoading}
                >
                  {strings.common.cancel}
                </Button>
                <Button type="submit" disabled={challanLoading}>
                  {challanLoading
                    ? locale === "bn" ? "তৈরি হচ্ছে..." : "Creating..."
                    : locale === "bn" ? "চালান তৈরি করুন" : "Create Challan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
