"use client";
import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslations } from 'next-intl';
import CardBox from "@/components/shared/CardBox";
import { Button, Badge, Table, Modal, Alert, Select, Label, TextInput, Spinner } from "flowbite-react";
import {
  IconRefresh,
  IconEye,
  IconCreditCard,
  IconQrcode,
  IconCheck,
  IconX, IconDownload, IconPrinter
} from "@tabler/icons-react";
import DefaultSpinner from "@/components/ui-components/Spinner/DefaultSpinner";
import { printHtml } from "@/lib/print-html";
import SnookerTransactionEditor from "@/components/transactions/SnookerTransactionEditor";

interface TableSession {
  id: number;
  tableId: number;
  tableName: string | null;
  customerName: string;
  customerPhone: string | null;
  customerId: number | null;
  payerName: string | null;
  payerPhone: string | null;
  pricingPackageId: string | null;
  startTime: string;
  endTime: string | null;
  plannedDuration: number;
  actualDuration: number | null;
  totalCost: string | null;
  status: string;
  sessionRating: number | null;
  fnbOrderCount: number;
}

interface FnbOrderItem {
  id: number;
  itemId: number;
  itemName: string | null;
  itemDescription: string | null;
  categoryName: string | null;
  quantity: number;
  unitPrice: string;
  subtotal: string;
  unit: string | null;
}

interface FnbOrder {
  id: number;
  orderNumber: string;
  tableId: number | null;
  tableName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  subtotal: string;
  tax: string;
  total: string;
  status: string;
  staffId: number | null;
  staffName: string | null;
  notes: string | null;
  createdAt: string;
  items: FnbOrderItem[];
}

interface Payment {
  id: number;
  transactionNumber: string;
  transactionId: string | null;
  midtransOrderId: string | null;
  amount: string;
  totalAmount: string;
  tableAmount: string;
  fnbAmount: string;
  discountAmount: string;
  calculatedAmount?: string | null;
  roundOffAmount?: string | null;
  manualOverrideAmount?: string | null;
  adjustmentReason?: string | null;
  taxAmount: string;
  currency: string;
  paymentMethod: string | null;
  status: string;
  midtransResponse: string | null;
  createdAt: string;
  updatedAt: string;
  customerName: string | null;
  customerPhone: string | null;
  customerId?: number | null;
  amountReceived?: number;
  outstandingAmount?: number;
  tableSessions: TableSession[];
  fnbOrders: FnbOrder[];
}

