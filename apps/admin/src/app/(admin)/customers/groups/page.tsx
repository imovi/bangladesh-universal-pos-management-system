"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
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
  Users,
  Search,
  Plus,
  Edit2,
  Tag,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  DollarSign,
  Calendar,
  Percent,
} from "lucide-react";
import { formatMoney } from "@/lib/utils";

interface CustomerGroupItem {
  id: string;
  name: string;
  discountBp: number;
  creditDays: number;
  isActive: boolean;
  _count?: {
    customers: number;
  };
  createdAt: string;
}

interface ProductVariantItem {
  id: string;
  productId: string;
  name?: string | null;
  sku: string;
  priceMinor: number;
  product: {
    id: string;
    name: string;
    baseUnit?: string | null;
    units?: Array<{
      id: string;
      unitName: string;
      toBaseFactor: number | string;
    }>;
  };
}

interface GroupPriceRow {
  variantId: string;
  productUnitId: string | null;
  priceMinor: number;
}

export default function CustomerGroupsPage() {
  const { apiFetch, hasPermission } = useAuth();
  const { strings } = useTranslation();
  const { isModuleActive } = useModules();

  const [groups, setGroups] = useState<CustomerGroupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Group Form Dialog
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupFormData, setGroupFormData] = useState({
    name: "",
    discountPercent: "0",
    creditDays: "30",
    isActive: true,
  });
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Group Prices Dialog
  const [showPricesModal, setShowPricesModal] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<CustomerGroupItem | null>(null);
  const [variants, setVariants] = useState<ProductVariantItem[]>([]);
  const [priceOverrides, setPriceOverrides] = useState<Record<string, string>>({});
  const [pricesLoading, setPricesLoading] = useState(false);
  const [pricesError, setPricesError] = useState<string | null>(null);
  const [pricesSuccess, setPricesSuccess] = useState(false);

  const fetchGroups = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const res = await apiFetch("/customer-groups");
      if (res.ok) {
        const json = await res.json();
        setGroups(Array.isArray(json.data) ? json.data : []);
      } else {
        const err = await res.json().catch(() => null);
        setErrorMessage(err?.error?.message || "গ্রুপের তালিকা লোড করা যায়নি");
      }
    } catch {
      setErrorMessage("নেটওয়ার্ক সমস্যা হয়েছে");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const handleOpenCreate = () => {
    setEditingGroupId(null);
    setGroupFormData({
      name: "",
      discountPercent: "0",
      creditDays: "30",
      isActive: true,
    });
    setModalError(null);
    setShowGroupModal(true);
  };

  const handleOpenEdit = (g: CustomerGroupItem) => {
    setEditingGroupId(g.id);
    setGroupFormData({
      name: g.name,
      discountPercent: (g.discountBp / 100).toString(),
      creditDays: g.creditDays.toString(),
      isActive: g.isActive,
    });
    setModalError(null);
    setShowGroupModal(true);
  };

  const handleGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setModalLoading(true);
      setModalError(null);

      const discountBp = Math.round(parseFloat(groupFormData.discountPercent || "0") * 100);
      const creditDays = parseInt(groupFormData.creditDays || "0", 10);

      const payload = {
        name: groupFormData.name.trim(),
        discountBp: isNaN(discountBp) ? 0 : discountBp,
        creditDays: isNaN(creditDays) ? 0 : creditDays,
        isActive: groupFormData.isActive,
      };

      const url = editingGroupId ? `/customer-groups/${editingGroupId}` : "/customer-groups";
      const method = editingGroupId ? "PATCH" : "POST";

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setShowGroupModal(false);
        fetchGroups();
      } else {
        const err = await res.json().catch(() => null);
        setModalError(err?.error?.message || "গ্রুপ সংরক্ষণ ব্যর্থ হয়েছে");
      }
    } catch {
      setModalError("নেটওয়ার্ক সমস্যা হয়েছে");
    } finally {
      setModalLoading(false);
    }
  };

  const handleOpenPrices = async (g: CustomerGroupItem) => {
    setSelectedGroup(g);
    setShowPricesModal(true);
    setPricesLoading(true);
    setPricesError(null);
    setPricesSuccess(false);

    try {
      // 1. Fetch catalog products/variants
      const catRes = await apiFetch("/pos/catalog");
      let allVariants: ProductVariantItem[] = [];
      if (catRes.ok) {
        const catJson = await catRes.json();
        allVariants = catJson.data?.variants || [];
        setVariants(allVariants);
      }

      // 2. Fetch existing group prices
      const pricesRes = await apiFetch(`/customer-groups/${g.id}/prices`);
      if (pricesRes.ok) {
        const pricesJson = await pricesRes.json();
        const existing: GroupPriceRow[] = pricesJson.data || [];
        const map: Record<string, string> = {};
        for (const p of existing) {
          const key = p.productUnitId ? `${p.variantId}:${p.productUnitId}` : `${p.variantId}:base`;
          map[key] = (Number(p.priceMinor) / 100).toString();
        }
        setPriceOverrides(map);
      }
    } catch {
      setPricesError("মূল্য তালিকা লোড করা যায়নি");
    } finally {
      setPricesLoading(false);
    }
  };

  const handleSavePrices = async () => {
    if (!selectedGroup) return;
    try {
      setPricesLoading(true);
      setPricesError(null);

      const priceRows: Array<{ variantId: string; productUnitId: string | null; priceMinor: number }> = [];

      for (const [key, valStr] of Object.entries(priceOverrides)) {
        const trimmed = valStr.trim();
        if (!trimmed) continue;
        const val = parseFloat(trimmed);
        if (isNaN(val) || val <= 0) continue;

        const [variantId, unitPart] = key.split(":");
        const productUnitId = unitPart === "base" ? null : unitPart;
        priceRows.push({
          variantId,
          productUnitId,
          priceMinor: Math.round(val * 100),
        });
      }

      const res = await apiFetch(`/customer-groups/${selectedGroup.id}/prices`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: priceRows }),
      });

      if (res.ok) {
        setPricesSuccess(true);
        setTimeout(() => setPricesSuccess(false), 2500);
      } else {
        const err = await res.json().catch(() => null);
        setPricesError(err?.error?.message || "মূল্য তালিকা সংরক্ষণ ব্যর্থ হয়েছে");
      }
    } catch {
      setPricesError("নেটওয়ার্ক সমস্যা হয়েছে");
    } finally {
      setPricesLoading(false);
    }
  };

  const filteredGroups = groups.filter((g) =>
    g.name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href="/customers"
              className="text-muted-foreground hover:text-foreground text-xs flex items-center gap-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              গ্রাহক তালিকা
            </Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            গ্রাহক গ্রুপ ও পাইকারি মূল্য
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            পাইকারি গ্রাহকদের গ্রুপ নির্ধারণ, সাধারণ ছাড় ও পণ্যভিত্তিক বিশেষ মূল্য তালিকা
          </p>
        </div>

        {hasPermission("customer.manage") && (
          <Button onClick={handleOpenCreate} className="gap-2 shrink-0">
            <Plus className="h-4 w-4" />
            নতুন গ্রুপ যোগ করুন
          </Button>
        )}
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="গ্রুপের নাম দিয়ে খুঁজুন..."
            className="pl-9 h-9 text-sm"
          />
        </div>
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Groups Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden" data-testid="customer-groups-table">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="font-semibold text-xs text-foreground">গ্রুপের নাম</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">মূল্যছাড় (%)</TableHead>
              <TableHead className="font-semibold text-xs text-foreground">ক্রেডিট সময়সীমা</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-center">গ্রাহক সংখ্যা</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-center">অবস্থা</TableHead>
              <TableHead className="font-semibold text-xs text-foreground text-right">পদক্ষেপ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-muted-foreground text-sm">
                  গ্রুপের তালিকা লোড হচ্ছে...
                </TableCell>
              </TableRow>
            ) : filteredGroups.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-muted-foreground text-sm">
                  কোনো গ্রাহক গ্রুপ পাওয়া যায়নি
                </TableCell>
              </TableRow>
            ) : (
              filteredGroups.map((group) => (
                <TableRow key={group.id} className="hover:bg-muted/30">
                  <TableCell className="font-medium text-sm">
                    {group.name}
                  </TableCell>
                  <TableCell className="text-sm">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {(group.discountBp / 100).toFixed(2)}%
                    </span>
                  </TableCell>
                  <TableCell className="text-sm font-mono text-muted-foreground">
                    {group.creditDays} দিন
                  </TableCell>
                  <TableCell className="text-sm text-center font-mono">
                    {group._count?.customers ?? 0}
                  </TableCell>
                  <TableCell className="text-center">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        group.isActive
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                          : "bg-muted text-muted-foreground border border-border"
                      }`}
                    >
                      {group.isActive ? "সক্রিয়" : "নিষ্ক্রিয়"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1"
                        onClick={() => handleOpenPrices(group)}
                      >
                        <Tag className="h-3.5 w-3.5 text-primary" />
                        গ্রুপ মূল্য তালিকা
                      </Button>
                      {hasPermission("customer.manage") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0"
                          onClick={() => handleOpenEdit(group)}
                          title="সম্পাদন করুন"
                        >
                          <Edit2 className="h-3.5 w-3.5 text-muted-foreground" />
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

      {/* Group Create/Edit Dialog */}
      <Dialog open={showGroupModal} onOpenChange={setShowGroupModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {editingGroupId ? "গ্রাহক গ্রুপ সম্পাদন" : "নতুন গ্রাহক গ্রুপ"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleGroupSubmit} className="space-y-4 py-2">
            {modalError && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="grpName" className="text-xs font-semibold">
                গ্রুপের নাম <span className="text-destructive">*</span>
              </Label>
              <Input
                id="grpName"
                value={groupFormData.name}
                onChange={(e) => setGroupFormData((f) => ({ ...f, name: e.target.value }))}
                placeholder="যেমন: ডিলার, পাইকারি, করপোরেট"
                required
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="grpDisc" className="text-xs font-semibold flex items-center gap-1">
                <Percent className="h-3.5 w-3.5" />
                সাধারণ মূল্যছাড় (%)
              </Label>
              <Input
                id="grpDisc"
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={groupFormData.discountPercent}
                onChange={(e) => setGroupFormData((f) => ({ ...f, discountPercent: e.target.value }))}
                placeholder="যেমন: 5.00"
                className="h-9 text-sm font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                এই গ্রুপের আওতাধীন গ্রাহক ক্যাটালগ মূল্যে এই শতকরা হারে স্বয়ংক্রিয় ছাড় পাবেন।
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="grpCreditDays" className="text-xs font-semibold flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                ক্রেডিট বা বাকির মেয়াদ (দিন)
              </Label>
              <Input
                id="grpCreditDays"
                type="number"
                min="0"
                value={groupFormData.creditDays}
                onChange={(e) => setGroupFormData((f) => ({ ...f, creditDays: e.target.value }))}
                placeholder="যেমন: 30"
                className="h-9 text-sm font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                বাকিতে বিক্রয়ের সময় পরিশোধের নির্ধারিত তারিখ (dueDate) স্বয়ংক্রিয়ভাবে এই দিন যোগ করে নির্ধারিত হবে।
              </p>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="grpActive"
                checked={groupFormData.isActive}
                onChange={(e) => setGroupFormData((f) => ({ ...f, isActive: e.target.checked }))}
                className="rounded border-border text-primary focus:ring-primary h-4 w-4"
              />
              <Label htmlFor="grpActive" className="text-sm cursor-pointer select-none">
                গ্রুপটি সক্রিয় রাখুন
              </Label>
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowGroupModal(false)}
                disabled={modalLoading}
              >
                বাতিল
              </Button>
              <Button type="submit" disabled={modalLoading}>
                {modalLoading ? "সংরক্ষণ হচ্ছে..." : "সংরক্ষণ করুন"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Group Prices Modal */}
      <Dialog open={showPricesModal} onOpenChange={setShowPricesModal}>
        <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <Tag className="h-5 w-5 text-primary" />
              <span>{selectedGroup?.name} গ্রুপের বিশেষ মূল্য তালিকা</span>
            </DialogTitle>
            <p className="text-xs text-muted-foreground">
              নির্দিষ্ট পণ্য বা ইউনিটের জন্য বিশেষ মূল্য নির্ধারণ করুন। ফাঁকা রাখলে গ্রুপের সাধারণ ছাড় প্রযোজ্য হবে।
            </p>
          </DialogHeader>

          {pricesError && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{pricesError}</span>
            </div>
          )}

          {pricesSuccess && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>মূল্য তালিকা সফলভাবে সংরক্ষণ করা হয়েছে!</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto border border-border rounded-lg mt-2">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50 sticky top-0 bg-background z-10">
                  <TableHead className="text-xs font-semibold">পণ্য ও ভেরিয়েন্ট</TableHead>
                  <TableHead className="text-xs font-semibold">ইউনিট</TableHead>
                  <TableHead className="text-xs font-semibold text-right">ক্যাটালগ মূল্য (৳)</TableHead>
                  <TableHead className="text-xs font-semibold text-right w-44">গ্রুপ মূল্য (৳)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pricesLoading ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-10 text-muted-foreground text-sm">
                      পণ্য ও মূল্য লোড হচ্ছে...
                    </TableCell>
                  </TableRow>
                ) : variants.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-10 text-muted-foreground text-sm">
                      কোনো পণ্য পাওয়া যায়নি
                    </TableCell>
                  </TableRow>
                ) : (
                  variants.map((variant) => {
                    const baseKey = `${variant.id}:base`;
                    const units = variant.product?.units || [];

                    return (
                      <React.Fragment key={variant.id}>
                        {/* Base variant row */}
                        <TableRow className="hover:bg-muted/20">
                          <TableCell className="text-sm font-medium">
                            <div>{variant.product?.name}</div>
                            <div className="text-xs text-muted-foreground font-mono">
                              {variant.name ? `${variant.name} (${variant.sku})` : variant.sku}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {variant.product?.baseUnit || "বেস"}
                          </TableCell>
                          <TableCell className="text-sm text-right font-mono">
                            {formatMoney(variant.priceMinor)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={priceOverrides[baseKey] || ""}
                              onChange={(e) =>
                                setPriceOverrides((prev) => ({
                                  ...prev,
                                  [baseKey]: e.target.value,
                                }))
                              }
                              placeholder="বিশেষ মূল্য..."
                              className="h-8 text-xs font-mono text-right"
                            />
                          </TableCell>
                        </TableRow>

                        {/* Additional units rows */}
                        {units.map((u) => {
                          const unitKey = `${variant.id}:${u.id}`;
                          const factor = parseFloat(String(u.toBaseFactor)) || 1;
                          const derivedCatalog = Math.round(variant.priceMinor * factor);

                          return (
                            <TableRow key={u.id} className="bg-muted/10 hover:bg-muted/20">
                              <TableCell className="text-xs pl-8 text-muted-foreground">
                                └ {variant.product?.name} ({u.unitName})
                              </TableCell>
                              <TableCell className="text-xs font-medium text-primary">
                                {u.unitName} (×{factor})
                              </TableCell>
                              <TableCell className="text-xs text-right font-mono text-muted-foreground">
                                {formatMoney(derivedCatalog)}
                              </TableCell>
                              <TableCell className="text-right">
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={priceOverrides[unitKey] || ""}
                                  onChange={(e) =>
                                    setPriceOverrides((prev) => ({
                                      ...prev,
                                      [unitKey]: e.target.value,
                                    }))
                                  }
                                  placeholder="ইউনিট মূল্য..."
                                  className="h-8 text-xs font-mono text-right"
                                />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </React.Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          <DialogFooter className="pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPricesModal(false)}
              disabled={pricesLoading}
            >
              বন্ধ করুন
            </Button>
            <Button onClick={handleSavePrices} disabled={pricesLoading}>
              {pricesLoading ? "সংরক্ষণ হচ্ছে..." : "মূল্য তালিকা সংরক্ষণ করুন"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
