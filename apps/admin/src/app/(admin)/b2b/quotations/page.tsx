"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useModules } from "@/lib/auth-context";
import { useTranslation } from "@/i18n/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  FileText,
  Search,
  Plus,
  Printer,
  CheckCircle2,
  AlertCircle,
  Send,
  Check,
  XCircle,
  Eye,
  Trash2,
  Building2,
  Calendar,
} from "lucide-react";
import { formatMoney } from "@/lib/utils";

interface QuotationItem {
  id: string;
  quotationNumber: string;
  customerId: string;
  customer?: {
    id: string;
    name: string;
    phone: string;
    businessName?: string | null;
  };
  branchId: string;
  status: "draft" | "sent" | "accepted" | "converted" | "expired" | "cancelled";
  subtotalMinor: number;
  totalMinor: number;
  validUntil: string;
  notes?: string | null;
  items?: Array<{
    id: string;
    variantId: string;
    productUnitId?: string | null;
    quantity: string | number;
    unitPriceMinor: number;
    totalMinor: number;
    unitName?: string | null;
    variant?: {
      id: string;
      sku: string;
      product: { name: string; baseUnit?: string | null };
    };
  }>;
  createdAt: string;
}

interface CustomerOption {
  id: string;
  name: string;
  phone: string;
  businessName?: string | null;
  customerType?: string;
  customerGroupId?: string | null;
}

interface VariantOption {
  id: string;
  sku: string;
  priceMinor: number;
  product: {
    name: string;
    baseUnit?: string | null;
    units?: Array<{
      id: string;
      unitName: string;
      toBaseFactor: number | string;
    }>;
  };
}