const TransactionsPage = () => {
  const sessionHook = useSession();
  const { data: session, status } = sessionHook || { data: null, status: 'loading' };
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations();
  const tAlerts = useTranslations('Alerts');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [filteredPayments, setFilteredPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [showPrintLanguageModal, setShowPrintLanguageModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [alert, setAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [taxSettings, setTaxSettings] = useState({
    enabled: false,
    percentage: 0,
    name: 'GST',
    applyToTables: false,
    applyToFnb: true
  });
  const [storeSettings, setStoreSettings] = useState({
    store_name: '',
    store_address: '',
    store_phone: '',
    store_notes: ''
  });

  // Filter states
  const [statusFilter, setStatusFilter] = useState<string>(() => searchParams.get('status') || 'all');
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('q') || '');
  const [dateFilter, setDateFilter] = useState<string>(() => searchParams.get('date') || 'today');
  const [tableFilter, setTableFilter] = useState<string>(() => searchParams.get('table') || 'all');
  const [methodFilter, setMethodFilter] = useState<string>(() => searchParams.get('method') || 'all');
  const [dateFrom, setDateFrom] = useState<string>(() => searchParams.get('from') || '');
  const [dateTo, setDateTo] = useState<string>(() => searchParams.get('to') || '');
  const [pageSize, setPageSize] = useState<number>(() => {
    const value = Number(searchParams.get('size') || 25);
    return [10, 25, 50, 100].includes(value) ? value : 25;
  });
  const [currentPage, setCurrentPage] = useState<number>(() => Math.max(1, Number(searchParams.get('page') || 1) || 1));

  // Keep every list control in the URL so refreshes and shared links restore the same view.
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    const values: Record<string, string> = {
      status: statusFilter, date: dateFilter, method: methodFilter, table: tableFilter,
      q: searchTerm, from: dateFrom, to: dateTo, size: String(pageSize), page: String(currentPage),
    };
    const defaults: Record<string, string> = {
      status: 'all', date: 'today', method: 'all', table: 'all',
      q: '', from: '', to: '', size: '25', page: '1',
    };
    Object.entries(values).forEach(([key, value]) => {
      if (!value || value === defaults[key]) params.delete(key);
      else params.set(key, value);
    });
    const query = params.toString();
    const nextUrl = query ? pathname + '?' + query : pathname;
    const currentUrl = window.location.pathname + window.location.search;
    if (nextUrl !== currentUrl) router.replace(nextUrl, { scroll: false });
  }, [statusFilter, dateFilter, methodFilter, tableFilter, searchTerm, dateFrom, dateTo, pageSize, currentPage, pathname, router, searchParams]);

  // Redirect if not authenticated
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
    }
  }, [status, router]);

  // Fetch payments
  const fetchPayments = async () => {
    setRefreshing(true);
    try {
      const response = await fetch('/api/payments', { cache: 'no-store' });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        throw new Error(detail || `Payments request failed (HTTP ${response.status}).`);
      }
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Payments API returned an invalid response.');
      setPayments(data);
      return true;
    } catch (error) {
      console.error('Failed to fetch payments:', error);
      showAlert('error', error instanceof Error ? error.message : tAlerts('failedToLoadPayments'));
      return false;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (session) {
      fetchPayments();
      fetchTaxSettings();
      fetchStoreSettings();
    }
  }, [session]);

  const fetchTaxSettings = async () => {
    try {
      const response = await fetch('/api/settings/tax/client');
      if (response.ok) {
        const settings = await response.json();
        setTaxSettings(settings);
      }
    } catch (error) {
      console.error('Failed to fetch tax settings:', error);
    }
  };

  const fetchStoreSettings = async () => {
    try {
      const response = await fetch('/api/admin/settings');
      if (response.ok) {
        const data = await response.json();
        const s = data.settings || {};
        setStoreSettings({
          store_name: (s.store_name || '').trim(),
          store_address: (s.store_address || '').trim(),
          store_phone: (s.store_phone || '').trim(),
          store_notes: (s.store_notes || '').trim()
        });
      }
    } catch (error) {
      console.error('Failed to fetch store settings:', error);
    }
  };

  // Apply filters
  useEffect(() => {
    let filtered = payments;

    // Status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(payment => payment.status === statusFilter);
    }

    // Table filter
    if (tableFilter !== 'all') filtered = filtered.filter(payment => payment.tableSessions.some(item => String(item.tableId) === tableFilter));

    // Search filter
    if (searchTerm) {
      const query = searchTerm.toLowerCase();
      filtered = filtered.filter(payment =>
        (payment.transactionNumber || '').toLowerCase().includes(query) ||
        (payment.transactionId || '').toLowerCase().includes(query) ||
        (payment.midtransOrderId || '').toLowerCase().includes(query) ||
        (payment.customerName || '').toLowerCase().includes(query) ||
        (payment.customerPhone || '').toLowerCase().includes(query) ||
        payment.tableSessions.some((item) =>
          item.customerName.toLowerCase().includes(query) ||
          (item.customerPhone || '').toLowerCase().includes(query) ||
          (item.payerName || '').toLowerCase().includes(query) ||
          (item.payerPhone || '').toLowerCase().includes(query)
        ) ||
        (payment.paymentMethod || '').toLowerCase().includes(query)
      );
    }

    // Payment method filter
    if (methodFilter !== 'all') {
      filtered = filtered.filter(payment => {
        const method = (payment.paymentMethod || '').toLowerCase();
        return methodFilter === 'unrecorded' ? !method : method === methodFilter;
      });
    }

    // Date filter follows the same Asia/Kolkata session date used by the grouped list.
    const todayKey = getSessionDateKey(new Date().toISOString());
    const shiftDateKey = (dateKey: string, days: number) => {
      const [year, month, day] = dateKey.split('-').map(Number);
      const shifted = new Date(Date.UTC(year, month - 1, day + days));
      return [shifted.getUTCFullYear(), String(shifted.getUTCMonth() + 1).padStart(2, '0'), String(shifted.getUTCDate()).padStart(2, '0')].join('-');
    };
    let rangeStart = todayKey;
    let rangeEnd = todayKey;

    switch (dateFilter) {
      case 'yesterday':
        rangeStart = rangeEnd = shiftDateKey(todayKey, -1);
        break;
      case 'last3':
        rangeStart = shiftDateKey(todayKey, -2);
        break;
      case 'last7':
        rangeStart = shiftDateKey(todayKey, -6);
        break;
      case 'last15':
        rangeStart = shiftDateKey(todayKey, -14);
        break;
      case 'last30':
        rangeStart = shiftDateKey(todayKey, -29);
        break;
      case 'custom':
        rangeStart = dateFrom || '';
        rangeEnd = dateTo || '';
        break;
      case 'today':
      default:
        break;
    }

    if (dateFilter !== 'custom' || dateFrom || dateTo) {
      filtered = filtered.filter(payment => {
        const sessionDates = payment.tableSessions.length
          ? payment.tableSessions.map(item => getSessionDateKey(item.startTime))
          : [getSessionDateKey(payment.createdAt)];
        return sessionDates.some(dateKey =>
          (!rangeStart || dateKey >= rangeStart) && (!rangeEnd || dateKey <= rangeEnd)
        );
      });
    }

    setFilteredPayments(filtered);
  }, [payments, statusFilter, searchTerm, dateFilter, methodFilter, dateFrom, dateTo, tableFilter]);

  const showAlert = (type: 'success' | 'error', message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 5000);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge color="warning">{t('Transactions.statuses.pending')}</Badge>;
      case 'partial':
        return <Badge color="info">Partially paid</Badge>;
      case 'completed':
        return <Badge color="success">Paid</Badge>;
      case 'failed':
        return <Badge color="failure">{t('Transactions.statuses.failed')}</Badge>;
      case 'cancelled':
        return <Badge color="gray">{t('Transactions.statuses.cancelled')}</Badge>;
      default:
        return <Badge color="gray">{t('Transactions.statuses.unknown')}</Badge>;
    }
  };

  const formatCurrency = (amount: string) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 0,
    }).format(parseFloat(amount));
  };

  const formatDateTime = (dateString: string) => {
    return new Date(dateString).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatSessionTime = (dateString: string | null) => !dateString ? '—' : new Date(dateString).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
  const getSessionDateKey = (dateString: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(dateString));
  const formatSessionDate = (dateKey: string) => { const [year, month, day] = dateKey.split('-').map(Number); return new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }); };
  const availableTables = Array.from(new Map(payments.flatMap(payment => payment.tableSessions.map(item => [String(item.tableId), { id: String(item.tableId), name: item.tableName || ('Table ' + item.tableId) }] as const))).values()).sort((a, b) => a.name.localeCompare(b.name));
  const groupedTransactions = filteredPayments.reduce<Record<string, Array<{ payment: Payment; tableSession: TableSession | null }>>>((groups, payment) => { const rows = payment.tableSessions.length ? payment.tableSessions.map(tableSession => ({ payment, tableSession })) : payment.fnbOrders.length ? [{ payment, tableSession: null }] : []; rows.forEach(row => { const key = getSessionDateKey(row.tableSession?.startTime || row.payment.createdAt); (groups[key] ||= []).push(row); }); return groups; }, {});
  // Paginate individual transaction rows while keeping their date grouping intact.
  const sortedTransactionRows = Object.entries(groupedTransactions)
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
    .flatMap(([dateKey, rows]) => rows
      .sort((a, b) => new Date(a.tableSession?.startTime || a.payment.createdAt).getTime() - new Date(b.tableSession?.startTime || b.payment.createdAt).getTime())
      .map(row => ({ dateKey, ...row })));
  const totalPages = Math.max(1, Math.ceil(sortedTransactionRows.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pageStart = sortedTransactionRows.length === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const pageEnd = Math.min(safeCurrentPage * pageSize, sortedTransactionRows.length);
  const paginatedGroupedTransactions = sortedTransactionRows
    .slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize)
    .reduce<Record<string, Array<{ payment: Payment; tableSession: TableSession | null }>>>((groups, row) => {
      (groups[row.dateKey] ||= []).push({ payment: row.payment, tableSession: row.tableSession });
      return groups;
    }, {});


  const handlePayment = async (paymentId: number) => {
    if (processingPayment) return;
    const amount = Number(paymentAmount);
    const outstanding = Number(selectedPayment?.outstandingAmount ?? selectedPayment?.totalAmount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding + 0.01) {
      showAlert('error', 'Enter a payment amount within the outstanding balance.');
      return;
    }

    setProcessingPayment(true);
    try {
      const response = await fetch('/api/payments/receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedPayment?.customerId || null,
          amount,
          method: paymentMethod,
          allocations: [{ paymentId, amount }],
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to record receipt.');
      }

      const refreshed = await fetchPayments();
      setShowPaymentModal(false);
      showAlert(
        refreshed ? 'success' : 'error',
        refreshed
          ? 'Receipt recorded and invoice balance updated.'
          : 'Receipt was recorded, but the transaction list could not refresh. Please refresh the page.',
      );
    } catch (error) {
      showAlert('error', error instanceof Error ? error.message : tAlerts('failedToProcessPayment'));
    } finally {
      setProcessingPayment(false);
    }
  };

  // Auto-open payment modal when redirected from checkout with paymentId param
  useEffect(() => {
    const paymentId = searchParams.get('paymentId');
    if (paymentId && payments.length > 0) {
      const payment = payments.find(p => p.id === parseInt(paymentId));
      if (payment) {
        setSelectedPayment(payment);
        setShowPaymentModal(true);
        // Clean up the URL param
        const params = new URLSearchParams(window.location.search);
        params.delete("paymentId");
        const query = params.toString();
        router.replace(query ? window.location.pathname + "?" + query : window.location.pathname, { scroll: false });
      }
    }
  }, [payments, searchParams]);

  const openPaymentModal = (payment: Payment) => {
    setSelectedPayment(payment);
    setPaymentAmount(String(payment.outstandingAmount ?? payment.totalAmount));
    setPaymentMethod('cash');
    setShowPaymentModal(true);
  };

  const openDetailModal = (payment: Payment) => {
    setSelectedPayment(payment);
    setShowDetailModal(true);
  };

  const showPrintLanguageSelection = (payment: Payment) => {
    setSelectedPayment(payment);
    setShowPrintLanguageModal(true);
  };

  const printReceipt = (payment: Payment) => {
    const receiptHtml = generateReceiptHTML(payment);
    setShowPrintLanguageModal(false);
    printHtml(receiptHtml).catch((error) => {
      console.error('Failed to print receipt', error);
    });
  };

  const generateReceiptHTML = (payment: Payment): string => {
    const taxLabel = taxSettings.enabled ? `${taxSettings.name} (${taxSettings.percentage}%)` : 'Tax';
    const storeName = storeSettings.store_name || 'THE HIT HUB';
    const receiptTranslations = {
      title: storeName.toUpperCase(), subtitle: 'Receipt', transaction: 'Transaction', date: 'Date',
      customer: 'Customer', phone: 'Phone', status: 'Status', tableSessions: 'TABLE SESSIONS',
      table: 'Table', minutes: 'min', foodBeverage: 'FOOD & BEVERAGE', notes: 'Notes',
      paymentSummary: 'PAYMENT SUMMARY', tableAmount: 'Table Amount', fnbAmount: 'F&B Amount',
      discount: 'Discount', tax: taxLabel, total: 'TOTAL', walkInCustomer: 'Walk-in Customer',
      thankYou: 'Thank you for visiting!', businessName: storeName, generated: 'Generated',
      pending: 'PENDING', success: 'SUCCESS', failed: 'FAILED', cancelled: 'CANCELLED'
    };
    const customerName = payment.customerName ||
      payment.tableSessions[0]?.customerName ||
      payment.fnbOrders[0]?.customerName ||
      receiptTranslations.walkInCustomer;

    const customerPhone = payment.customerPhone ||
      payment.tableSessions[0]?.customerPhone ||
      payment.fnbOrders[0]?.customerPhone;

    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Receipt - ${payment.transactionNumber}</title>
        <style>
          @page {
            size: 80mm auto;
            margin: 0;
          }
          body {
            font-family: 'Courier New', monospace;
            width: 72mm;
            max-width: 72mm;
            box-sizing: border-box;
            margin: 0 auto;
            padding: 10px;
            font-size: 12px;
            line-height: 1.4;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .header {
            text-align: center;
            border-bottom: 2px dashed #000;
            padding-bottom: 10px;
            margin-bottom: 10px;
          }
          .header h1 {
            margin: 0;
            font-size: 16px;
            font-weight: bold;
          }
          .header p {
            margin: 2px 0;
            font-size: 10px;
          }
          .transaction-info {
            margin-bottom: 10px;
          }
          .transaction-info p {
            margin: 2px 0;
          }
          .section {
            margin: 10px 0;
            border-bottom: 1px dashed #000;
            padding-bottom: 8px;
          }
          .section:last-child {
            border-bottom: none;
          }
          .section h3 {
            margin: 0 0 5px 0;
            font-size: 12px;
            font-weight: bold;
          }
          .item-row {
            display: flex;
            justify-content: space-between;
            margin: 2px 0;
          }
          .item-name {
            flex: 1;
            margin-right: 10px;
          }
          .item-price {
            text-align: right;
            min-width: 60px;
          }
          .total-row {
            display: flex;
            justify-content: space-between;
            font-weight: bold;
            margin: 5px 0 2px 0;
            border-top: 1px solid #000;
            padding-top: 3px;
          }
          .subtotal-row {
            display: flex;
            justify-content: space-between;
            margin: 2px 0;
          }
          .footer {
            text-align: center;
            margin-top: 15px;
            font-size: 10px;
            border-top: 2px dashed #000;
            padding-top: 10px;
          }
          @media print {
            html, body {
              width: 80mm;
            }
            body {
              margin: 0;
              padding: 4mm;
            }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${receiptTranslations.title}</h1>
          ${storeSettings.store_address ? `<p>${storeSettings.store_address}</p>` : ''}
          ${storeSettings.store_phone ? `<p>${storeSettings.store_phone}</p>` : ''}
          <p>${receiptTranslations.subtitle}</p>
          <p style="font-size:13px; font-weight:bold; margin-top:4px">${receiptTranslations.transaction}: ${payment.transactionNumber}</p>
          <p>${receiptTranslations.date}: ${formatDateTime(payment.createdAt)}</p>
        </div>

        <div class="transaction-info">
          <p><strong>${receiptTranslations.customer}:</strong> ${customerName}</p>
          ${customerPhone ? `<p><strong>${receiptTranslations.phone}:</strong> ${customerPhone}</p>` : ''}
          <p><strong>${receiptTranslations.status}:</strong> ${receiptTranslations[payment.status as keyof typeof receiptTranslations] || payment.status.toUpperCase()}</p>
        </div>

        ${payment.tableSessions.length > 0 ? `
          <div class="section">
            <h3>${receiptTranslations.tableSessions}</h3>
            ${payment.tableSessions.map(session => `
              <div class="item-row">
                <div class="item-name">
                  ${session.tableName || `${receiptTranslations.table} ${session.tableId}`}<br>
                  <small>${Math.round(session.actualDuration || session.plannedDuration)} ${receiptTranslations.minutes}</small>
                </div>
                <div class="item-price">${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(session.totalCost || '0'))}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${payment.fnbOrders.length > 0 ? `
          <div class="section">
            <h3>${receiptTranslations.foodBeverage}</h3>
            ${payment.fnbOrders.map(order => `
              ${order.items.map(item => `
                <div class="item-row">
                  <div class="item-name">
                    ${item.quantity}x ${item.itemName}
                    ${item.itemDescription ? `<br><small>${item.itemDescription}</small>` : ''}
                  </div>
                  <div class="item-price">${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(item.subtotal))}</div>
                </div>
              `).join('')}
              ${order.notes ? `<p><small><em>${receiptTranslations.notes}: ${order.notes}</em></small></p>` : ''}
            `).join('')}
          </div>
        ` : ''}

        <div class="section">
          <h3>${receiptTranslations.paymentSummary}</h3>
          ${parseFloat(payment.tableAmount) > 0 ? `
            <div class="subtotal-row">
              <span>${receiptTranslations.tableAmount}:</span>
              <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.tableAmount))}</span>
            </div>
          ` : ''}
          ${parseFloat(payment.fnbAmount) > 0 ? `
            <div class="subtotal-row">
              <span>${receiptTranslations.fnbAmount}:</span>
              <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.fnbAmount))}</span>
            </div>
          ` : ''}
          ${payment.calculatedAmount !== null && payment.calculatedAmount !== undefined ? `
            <div class="subtotal-row">
              <span>Calculated before adjustments:</span>
              <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.calculatedAmount))}</span>
            </div>
          ` : ''}
          ${parseFloat(payment.discountAmount) > 0 ? `
            <div class="subtotal-row">
              <span>${receiptTranslations.discount}:</span>
              <span>-${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.discountAmount))}</span>
            </div>
          ` : ''}
          ${parseFloat(payment.roundOffAmount || '0') !== 0 ? `
            <div class="subtotal-row">
              <span>Round-off:</span>
              <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.roundOffAmount || '0'))}</span>
            </div>
          ` : ''}
          ${payment.manualOverrideAmount !== null && payment.manualOverrideAmount !== undefined ? `
            <div class="subtotal-row">
              <span>Manual final amount:</span>
              <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.manualOverrideAmount))}</span>
            </div>
          ` : ''}
          ${parseFloat(payment.taxAmount) > 0 ? `
            <div class="subtotal-row">
              <span>${receiptTranslations.tax}:</span>
              <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.taxAmount))}</span>
            </div>
          ` : ''}
          <div class="total-row">
            <span>${receiptTranslations.total}:</span>
            <span>${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(parseFloat(payment.totalAmount))}</span>
          </div>
        </div>

        <div class="footer">
          <p>${receiptTranslations.thankYou}</p>
          ${storeSettings.store_notes ? `<p style="margin-top:4px">${storeSettings.store_notes}</p>` : ''}
          <p>${receiptTranslations.businessName}</p>
          <p>${receiptTranslations.generated}: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
        </div>
      </body>
      </html>
    `;
  };

  if (status === "loading" || loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <DefaultSpinner />
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="flex justify-center items-center h-64">
        <DefaultSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Alert */}
      {alert && (
        <Alert color={alert.type} className="mb-4">
          {alert.message}
        </Alert>
      )}

      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-dark dark:text-white">
            {t('Transactions.title')}
          </h1>
          <p className="text-bodytext mt-1">
            {t('Transactions.subtitle')}
          </p>
        </div>
        <div className="flex gap-3">
          <Button
            color="secondary"
            size="sm"
            onClick={() => void fetchPayments()}
            disabled={refreshing}
          >
            <IconRefresh className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : t('Transactions.refresh')}
          </Button>
          <Button
            color="primary"
            size="sm"
          >
            <IconDownload className="w-4 h-4 mr-2" />
            {t('Transactions.export')}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <CardBox>
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4 mb-4">
          <div>
            <Label htmlFor="status-filter" value={t('Transactions.filters.status')} />
            <Select id="status-filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
              <option value="all">{t('Transactions.filters.allStatus')}</option>
              <option value="pending">{t('Transactions.statuses.pending')}</option>
              <option value="partial">Partially paid</option>
              <option value="completed">Paid</option>
              <option value="failed">{t('Transactions.statuses.failed')}</option>
              <option value="cancelled">{t('Transactions.statuses.cancelled')}</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="date-filter" value={t('Transactions.filters.dateRange')} />
            <Select id="date-filter" value={dateFilter} onChange={(e) => { setDateFilter(e.target.value); setCurrentPage(1); if (e.target.value !== 'custom') { setDateFrom(''); setDateTo(''); } }}>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="last3">Last 3 days</option>
              <option value="last7">Last 7 days</option>
              <option value="last15">Last 15 days</option>
              <option value="last30">Last 30 days</option>
              <option value="custom">Custom</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="method-filter" value="Payment method" />
            <Select id="method-filter" value={methodFilter} onChange={(e) => { setMethodFilter(e.target.value); setCurrentPage(1); }}>
              <option value="all">All methods</option>
              <option value="cash">Cash</option>
              <option value="gpay">GPay</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="online">Online</option>
              <option value="unrecorded">Not specified</option>
            </Select>
          </div>
          {dateFilter === 'custom' && <>
            <div>
              <Label htmlFor="date-from" value="Start date" />
              <TextInput id="date-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }} />
            </div>
            <div>
              <Label htmlFor="date-to" value="End date" />
              <TextInput id="date-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }} />
            </div>
          </>}
          <div>
            <Label htmlFor="table-filter" value="Table" />
            <Select id="table-filter" value={tableFilter} onChange={(e) => { setTableFilter(e.target.value); setCurrentPage(1); }}><option value="all">All tables</option>{availableTables.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</Select>
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="search" value={t('Transactions.filters.search')} />
            <TextInput id="search" placeholder={t('Transactions.filters.searchPlaceholder')} value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} />
          </div>
          <div className="flex items-end">
            <Button color="light" onClick={() => { setStatusFilter('all'); setDateFilter('today'); setMethodFilter('all'); setTableFilter('all'); setDateFrom(''); setDateTo(''); setSearchTerm(''); setCurrentPage(1); }}>
              Clear filters
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-lightprimary p-4 rounded-lg">
            <div className="text-sm text-primary">{t('Transactions.stats.totalTransactions')}</div>
            <div className="text-2xl font-bold text-primary">{filteredPayments.length}</div>
          </div>
          <div className="bg-lightsuccess p-4 rounded-lg">
            <div className="text-sm text-success">Paid transactions</div>
            <div className="text-2xl font-bold text-success">
              {filteredPayments.filter(p => p.status === 'completed').length}
            </div>
          </div>
          <div className="bg-lightwarning p-4 rounded-lg">
            <div className="text-sm text-warning">Outstanding invoices</div>
            <div className="text-2xl font-bold text-warning">
              {filteredPayments.filter(p => p.status === 'pending' || p.status === 'partial').length}
            </div>
          </div>
          <div className="bg-lightinfo p-4 rounded-lg">
            <div className="text-sm text-info">Total Billed</div>
            <div className="text-2xl font-bold text-info">
              {formatCurrency(
                filteredPayments
                  .filter(p => !['failed', 'cancelled'].includes(p.status))
                  .reduce((sum, p) => sum + Number(p.totalAmount || 0), 0)
                  .toString()
              )}
            </div>
            <div className="mt-1 text-xs text-bodytext">
              Collected: {formatCurrency(filteredPayments.reduce((sum, p) => sum + Number(p.amountReceived || 0), 0).toString())}
              {' · '}
              Outstanding: {formatCurrency(filteredPayments.reduce((sum, p) => sum + Number(p.outstandingAmount || 0), 0).toString())}
            </div>
          </div>
        </div>
      </CardBox>

      {/* Transactions grouped by session date */}
      <CardBox><div className="space-y-6">
        {Object.keys(paginatedGroupedTransactions).sort((a,b)=>b.localeCompare(a)).map(dateKey=><section key={dateKey}>
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 pb-2 mb-3"><h2 className="text-base font-semibold text-gray-900 dark:text-white">{formatSessionDate(dateKey)}</h2><span className="text-xs text-gray-500">{paginatedGroupedTransactions[dateKey].length} entries</span></div>
          <div className="overflow-x-auto"><Table hoverable><Table.Head><Table.HeadCell>Customer</Table.HeadCell><Table.HeadCell>Table / Order</Table.HeadCell><Table.HeadCell>Session time</Table.HeadCell><Table.HeadCell>Amount</Table.HeadCell><Table.HeadCell>Status</Table.HeadCell><Table.HeadCell>Payment method</Table.HeadCell><Table.HeadCell>Actions</Table.HeadCell></Table.Head><Table.Body className="divide-y">
          {paginatedGroupedTransactions[dateKey].map(({payment,tableSession})=><Table.Row key={tableSession?'session-'+tableSession.id:'payment-'+payment.id} className="bg-white dark:border-gray-700 dark:bg-gray-800">
            <Table.Cell><div className="font-medium text-sm text-gray-900 dark:text-white">{tableSession?.customerName||payment.customerName||payment.fnbOrders[0]?.customerName||t('Transactions.table.walkInCustomer')}</div>{(tableSession?.customerPhone||payment.customerPhone)&&<div className="text-xs text-gray-500">{tableSession?.customerPhone||payment.customerPhone}</div>}</Table.Cell>
            <Table.Cell>{tableSession?<Badge color="blue" size="sm">{tableSession.tableName||('Table '+tableSession.tableId)}</Badge>:<Badge color="green" size="sm">F&B order</Badge>}</Table.Cell>
            <Table.Cell><div className="text-sm font-medium whitespace-nowrap">{tableSession?formatSessionTime(tableSession.startTime)+' – '+formatSessionTime(tableSession.endTime):formatSessionTime(payment.createdAt)}</div></Table.Cell><Table.Cell><div className="font-medium">{formatCurrency(tableSession?.totalCost||payment.totalAmount)}</div><div className="text-xs text-gray-500">Received: {formatCurrency(String(payment.amountReceived||0))}</div><div className="text-xs text-gray-500">Due: {formatCurrency(String(payment.outstandingAmount??payment.totalAmount))}</div></Table.Cell><Table.Cell>{getStatusBadge(payment.status)}</Table.Cell><Table.Cell><div className="text-sm">{payment.paymentMethod||t('Transactions.table.notSpecified')}</div></Table.Cell><Table.Cell><div className="flex gap-2"><Button color="secondary" size="xs" onClick={()=>openDetailModal(payment)}><IconEye className="w-3 h-3"/></Button>{(payment.status==='pending'||payment.status==='partial')&&<Button color="primary" size="xs" onClick={()=>openPaymentModal(payment)}><IconCreditCard className="w-3 h-3"/></Button>}{payment.tableSessions.length===1&&payment.fnbOrders.length===0&&Number(payment.fnbAmount)===0&&!['cancelled','failed'].includes(payment.status)&&<SnookerTransactionEditor payment={payment} onSaved={(result) => {
              const mergeUpdatedPayment = (current: Payment): Payment => ({
                ...current,
                ...result.invoice,
                amountReceived: result.amountReceived,
                outstandingAmount: result.outstandingAmount,
                tableSessions: current.tableSessions.map((tableSession) =>
                  tableSession.id === result.session.id
                    ? { ...tableSession, ...result.session }
                    : tableSession
                ),
              });
              setPayments((current) => current.map((item) =>
                item.id === result.invoice.id ? mergeUpdatedPayment(item) : item
              ));
              setSelectedPayment((current) =>
                current?.id === result.invoice.id ? mergeUpdatedPayment(current) : current
              );
              showAlert('success', 'Snooker transaction updated successfully.');
            }} onReceiptSaved={async () => {
              await fetchPayments();
              showAlert('success', 'Payment receipt updated successfully.');
            }} />}</div></Table.Cell>
          </Table.Row>)}
          </Table.Body></Table></div>
        </section>)}
        {sortedTransactionRows.length===0&&<div className="text-center py-12"><p className="text-bodytext">{t('Transactions.noTransactions')}</p></div>}
      </div>
        {sortedTransactionRows.length > 0 && <div className="flex flex-col gap-3 border-t border-gray-200 dark:border-gray-700 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-sm text-gray-600 dark:text-gray-400">
            <span>Showing {pageStart}–{pageEnd} of {sortedTransactionRows.length}</span>
            <div className="flex items-center gap-2">
              <Label htmlFor="transactions-page-size">Rows</Label>
              <Select id="transactions-page-size" sizing="sm" value={String(pageSize)} onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}>
                <option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button color="light" size="sm" disabled={safeCurrentPage <= 1} onClick={() => setCurrentPage(page => Math.max(1, page - 1))}>Previous</Button>
            <span className="text-sm text-gray-600 dark:text-gray-400">Page {safeCurrentPage} of {totalPages}</span>
            <Button color="light" size="sm" disabled={safeCurrentPage >= totalPages} onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))}>Next</Button>
          </div>
        </div>}
      </CardBox>

      {/* Payment Processing Modal */}
      <Modal show={showPaymentModal} onClose={() => !processingPayment && setShowPaymentModal(false)} size="xl">
        <Modal.Header>{t('Transactions.processPayment.title')}</Modal.Header>
        <Modal.Body>
          {selectedPayment && (
            <div className="space-y-4">
              {/* Customer Info */}
              <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                <h4 className="font-semibold mb-2">{t('Transactions.processPayment.customerInfo')}</h4>
                <div className="text-sm space-y-1">
                  <p><span className="font-medium">{t('Transactions.processPayment.name')}:</span> {
                    selectedPayment.customerName ||
                    selectedPayment.tableSessions[0]?.customerName ||
                    selectedPayment.fnbOrders[0]?.customerName ||
                    t('Transactions.table.walkInCustomer')
                  }</p>
                  {(selectedPayment.customerPhone ||
                    selectedPayment.tableSessions[0]?.customerPhone ||
                    selectedPayment.fnbOrders[0]?.customerPhone) && (
                      <p><span className="font-medium">{t('Transactions.processPayment.phone')}:</span> {
                        selectedPayment.customerPhone ||
                        selectedPayment.tableSessions[0]?.customerPhone ||
                        selectedPayment.fnbOrders[0]?.customerPhone
                      }</p>
                    )}
                </div>
              </div>

              {/* Order Summary for Staff Confirmation */}
              <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <h4 className="font-semibold mb-3 text-green-800 dark:text-green-200">{t('Transactions.processPayment.orderSummary')}</h4>

                {/* Table Sessions */}
                {selectedPayment.tableSessions.length > 0 && (
                  <div className="mb-4">
                    <h5 className="font-medium text-sm mb-2 text-blue-700 dark:text-blue-300">{t('Transactions.processPayment.tableSessions')}</h5>
                    {selectedPayment.tableSessions.map((session) => (
                      <div key={session.id} className="text-sm pl-3 border-l-2 border-blue-400 mb-2 bg-blue-50 dark:bg-blue-900/30 p-2 rounded">
                        <div className="font-medium">{session.tableName || `${t('Transactions.table.table')} ${session.tableId}`}</div>
                        <div className="text-xs text-blue-600 dark:text-blue-300 space-y-0.5">
                          <div>{t('Transactions.processPayment.duration')}: {Math.round(session.actualDuration || session.plannedDuration)} {t('Transactions.table.minutes')}</div>
                          <div>{t('Transactions.processPayment.customer')}: {session.customerName}</div>
                          {session.customerPhone && <div>{t('Transactions.processPayment.phone')}: {session.customerPhone}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* F&B Orders with Detailed Items */}
                {selectedPayment.fnbOrders.length > 0 && (
                  <div className="mb-3">
                    <h5 className="font-medium text-sm mb-2 text-green-700 dark:text-green-300">{t('Transactions.processPayment.fnbItems')}</h5>
                    {selectedPayment.fnbOrders.map((order) => (
                      <div key={order.id} className="text-sm border-l-2 border-green-400 mb-3 bg-white dark:bg-gray-800 rounded-lg overflow-hidden">
                        {/* Order Header */}
                        <div className="bg-green-100 dark:bg-green-900/40 px-3 py-2">
                          <div className="flex justify-between items-center">
                            <div className="font-medium text-green-800 dark:text-green-200">
                              Order #{order.orderNumber.split('-').pop()}
                            </div>
                            <div className="text-xs text-green-600 dark:text-green-400">
                              {order.tableName && `@ ${order.tableName}`}
                            </div>
                          </div>
                          {order.staffName && (
                            <div className="text-xs text-green-600 dark:text-green-400">
                              {t('Transactions.processPayment.servedBy')}: {order.staffName}
                            </div>
                          )}
                          {order.notes && (
                            <div className="text-xs text-green-600 dark:text-green-400 mt-1">
                              {t('Transactions.processPayment.notes')}: <span className="italic">"{order.notes}"</span>
                            </div>
                          )}
                        </div>

                        {/* Order Items Table */}
                        <div className="p-3">
                          <div className="space-y-2">
                            <div className="grid grid-cols-12 gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 border-b pb-1">
                              <div className="col-span-1">{t('Transactions.processPayment.qty')}</div>
                              <div className="col-span-5">{t('Transactions.processPayment.item')}</div>
                              <div className="col-span-2">{t('Transactions.processPayment.category')}</div>
                              <div className="col-span-2">{t('Transactions.processPayment.unitPrice')}</div>
                              <div className="col-span-2">{t('Transactions.processPayment.subtotal')}</div>
                            </div>
                            {order.items.map((item) => (
                              <div key={item.id} className="grid grid-cols-12 gap-2 text-xs py-1 border-b border-gray-100 dark:border-gray-700 last:border-b-0">
                                <div className="col-span-1 font-semibold">
                                  {item.quantity}x
                                </div>
                                <div className="col-span-5">
                                  <div className="font-medium">{item.itemName}</div>
                                  {item.itemDescription && (
                                    <div className="text-gray-500 text-xs italic">{item.itemDescription}</div>
                                  )}
                                </div>
                                <div className="col-span-2 text-gray-600 dark:text-gray-400">
                                  {item.categoryName}
                                </div>
                                <div className="col-span-2 text-right">
                                  {formatCurrency(item.unitPrice)}
                                </div>
                                <div className="col-span-2 text-right font-semibold">
                                  {formatCurrency(item.subtotal)}
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Order Total */}
                          <div className="mt-3 pt-2 border-t">
                            <div className="flex justify-between text-sm">
                              <span>{t('Transactions.processPayment.orderSubtotal')}:</span>
                              <span>{formatCurrency(order.subtotal)}</span>
                            </div>
                            {parseFloat(order.tax) > 0 && (
                              <div className="flex justify-between text-sm">
                                <span>{taxSettings.enabled ? `${taxSettings.name} (${taxSettings.percentage}%)` : t('Transactions.processPayment.tax')}:</span>
                                <span>{formatCurrency(order.tax)}</span>
                              </div>
                            )}
                            <div className="flex justify-between text-sm font-bold border-t pt-1 mt-1">
                              <span>{t('Transactions.processPayment.orderTotal')}:</span>
                              <span className="text-green-600">{formatCurrency(order.total)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment Breakdown */}
              <div className="p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                <h3 className="font-semibold mb-2">{t('Transactions.processPayment.paymentBreakdown')}</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>{t('Transactions.processPayment.transactionNumber')}:</span>
                    <span className="font-medium">{selectedPayment.transactionNumber}</span>
                  </div>
                  {parseFloat(selectedPayment.tableAmount) > 0 && (
                    <div className="flex justify-between">
                      <span>{t('Transactions.processPayment.tableAmount')}:</span>
                      <span className="font-bold text-blue-600">
                        {formatCurrency(selectedPayment.tableAmount)}
                      </span>
                    </div>
                  )}
                  {parseFloat(selectedPayment.fnbAmount) > 0 && (
                    <div className="flex justify-between">
                      <span>{t('Transactions.processPayment.fnbAmount')}:</span>
                      <span className="font-bold text-green-600">
                        {formatCurrency(selectedPayment.fnbAmount)}
                      </span>
                    </div>
                  )}
                  {parseFloat(selectedPayment.discountAmount) > 0 && (
                    <div className="flex justify-between">
                      <span>{t('Transactions.processPayment.discountAmount')}:</span>
                      <span className="font-bold text-red-600">
                        -{formatCurrency(selectedPayment.discountAmount)}
                      </span>
                    </div>
                  )}
                  {parseFloat(selectedPayment.taxAmount) > 0 && (
                    <div className="flex justify-between">
                      <span>{taxSettings.enabled ? `${taxSettings.name} (${taxSettings.percentage}%)` : t('Transactions.processPayment.taxAmount')}:</span>
                      <span className="font-bold text-orange-600">
                        {formatCurrency(selectedPayment.taxAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Status:</span>
                    <span>{getStatusBadge(selectedPayment.status)}</span>
                  </div>
                </div>
                <hr className="my-4" />
                <div className="flex justify-between text-lg font-bold">
                  <span>{t('Transactions.processPayment.totalAmount')}:</span>
                  <span className="text-primary">
                    {formatCurrency(selectedPayment.totalAmount)}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border p-3 space-y-3">
                <div className="flex justify-between text-sm"><span>Already received</span><strong>{formatCurrency(String(selectedPayment.amountReceived || 0))}</strong></div>
                <div className="flex justify-between text-sm"><span>Outstanding</span><strong>{formatCurrency(String(selectedPayment.outstandingAmount ?? selectedPayment.totalAmount))}</strong></div>
                <div><Label htmlFor="receipt-amount">Amount received now (INR)</Label><TextInput id="receipt-amount" type="number" min="0.01" max={selectedPayment.outstandingAmount ?? selectedPayment.totalAmount} step="0.01" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} /></div>
                <div><Label htmlFor="receipt-method">Payment method</Label><Select id="receipt-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option></Select></div>
                <p className="text-xs text-bodytext">Only the amount entered above will be recorded as received. The remaining balance stays outstanding.</p>
              </div>
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button
            color="success"
            onClick={() => selectedPayment && handlePayment(selectedPayment.id)}
            disabled={processingPayment}
          >
            {processingPayment ? (
              <>
                <Spinner size="sm" />
                <span className="ml-2">Processing payment...</span>
              </>
            ) : (
              <>
                <IconCreditCard className="w-4 h-4 mr-2" />
                Record receipt
              </>
            )}
          </Button>
          <Button color="light" onClick={() => setShowPaymentModal(false)} disabled={processingPayment}>Close</Button>
        </Modal.Footer>
      </Modal>

      {/* Detail Modal */}
      <Modal show={showDetailModal} onClose={() => setShowDetailModal(false)} size="4xl">
        <Modal.Header>{t('Transactions.transactionDetail.title')}</Modal.Header>
        <Modal.Body>
          {selectedPayment && (
            <div className="space-y-6">
              {/* Customer & Transaction Info */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.transactionNumber')}
                  </label>
                  <p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">
                    {selectedPayment.transactionNumber}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.customerName')}
                  </label>
                  <p className="mt-1 text-sm text-gray-900 dark:text-white">
                    {selectedPayment.customerName ||
                      selectedPayment.tableSessions[0]?.customerName ||
                      selectedPayment.fnbOrders[0]?.customerName ||
                      t('Transactions.table.walkInCustomer')}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.phoneNumber')}
                  </label>
                  <p className="mt-1 text-sm text-gray-900 dark:text-white">
                    {selectedPayment.customerPhone ||
                      selectedPayment.tableSessions[0]?.customerPhone ||
                      selectedPayment.fnbOrders[0]?.customerPhone ||
                      t('Transactions.transactionDetail.notProvided')}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Status
                  </label>
                  <div className="mt-1">
                    {getStatusBadge(selectedPayment.status)}
                  </div>
                </div>
              </div>

              {/* Table Sessions */}
              {selectedPayment.tableSessions.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">{t('Transactions.transactionDetail.tableSessions')}</h3>
                  <div className="space-y-3">
                    {selectedPayment.tableSessions.map((session) => (
                      <div key={session.id} className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                          <div>
                            <span className="font-medium">{t('Transactions.transactionDetail.table')}:</span>
                            <p>{session.tableName || `${t('Transactions.table.table')} ${session.tableId}`}</p>
                          </div>
                          <div>
                            <span className="font-medium">{t('Transactions.transactionDetail.duration')}:</span>
                            <p>{Math.round(session.actualDuration || session.plannedDuration)} {t('Transactions.table.minutes')}</p>
                          </div>
                          <div>
                            <span className="font-medium">{t('Transactions.transactionDetail.startTime')}:</span>
                            <p>{formatDateTime(session.startTime)}</p>
                          </div>
                        </div>
                        {session.fnbOrderCount > 0 && (
                          <div className="mt-2 text-sm">
                            <Badge color="info" size="sm">
                              {t('Transactions.transactionDetail.ordersLinked', {count: session.fnbOrderCount})}
                            </Badge>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* F&B Orders */}
              {selectedPayment.fnbOrders.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold mb-3">{t('Transactions.transactionDetail.fnbOrders')}</h3>
                  <div className="space-y-4">
                    {selectedPayment.fnbOrders.map((order) => (
                      <div key={order.id} className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <h4 className="font-semibold">{t('Transactions.transactionDetail.orderNumber')}{order.orderNumber}</h4>
                            <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
                              {order.tableName && <p>{t('Transactions.transactionDetail.table')}: {order.tableName}</p>}
                              {order.staffName && <p>{t('Common.staff')}: {order.staffName}</p>}
                              <p>{t('Transactions.transactionDetail.orderDate')}: {formatDateTime(order.createdAt)}</p>
                              {order.notes && <p>{t('Transactions.processPayment.notes')}: {order.notes}</p>}
                            </div>
                          </div>
                          <Badge
                            color={order.status === 'paid' ? 'success' : order.status === 'pending' ? 'warning' : 'gray'}
                          >
                            {order.status}
                          </Badge>
                        </div>

                        {/* Order Items */}
                        <div className="mt-3">
                          <h5 className="font-medium mb-2">{t('Transactions.transactionDetail.orderItems')}</h5>
                          <div className="bg-white dark:bg-gray-800 rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50 dark:bg-gray-700">
                                <tr>
                                  <th className="px-3 py-2 text-left">{t('Transactions.processPayment.item')}</th>
                                  <th className="px-3 py-2 text-left">{t('Transactions.processPayment.category')}</th>
                                  <th className="px-3 py-2 text-right">{t('Transactions.processPayment.qty')}</th>
                                  <th className="px-3 py-2 text-right">{t('Transactions.processPayment.unitPrice')}</th>
                                  <th className="px-3 py-2 text-right">{t('Transactions.processPayment.subtotal')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y dark:divide-gray-700">
                                {order.items.map((item) => (
                                  <tr key={item.id}>
                                    <td className="px-3 py-2">
                                      <div>
                                        <div className="font-medium">{item.itemName}</div>
                                        {item.itemDescription && (
                                          <div className="text-xs text-gray-500">{item.itemDescription}</div>
                                        )}
                                      </div>
                                    </td>
                                    <td className="px-3 py-2 text-gray-600">
                                      {item.categoryName}
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                      {item.quantity} {item.unit || 'pcs'}
                                    </td>
                                    <td className="px-3 py-2 text-right">
                                      {formatCurrency(item.unitPrice)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-semibold">
                                      {formatCurrency(item.subtotal)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Order Summary */}
                        <div className="mt-3 pt-3 border-t dark:border-gray-600">
                          <div className="flex justify-end space-y-1">
                            <div className="text-sm">
                              <div className="flex justify-between gap-8">
                                <span>{t('Transactions.processPayment.subtotal')}:</span>
                                <span>{formatCurrency(order.subtotal)}</span>
                              </div>
                              <div className="flex justify-between gap-8">
                                <span>{taxSettings.enabled ? `${taxSettings.name} (${taxSettings.percentage}%)` : t('Transactions.processPayment.tax')}:</span>
                                <span>{formatCurrency(order.tax)}</span>
                              </div>
                              <div className="flex justify-between gap-8 font-bold text-lg border-t pt-1">
                                <span>{t('Common.total')}:</span>
                                <span className="text-green-600">{formatCurrency(order.total)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Payment Summary */}
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <h3 className="text-lg font-semibold mb-3">{t('Transactions.transactionDetail.paymentSummary')}</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>{t('Transactions.processPayment.tableAmount')}:</span>
                    <span className="font-semibold text-blue-600">
                      {formatCurrency(selectedPayment.tableAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t('Transactions.processPayment.fnbAmount')}:</span>
                    <span className="font-semibold text-green-600">
                      {formatCurrency(selectedPayment.fnbAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t('Transactions.processPayment.discountAmount')}:</span>
                    <span className="font-semibold text-red-600">
                      -{formatCurrency(selectedPayment.discountAmount)}
                    </span>
                  </div>
                  {Number(selectedPayment.roundOffAmount || 0) !== 0 && <div className="flex justify-between"><span>Round-off:</span><span>{formatCurrency(selectedPayment.roundOffAmount || '0')}</span></div>}
                  {selectedPayment.manualOverrideAmount !== null && selectedPayment.manualOverrideAmount !== undefined && <div className="flex justify-between"><span>Manual final amount:</span><span>{formatCurrency(selectedPayment.manualOverrideAmount)}</span></div>}
                  {selectedPayment.adjustmentReason && <p className="text-xs text-gray-500">Adjustment reason: {selectedPayment.adjustmentReason}</p>}
                  <div className="flex justify-between">
                    <span>{taxSettings.enabled ? `${taxSettings.name} (${taxSettings.percentage}%)` : t('Transactions.processPayment.tax')}:</span>
                    <span className="font-semibold">
                      {formatCurrency(selectedPayment.taxAmount)}
                    </span>
                  </div>
                  {selectedPayment.calculatedAmount !== null && selectedPayment.calculatedAmount !== undefined && <div className="flex justify-between border-t pt-2"><span>Calculated before adjustments:</span><strong>{formatCurrency(selectedPayment.calculatedAmount)}</strong></div>}
                  <hr className="my-2" />
                  <div className="flex justify-between text-lg font-bold">
                    <span>{t('Transactions.processPayment.totalAmount')}:</span>
                    <span className="text-primary">
                      {formatCurrency(selectedPayment.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Technical Details */}
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.paymentMethod')}
                  </label>
                  <p className="mt-1 text-gray-900 dark:text-white">
                    {selectedPayment.paymentMethod || t('Transactions.table.notSpecified')}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.currency')}
                  </label>
                  <p className="mt-1 text-gray-900 dark:text-white">
                    {selectedPayment.currency}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.createdAt')}
                  </label>
                  <p className="mt-1 text-gray-900 dark:text-white">
                    {formatDateTime(selectedPayment.createdAt)}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    {t('Transactions.transactionDetail.lastUpdated')}
                  </label>
                  <p className="mt-1 text-gray-900 dark:text-white">
                    {formatDateTime(selectedPayment.updatedAt)}
                  </p>
                </div>
              </div>

              {selectedPayment.midtransResponse && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    {t('Transactions.transactionDetail.midtransResponse')}
                  </label>
                  <pre className="text-xs bg-gray-100 dark:bg-gray-900 p-3 rounded overflow-x-auto max-h-40">
                    {selectedPayment.midtransResponse}
                  </pre>
                </div>
              )}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button
            color="primary"
            onClick={() => selectedPayment && showPrintLanguageSelection(selectedPayment)}
          >
            <IconPrinter className="w-4 h-4 mr-2" />
            {t('Transactions.transactionDetail.print')}
          </Button>
          <Button color="secondary" onClick={() => setShowDetailModal(false)}>
            {t('Transactions.transactionDetail.close')}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Receipt Print Confirmation */}
      <Modal show={showPrintLanguageModal} onClose={() => setShowPrintLanguageModal(false)} size="md">
        <Modal.Header>Print receipt</Modal.Header>
        <Modal.Body>
          <div className="space-y-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t('Transactions.transactionDetail.printLanguagePrompt')}
            </p>
            <div className="flex flex-col gap-3">
              <Button
                color="secondary"
                onClick={() => selectedPayment && printReceipt(selectedPayment)}
                className="w-full"
              >
                <IconPrinter className="w-4 h-4 mr-2" />
                Print receipt
              </Button>
            </div>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button color="gray" onClick={() => setShowPrintLanguageModal(false)}>
            {t('Transactions.transactionDetail.close')}
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default TransactionsPage; 
