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
import { DataTablePagination } from "@/components/common/data-table-pagination";
import {
  Users,
  Search,
  Plus,
  Eye,
  Edit2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { formatMoney } from "@/lib/utils";
import { CreateCustomerSchema } from "@universal-pos/shared";

interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  customerType?: string;
  businessName?: string | null;
  binNumber?: string | null;
  tradeLicenseNo?: string | null;
  contactPerson?: string | null;
  billingAddress?: string | null;
  deliveryAddress?: string | null;
  customerGroupId?: string | null;
  customerGroup?: { id: string; name: string; discountBp: number } | null;
  creditLimitMinor?: number;
  currentDueMinor?: number;
  totalSpentMinor: number;
  totalVisits: number;
  createdAt: string;
}

export default function CustomersPage() {
  const router = useRouter();
  const { apiFetch, hasPermission } = useAuth();
  const { strings, locale } = useTranslation();
  const { isModuleActive } = useModules();
  const isB2bActive = isModuleActive("b2b_wholesale");

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [customerGroups, setCustomerGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<string>("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [totalCount, setTotalCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    notes: "",
    creditLimit: "0",
    customerType: "retail",
    businessName: "",
    binNumber: "",
    tradeLicenseNo: "",
    contactPerson: "",
    billingAddress: "",
    deliveryAddress: "",
    customerGroupId: "",
  });
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState(false);

  useEffect(() => {
    if (isB2bActive) {
      apiFetch("/customer-groups")
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json?.data && Array.isArray(json.data)) {
            setCustomerGroups(json.data);
          }
        })
        .catch(() => {});
    }
  }, [apiFetch, isB2bActive]);

  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const queryParams = new URLSearchParams();
      if (search) queryParams.set("search", search);
      if (sortBy) queryParams.set("sortBy", sortBy);
      if (sortOrder) queryParams.set("sortOrder", sortOrder);
      queryParams.set("page", page.toString());
      queryParams.set("limit", pageSize.toString());

      const res = await apiFetch(`/customers?${queryParams.toString()}`);
      if (res.ok) {
        const json = await res.json();
        const items = Array.isArray(json.data) ? json.data : (json.data?.items || []);
        setCustomers(items);
        if (json.data?.meta) {
          setTotalCount(json.data.meta.total || 0);
        } else {
          setTotalCount(items.length);
        }
      } else {
        setErrorMessage(strings.common.error);
      }
    } catch {
      setErrorMessage(strings.common.error);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, search, sortBy, sortOrder, page, pageSize, strings.common.error]);

  useEffect(() => {
    const handler = setTimeout(() => {
      fetchCustomers();
    }, 250);
    return () => clearTimeout(handler);
  }, [fetchCustomers]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      name: "",
      phone: "",
      email: "",
      address: "",
      notes: "",
      creditLimit: "0",
      customerType: "retail",
      businessName: "",
      binNumber: "",
      tradeLicenseNo: "",
      contactPerson: "",
      billingAddress: "",
      deliveryAddress: "",
      customerGroupId: "",
    });
    setModalError(null);
    setModalSuccess(false);
    setShowModal(true);
  };

  const openEditModal = (c: CustomerRecord) => {
    setEditingId(c.id);
    setFormData({
      name: c.name,
      phone: c.phone,
      email: c.email || "",
      address: c.address || "",
      notes: c.notes || "",
      creditLimit: ((c.creditLimitMinor || 0) / 100).toString(),
      customerType: c.customerType || "retail",
      businessName: c.businessName || "",
      binNumber: c.binNumber || "",
      tradeLicenseNo: c.tradeLicenseNo || "",
      contactPerson: c.contactPerson || "",
      billingAddress: c.billingAddress || "",
      deliveryAddress: c.deliveryAddress || "",
      customerGroupId: c.customerGroupId || "",
    });
    setModalError(null);
    setModalSuccess(false);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const payload: any = {
      name: formData.name.trim(),
      phone: formData.phone.trim(),
      email: formData.email.trim() || undefined,
      address: formData.address.trim() || undefined,
      notes: formData.notes.trim() || undefined,
      creditLimitMinor: Math.max(0, Math.round((parseFloat(formData.creditLimit) || 0) * 100)),
    };

    if (isB2bActive) {
      payload.customerType = formData.customerType;
      if (formData.customerType === "business") {
        payload.businessName = formData.businessName.trim() || undefined;
        payload.binNumber = formData.binNumber.trim() || undefined;
        payload.tradeLicenseNo = formData.tradeLicenseNo.trim() || undefined;
        payload.contactPerson = formData.contactPerson.trim() || undefined;
        payload.billingAddress = formData.billingAddress.trim() || undefined;
        payload.deliveryAddress = formData.deliveryAddress.trim() || undefined;
        payload.customerGroupId = formData.customerGroupId || undefined;
      } else {
        payload.customerGroupId = null;
      }
    }

    if (!editingId) {
      const validation = CreateCustomerSchema.safeParse(payload);
      if (!validation.success) {
        setModalError(validation.error.errors[0]?.message || "Invalid customer data");
        return;
      }
    }

    try {
      setModalLoading(true);
      const url = editingId ? `/customers/${editingId}` : "/customers";
      const method = editingId ? "PATCH" : "POST";

      const res = await apiFetch(url, {
        method,
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setModalSuccess(true);
        setTimeout(() => {
          setShowModal(false);
          setModalSuccess(false);
          fetchCustomers();
        }, 800);
      } else {
        const errJson = await res.json().catch(() => ({}));
        setModalError(errJson.message || errJson.error?.message || "Failed to save customer");
      }
    } catch {
      setModalError(strings.common.error);
    } finally {
      setModalLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            <span>{strings.customers.title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            {strings.customers.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasPermission("customer.manage") && (
            <Button onClick={openCreateModal} className="h-9">
              <Plus className="h-4 w-4 mr-1.5" />
              <span>{strings.customers.addCustomer}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-card border border-border p-4 rounded-xl shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="max-w-md w-full relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={strings.customers.searchPlaceholder}
            className="pl-9 h-9 text-xs sm:text-sm"
          />
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <label htmlFor="customer-sort-select" className="text-xs text-muted-foreground whitespace-nowrap">
            {locale === "bn" ? "সাজান:" : "Sort:"}
          </label>
          <select
            id="customer-sort-select"
            aria-label={locale === "bn" ? "গ্রাহক সাজান" : "Sort customers"}
            value={`${sortBy}-${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split("-") as [string, "asc" | "desc"];
              setSortBy(sb);
              setSortOrder(so);
              setPage(1);
            }}
            className="h-9 px-2.5 text-xs rounded-md border border-input bg-background text-foreground"
          >
            <option value="createdAt-desc">{locale === "bn" ? "সর্বশেষ যুক্ত" : "Newest"}</option>
            <option value="name-asc">{locale === "bn" ? "নাম (A-Z)" : "Name (A-Z)"}</option>
            <option value="dueBalance-desc">{locale === "bn" ? "বাকি বেশি থেকে কম" : "Due (Highest first)"}</option>
            <option value="dueBalance-asc">{locale === "bn" ? "বাকি কম থেকে বেশি" : "Due (Lowest first)"}</option>
          </select>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs sm:text-sm font-medium">
          {errorMessage}
        </div>
      )}

      {/* Table */}
      <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{strings.customers.name}</TableHead>
              <TableHead className="w-36">{strings.customers.phone}</TableHead>
              <TableHead className="w-48">{strings.customers.email}</TableHead>
              <TableHead className="text-right w-24">{strings.customers.totalVisits}</TableHead>
              <TableHead className="text-right w-32">{strings.customers.totalSpent}</TableHead>
              <TableHead className="text-right w-36 text-amber-600 dark:text-amber-400 font-bold">{locale === "bn" ? "বকেয়া / বাকি" : "Due Balance"}</TableHead>
              <TableHead className="text-right w-28">{strings.common.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground text-xs sm:text-sm">
                  <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
                  {strings.common.loading}
                </TableCell>
              </TableRow>
            ) : customers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground text-xs sm:text-sm">
                  {strings.common.noData}
                </TableCell>
              </TableRow>
            ) : (
              customers.map((c) => {
                const displayName = c.name === "Walk-in Customer" ? strings.enums.customer.walkIn : c.name;
                const dueMinor = c.currentDueMinor || 0;
                return (
                  <TableRow
                    key={c.id}
                    onClick={() => router.push(`/customers/${c.id}`)}
                    className="cursor-pointer hover:bg-muted/30 h-[56px] transition-colors"
                  >
                    <TableCell className="font-semibold text-foreground text-xs sm:text-sm">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{displayName}</span>
                        {c.customerType === "business" && c.businessName && (
                          <span className="text-xs text-muted-foreground font-normal">
                            ({c.businessName})
                          </span>
                        )}
                        {c.customerGroup && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-primary/10 text-primary border border-primary/20">
                            {c.customerGroup.name}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-foreground font-semibold">
                      {c.phone}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {c.email || "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-xs sm:text-sm font-semibold text-foreground">
                      {c.totalVisits || 0}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums font-semibold text-foreground text-xs sm:text-sm">
                      {formatMoney(c.totalSpentMinor || 0)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums font-bold text-xs sm:text-sm">
                      {dueMinor > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {formatMoney(dueMinor)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground font-normal">৳0.00</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/customers/${c.id}`}>
                          <Button variant="ghost" size="sm" className="h-8 px-2 text-xs">
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            <span>{strings.common.details}</span>
                          </Button>
                        </Link>
                        {hasPermission("customer.manage") && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs"
                            onClick={() => openEditModal(c)}
                          >
                            <Edit2 className="h-3.5 w-3.5 mr-1" />
                            <span>{strings.common.edit}</span>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* Pagination */}
        <DataTablePagination
          page={page}
          pageSize={pageSize}
          total={totalCount}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Dialog */}
      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {editingId ? strings.customers.editCustomer : strings.customers.addCustomer}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            {modalSuccess && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs sm:text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{strings.customers.customerSaved}</span>
              </div>
            )}

            {modalError && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs sm:text-sm flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="custName" className="text-xs font-semibold">
                {strings.customers.name} <span className="text-destructive">*</span>
              </Label>
              <Input
                id="custName"
                value={formData.name}
                onChange={(e) => setFormData((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Tanvir Ahmed"
                required
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custPhone" className="text-xs font-semibold">
                {strings.customers.phone} <span className="text-destructive">*</span>
              </Label>
              <Input
                id="custPhone"
                value={formData.phone}
                onChange={(e) => setFormData((f) => ({ ...f, phone: e.target.value }))}
                placeholder="017xxxxxxxx"
                required
                className="h-9 text-sm font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custEmail" className="text-xs font-semibold">
                {strings.customers.email}
              </Label>
              <Input
                id="custEmail"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData((f) => ({ ...f, email: e.target.value }))}
                placeholder="user@example.com"
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custAddr" className="text-xs font-semibold">
                {strings.customers.address}
              </Label>
              <Input
                id="custAddr"
                value={formData.address}
                onChange={(e) => setFormData((f) => ({ ...f, address: e.target.value }))}
                placeholder={locale === "bn" ? "ঠিকানা লিখুন..." : "Address..."}
                className="h-9 text-sm"
              />
            </div>

            {isB2bActive && (
              <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">গ্রাহকের ধরন</Label>
                  <div className="flex items-center gap-4 text-sm">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="customerType"
                        value="retail"
                        checked={formData.customerType === "retail"}
                        onChange={() => setFormData((f) => ({ ...f, customerType: "retail" }))}
                        className="text-primary"
                      />
                      <span>খুচরা গ্রাহক</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="customerType"
                        value="business"
                        checked={formData.customerType === "business"}
                        onChange={() => setFormData((f) => ({ ...f, customerType: "business" }))}
                        className="text-primary"
                      />
                      <span>ব্যবসায়িক / পাইকারি</span>
                    </label>
                  </div>
                </div>

                {formData.customerType === "business" && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="custBizName" className="text-xs font-semibold">
                        প্রতিষ্ঠানের নাম (Business Name)
                      </Label>
                      <Input
                        id="custBizName"
                        value={formData.businessName}
                        onChange={(e) => setFormData((f) => ({ ...f, businessName: e.target.value }))}
                        placeholder="যেমন: রহমান টেক্সটাইল লিমিটেড"
                        className="h-9 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="custBin" className="text-xs font-semibold">
                          BIN নম্বর
                        </Label>
                        <Input
                          id="custBin"
                          value={formData.binNumber}
                          onChange={(e) => setFormData((f) => ({ ...f, binNumber: e.target.value }))}
                          placeholder="000000000-0000"
                          className="h-9 text-sm font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="custTrade" className="text-xs font-semibold">
                          ট্রেড লাইসেন্স
                        </Label>
                        <Input
                          id="custTrade"
                          value={formData.tradeLicenseNo}
                          onChange={(e) => setFormData((f) => ({ ...f, tradeLicenseNo: e.target.value }))}
                          placeholder="TL-xxxx"
                          className="h-9 text-sm font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="custContact" className="text-xs font-semibold">
                          যোগাযোগকারী ব্যক্তি
                        </Label>
                        <Input
                          id="custContact"
                          value={formData.contactPerson}
                          onChange={(e) => setFormData((f) => ({ ...f, contactPerson: e.target.value }))}
                          placeholder="নাম..."
                          className="h-9 text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="custGroup" className="text-xs font-semibold">
                          গ্রাহক গ্রুপ
                        </Label>
                        <select
                          id="custGroup"
                          value={formData.customerGroupId}
                          onChange={(e) => setFormData((f) => ({ ...f, customerGroupId: e.target.value }))}
                          className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                        >
                          <option value="">গ্রুপ নেই (সাধারণ)</option>
                          {customerGroups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="custDelivAddr" className="text-xs font-semibold">
                        ডেলিভারি ঠিকানা
                      </Label>
                      <Input
                        id="custDelivAddr"
                        value={formData.deliveryAddress}
                        onChange={(e) => setFormData((f) => ({ ...f, deliveryAddress: e.target.value }))}
                        placeholder="গুদাম বা ফ্যাক্টরির ঠিকানা..."
                        className="h-9 text-sm"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="custCreditLimit" className="text-xs font-semibold">
                {locale === "bn" ? "ক্রেডিট সীমা (টাকা / ৳)" : "Credit Limit (৳)"}
              </Label>
              <Input
                id="custCreditLimit"
                type="number"
                min="0"
                step="any"
                value={formData.creditLimit}
                onChange={(e) => setFormData((f) => ({ ...f, creditLimit: e.target.value }))}
                placeholder="0"
                className="h-9 text-sm font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                {locale === "bn" ? "০ মানে এই গ্রাহক বাকিতে কিনতে পারবেন না" : "0 means no credit allowed"}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custNotes" className="text-xs font-semibold">
                {strings.customers.notes}
              </Label>
              <Input
                id="custNotes"
                value={formData.notes}
                onChange={(e) => setFormData((f) => ({ ...f, notes: e.target.value }))}
                placeholder={locale === "bn" ? "মন্তব্য লিখুন..." : "Notes..."}
                className="h-9 text-sm"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowModal(false)}>
                {strings.common.cancel}
              </Button>
              <Button type="submit" disabled={modalLoading}>
                {modalLoading ? strings.common.loading : strings.common.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