export default function QuotationsPage() {
  const router = useRouter();
  const { apiFetch, hasPermission, user, currentBranch } = useAuth();
  const { activeModules, isModuleActive } = useModules();
  const { strings } = useTranslation();

  useEffect(() => {
    if (activeModules.length > 0 && !isModuleActive("b2b_wholesale")) {
      router.replace("/dashboard");
    }
  }, [activeModules, isModuleActive, router]);

  const [quotations, setQuotations] = useState<QuotationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [validDays, setValidDays] = useState("7");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [quoteLines, setQuoteLines] = useState<
    Array<{
      variantId: string;
      productUnitId: string | null;
      quantity: string;
      unitPrice: string;
    }>
  >([{ variantId: "", productUnitId: null, quantity: "1", unitPrice: "0" }]);

  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const fetchQuotations = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const queryParams = new URLSearchParams();
      if (statusFilter !== "ALL") queryParams.set("status", statusFilter);
      if (search) queryParams.set("search", search);

      const res = await apiFetch(`/quotations?${queryParams.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setQuotations(Array.isArray(json.data) ? json.data : []);
      } else {
        const err = await res.json().catch(() => null);
        setErrorMessage(err?.error?.message || "কোটেশন তালিকা লোড করা যায়নি");
      }
    } catch {
      setErrorMessage("নেটওয়ার্ক ত্রুটি");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search, statusFilter]);

  useEffect(() => {
    fetchQuotations();
  }, [fetchQuotations]);

  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);

  const loadCreateDependencies = async () => {
    try {
      const [custRes, prodRes, branchRes] = await Promise.all([
        apiFetch("/customers?limit=100"),
        apiFetch("/products?limit=100"),
        apiFetch("/branches"),
      ]);

      if (custRes.ok) {
        const custJson = await custRes.json();
        setCustomers(custJson.data?.items || custJson.data || []);
      }
      if (prodRes.ok) {
        const prodJson = await prodRes.json();
        const prods = Array.isArray(prodJson.data) ? prodJson.data : (prodJson.data?.items || []);
        const flatVariants: VariantOption[] = [];
        for (const p of prods) {
          for (const v of p.variants || []) {
            flatVariants.push({
              id: v.id,
              sku: v.sku,
              priceMinor: v.priceMinor,
              product: {
                name: p.name,
                baseUnit: p.baseUnit,
                units: p.units || [],
              },
            });
          }
        }
        setVariants(flatVariants);
      }
      if (branchRes.ok) {
        const branchJson = await branchRes.json();
        setBranches(Array.isArray(branchJson.data) ? branchJson.data : []);
      }
    } catch {}
  };

  const handleOpenCreate = () => {
    loadCreateDependencies();
    setSelectedCustomerId("");
    setValidDays("7");
    setQuoteNotes("");
    setQuoteLines([{ variantId: "", productUnitId: null, quantity: "1", unitPrice: "0" }]);
    setModalError(null);
    setShowCreateModal(true);
  };

  const handleLineVariantChange = (index: number, variantId: string) => {
    const v = variants.find((item) => item.id === variantId);
    setQuoteLines((prev) => {
      const copy = [...prev];
      copy[index].variantId = variantId;
      copy[index].productUnitId = null;
      copy[index].unitPrice = v ? (v.priceMinor / 100).toString() : "0";
      return copy;
    });
  };

  const handleLineUnitChange = (index: number, unitIdOrBase: string) => {
    setQuoteLines((prev) => {
      const copy = [...prev];
      const variant = variants.find((v) => v.id === copy[index].variantId);
      if (!variant) return copy;

      if (unitIdOrBase === "base") {
        copy[index].productUnitId = null;
        copy[index].unitPrice = (variant.priceMinor / 100).toString();
      } else {
        copy[index].productUnitId = unitIdOrBase;
        const u = variant.product?.units?.find((unit) => unit.id === unitIdOrBase);
        const factor = u ? parseFloat(String(u.toBaseFactor)) || 1 : 1;
        copy[index].unitPrice = ((variant.priceMinor * factor) / 100).toString();
      }
      return copy;
    });
  };

  const handleAddLine = () => {
    setQuoteLines((prev) => [
      ...prev,
      { variantId: "", productUnitId: null, quantity: "1", unitPrice: "0" },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (quoteLines.length <= 1) return;
    setQuoteLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      setModalError("অনুগ্রহ করে গ্রাহক নির্বাচন করুন");
      return;
    }

    const validLines = quoteLines.filter((l) => l.variantId && parseFloat(l.quantity) > 0);
    if (validLines.length === 0) {
      setModalError("কমপক্ষে একটি পণ্যের লাইন যোগ করুন");
      return;
    }

    try {
      setModalLoading(true);
      setModalError(null);

      const days = parseInt(validDays || "7", 10);
      const validUntil = new Date(Date.now() + (days || 7) * 86_400_000).toISOString();

      const items = validLines.map((l) => ({
        variantId: l.variantId,
        productUnitId: l.productUnitId || null,
        quantity: l.quantity,
        unitPriceMinor: Math.round(parseFloat(l.unitPrice || "0") * 100),
      }));

      const effectiveBranchId = currentBranch?.id || branches[0]?.id;
      if (!effectiveBranchId) {
        setModalError("ব্রাঞ্চ নির্বাচন করা সম্ভব হয়নি");
        return;
      }

      const payload = {
        customerId: selectedCustomerId,
        branchId: effectiveBranchId,
        validUntil,
        notes: quoteNotes.trim() || undefined,
        items,
      };

      const res = await apiFetch("/quotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setShowCreateModal(false);
        fetchQuotations();
      } else {
        const err = await res.json().catch(() => null);
        setModalError(err?.error?.message || "কোটেশন তৈরি ব্যর্থ হয়েছে");
      }
    } catch {
      setModalError("নেটওয়ার্ক ত্রুটি");
    } finally {
      setModalLoading(false);
    }
  };

  const handleStatusTransition = async (id: string, action: "send" | "accept" | "cancel") => {
    try {
      const res = await apiFetch(`/quotations/${id}/${action}`, { method: "POST" });
      if (res.ok) {
        fetchQuotations();
      } else {
        const err = await res.json().catch(() => null);
        alert(err?.error?.message || "পদক্ষেপ ব্যর্থ হয়েছে");
      }
    } catch {
      alert("নেটওয়ার্ক ত্রুটি");
    }
  };

  const getStatusBadge = (status: QuotationItem["status"]) => {
    switch (status) {
      case "draft":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground border">খসড়া (Draft)</span>;
      case "sent":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">প্রেরিত (Sent)</span>;
      case "accepted":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">গৃহীত (Accepted)</span>;
      case "converted":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">বিক্রয় সম্পন্ন (Converted)</span>;
      case "expired":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">মেয়াদোত্তীর্ণ (Expired)</span>;
      case "cancelled":
        return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-destructive/10 text-destructive border border-destructive/20">বাতিল (Cancelled)</span>;
      default:
        return status;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <FileText className="h-6 w-6 text-primary" />
            কোটেশন ও দরপত্র (Quotations)
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            পাইকারি গ্রাহকদের জন্য বিশেষ মূল্যসহ আনুষ্ঠানিক কোটেশন তৈরি, প্রিন্ট ও বিক্রয়ে রূপান্তর
          </p>
        </div>

        {hasPermission("quotation.manage") && (
          <Button onClick={handleOpenCreate} data-testid="create-quotation-btn" className="gap-2 shrink-0">
            <Plus className="h-4 w-4" />
            নতুন কোটেশন তৈরি
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 max-w-sm w-full">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="কোটেশন বা গ্রাহক খুঁজুন..."
            className="pl-9 h-9 text-sm"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
          {["ALL", "draft", "sent", "accepted", "converted", "expired"].map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "default" : "outline"}
              className="text-xs h-8 shrink-0"
              onClick={() => setStatusFilter(st)}
            >
              {st === "ALL" ? "সকল কোটেশন" : getStatusBadge(st as any)}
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

      {/* Quotations Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden" data-testid="quotations-table">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="font-semibold text-xs text-foreground">কোটেশন নং</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">গ্রাহক ও প্রতিষ্ঠান</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">তৈরির তারিখ</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">মেয়াদ শেষ</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-right">মোট পরিমাণ</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-center">অবস্থা</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-right">পদক্ষেপ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-muted-foreground text-sm">
                  কোটেশন লোড হচ্ছে...
                </TableCell>
              </TableRow>
            ) : quotations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-muted-foreground text-sm">
                  কোনো কোটেশন পাওয়া যায়নি
                </TableCell>
              </TableRow>
            ) : (
              quotations.map((q) => (
                <TableRow key={q.id} className="hover:bg-muted/30" data-testid="quotation-row">
                  <TableCell className="font-mono text-xs font-semibold text-foreground">
                    {q.quotationNumber}
                  </TableCell>
                  <TableCell className="text-sm">
                    <div className="font-medium text-foreground">
                      {q.customer?.businessName || q.customer?.name || "—"}
                    </div>
                    {q.customer?.businessName && q.customer?.name !== q.customer?.businessName && (
                      <div className="text-xs text-muted-foreground">
                        যোগাযোগ: {q.customer.name}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground font-mono">
                    {new Date(q.createdAt).toLocaleDateString("bn-BD")}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground font-mono">
                    {new Date(q.validUntil).toLocaleDateString("bn-BD")}
                  </TableCell>
                  <TableCell className="text-sm text-right font-mono font-bold text-foreground">
                    {formatMoney(q.totalMinor)}
                  </TableCell>
                  <TableCell className="text-center">
                    {getStatusBadge(q.status)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link href={`/b2b/quotations/${q.id}/print`} data-testid="print-quotation-link">
                        <Button size="sm" variant="outline" className="h-8 px-2 text-xs gap-1">
                          <Printer className="h-3.5 w-3.5" />
                          প্রিন্ট
                        </Button>
                      </Link>

                      {hasPermission("quotation.manage") && q.status === "draft" && (
                        <Button
                          size="sm"
                          variant="outline"
                          data-testid="mark-sent-btn"
                          className="h-8 px-2 text-xs gap-1 text-blue-600 dark:text-blue-400"
                          onClick={() => handleStatusTransition(q.id, "send")}
                        >
                          <Send className="h-3.5 w-3.5" />
                          পাঠান
                        </Button>
                      )}

                      {hasPermission("quotation.manage") && q.status === "sent" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 px-2 text-xs gap-1 text-emerald-600 dark:text-emerald-400"
                          onClick={() => handleStatusTransition(q.id, "accept")}
                        >
                          <Check className="h-3.5 w-3.5" />
                          গ্রহণ
                        </Button>
                      )}

                      {hasPermission("quotation.manage") && (q.status === "draft" || q.status === "sent") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs text-destructive hover:text-destructive"
                          onClick={() => handleStatusTransition(q.id, "cancel")}
                          title="বাতিল করুন"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Create Quotation Dialog */}
      <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <span>নতুন কোটেশন তৈরি করুন</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            {modalError && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="qCustomer" className="text-xs font-semibold">
                  গ্রাহক নির্বাচন করুন <span className="text-destructive">*</span>
                </Label>
                <select
                  id="qCustomer"
                  data-testid="quote-customer-select"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  required
                  className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">গ্রাহক নির্বাচন করুন...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.businessName ? `${c.businessName} (${c.name})` : c.name} — {c.phone}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="qValidDays" className="text-xs font-semibold">
                  মেয়াদ (দিন)
                </Label>
                <Input
                  id="qValidDays"
                  type="number"
                  min="1"
                  value={validDays}
                  onChange={(e) => setValidDays(e.target.value)}
                  placeholder="7"
                  className="h-9 text-sm font-mono"
                />
              </div>
            </div>

            {/* Items Table */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">পণ্য ও পরিমাণ তালিকা</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="add-quote-line-btn"
                  onClick={handleAddLine}
                  className="h-7 text-xs gap-1"
                >
                  <Plus className="h-3 w-3" /> লাইন যোগ করুন
                </Button>
              </div>

              <div className="border border-border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="text-xs">পণ্য</TableHead>
                      <TableHead className="text-xs w-32">ইউনিট</TableHead>
                      <TableHead className="text-xs w-24">পরিমাণ</TableHead>
                      <TableHead className="text-xs w-32 text-right">দর (৳)</TableHead>
                      <TableHead className="text-xs w-32 text-right">মোট (৳)</TableHead>
                      <TableHead className="text-xs w-10"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {quoteLines.map((line, idx) => {
                      const variant = variants.find((v) => v.id === line.variantId);
                      const units = variant?.product?.units || [];
                      const qty = parseFloat(line.quantity) || 0;
                      const price = parseFloat(line.unitPrice) || 0;
                      const lineTotal = Math.round(qty * price * 100);

                      return (
                        <TableRow key={idx}>
                          <TableCell className="p-2">
                            <select
                              value={line.variantId}
                              data-testid={`quote-line-variant-${idx}`}
                              onChange={(e) => handleLineVariantChange(idx, e.target.value)}
                              className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                              required
                            >
                              <option value="">পণ্য নির্বাচন করুন...</option>
                              {variants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.product?.name} ({v.sku})
                                </option>
                              ))}
                            </select>
                          </TableCell>

                          <TableCell className="p-2">
                            <select
                              value={line.productUnitId || "base"}
                              data-testid={`quote-line-unit-${idx}`}
                              onChange={(e) => handleLineUnitChange(idx, e.target.value)}
                              disabled={!variant || units.length === 0}
                              className="w-full h-8 rounded border border-input bg-background px-2 text-xs"
                            >
                              <option value="base">{variant?.product?.baseUnit || "বেস"}</option>
                              {units.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.unitName} (×{u.toBaseFactor})
                                </option>
                              ))}
                            </select>
                          </TableCell>

                          <TableCell className="p-2">
                            <Input
                              type="number"
                              step="any"
                              min="0.001"
                              data-testid={`quote-line-qty-${idx}`}
                              value={line.quantity}
                              onChange={(e) => {
                                const val = e.target.value;
                                setQuoteLines((prev) => {
                                  const copy = [...prev];
                                  copy[idx].quantity = val;
                                  return copy;
                                });
                              }}
                              className="h-8 text-xs font-mono"
                              required
                            />
                          </TableCell>

                          <TableCell className="p-2 text-right">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              data-testid={`quote-line-price-${idx}`}
                              value={line.unitPrice}
                              onChange={(e) => {
                                const val = e.target.value;
                                setQuoteLines((prev) => {
                                  const copy = [...prev];
                                  copy[idx].unitPrice = val;
                                  return copy;
                                });
                              }}
                              className="h-8 text-xs font-mono text-right"
                              required
                            />
                          </TableCell>

                          <TableCell className="p-2 text-right font-mono text-xs font-semibold">
                            {formatMoney(lineTotal)}
                          </TableCell>

                          <TableCell className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveLine(idx)}
                              disabled={quoteLines.length <= 1}
                              className="text-muted-foreground hover:text-destructive disabled:opacity-30"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="space-y-1.5 pt-2">
              <Label htmlFor="qNotes" className="text-xs font-semibold">
                নোট ও শর্তাবলী
              </Label>
              <Input
                id="qNotes"
                value={quoteNotes}
                onChange={(e) => setQuoteNotes(e.target.value)}
                placeholder="যেমন: ডেলিভারি খরচ অন্তর্ভুক্ত, অগ্রিম ২০% আবশ্যক"
                className="h-9 text-sm"
              />
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateModal(false)}
                disabled={modalLoading}
              >
                বাতিল
              </Button>
              <Button type="submit" data-testid="submit-quote-btn" disabled={modalLoading}>
                {modalLoading ? "তৈরি হচ্ছে..." : "কোটেশন তৈরি করুন"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
