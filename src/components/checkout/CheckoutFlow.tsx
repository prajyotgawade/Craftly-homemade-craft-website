"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  PackageCheck,
  CreditCard,
  Check,
  Plus,
  Edit3,
  ArrowLeft,
  ArrowRight,
  Truck,
  ShieldCheck,
  AlertCircle,
  Home,
  Briefcase,
  Building,
  Sparkles,
} from "lucide-react";
import { Address, Order, OrderStatus, PaymentMethod } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { addressRepository } from "@/lib/repositories/addressRepository";
import { shippingRepository } from "@/lib/repositories/shippingRepository";
import {
  orderRepository,
  CheckoutValidationError,
} from "@/lib/repositories/orderRepository";
import {
  paymentsConfig,
  getEnabledPaymentMethods,
  getDefaultPaymentMethod,
} from "@/config/payments";
import { siteConfig } from "@/config/site";
import { featureFlags } from "@/config/features";
import { calculateOrderTotals, shouldClearCartForOrderStatus } from "@/lib/orderMath";
import { paymentService, GatewayOutcome } from "@/lib/payments/paymentService";
import {
  createGatewayPaymentAction,
  getPaymentAvailabilityAction,
  recheckOrderPaymentAction,
  verifyRazorpayPaymentAction,
} from "@/lib/actions/paymentActions";
import {
  CONFIRM_POLL_MS,
  CONFIRM_TIMEOUT_MS,
  clearConfirmingSession,
  loadConfirmingSession,
  loadRazorpayCheckout,
  openCashfreeCheckout,
  openRazorpayCheckout,
  saveConfirmingSession,
  type ConfirmingSession,
} from "@/lib/payments/gatewayCheckout";
import type { PaymentAvailability } from "@/lib/payments/types";
import { AddressFormModal } from "@/components/address/AddressFormModal";
import { AddressFormInput } from "@/lib/validation";
import { PaymentGatewaySheet } from "@/components/checkout/PaymentGatewaySheet";
import { ProductImage } from "@/components/product/ProductImage";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { formatINR, cn } from "@/lib/utils";
import { fadeInUp } from "@/lib/motion";
import { useStoreSettings } from "@/hooks/useStoreSettings";

type CheckoutStep = 1 | 2 | 3;

const PENDING_CHECKOUT_KEY = "craftly_pending_checkout_v1";

interface PendingCheckoutSession {
  idempotencyKey: string;
  orderId?: string;
  cartSignature: string;
}

function buildCartSignature(items: Array<{ productId: string; quantity: number; unitPrice: number }>): string {
  return items
    .map((i) => `${i.productId}:${i.quantity}:${i.unitPrice}`)
    .sort()
    .join("|");
}

function createIdempotencyKey(): string {
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const CheckoutFlow: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { items, isInitialized: isCartInitialized, clearCart } = useCart();
  const { showToast } = useToast();
  const settings = useStoreSettings();

  const retryOrderId = searchParams.get("retryOrderId");
  const initialStepParam = searchParams.get("step");

  const [step, setStep] = useState<CheckoutStep>(
    initialStepParam === "payment" ? 3 : initialStepParam === "review" ? 2 : 1
  );
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [addressError, setAddressError] = useState<string | null>(null);

  // Inline Address Modal state
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [isSavingAddress, setIsSavingAddress] = useState(false);

  // Payment state
  const enabledMethods = useMemo(() => getEnabledPaymentMethods(), []);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(() =>
    getDefaultPaymentMethod()
  );

  // Real gateways (Phase 8D): which ones the server can actually serve, and
  // the "confirming your payment" phase that only the server can end.
  const [availability, setAvailability] = useState<PaymentAvailability | null>(null);
  const [confirming, setConfirming] = useState<{
    orderId: string;
    provider: "razorpay" | "cashfree";
    startedAt: number;
  } | null>(null);
  const [confirmTimedOut, setConfirmTimedOut] = useState(false);

  // Ask the server which gateways it can actually serve (Phase 8D). In mock
  // mode both are available, so the simulation sheet behaves exactly as
  // before; in supabase mode a gateway without keys is never offered.
  useEffect(() => {
    let cancelled = false;
    getPaymentAvailabilityAction()
      .then((res) => {
        if (!cancelled && res.ok) setAvailability(res.data);
      })
      .catch(() => {
        // Stay null: gateways stay unavailable instead of failing later.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const availableMethods = useMemo(() => {
    if (!availability) return enabledMethods;
    return enabledMethods.filter((method) => {
      if (method.id === "razorpay") return availability.razorpay;
      if (method.id === "cashfree") return availability.cashfree;
      return true;
    });
  }, [enabledMethods, availability]);

  // Keep the selection on a method that is really offered.
  useEffect(() => {
    if (availableMethods.length === 0) return;
    setSelectedMethod((current) =>
      current && availableMethods.some((m) => m.id === current)
        ? current
        : availableMethods[0].id
    );
  }, [availableMethods]);

  // Checkout submission & simulation sheet state
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [isProcessingPay, setIsProcessingPay] = useState(false);
  const [validationError, setValidationError] = useState<{
    message: string;
    details?: string[];
  } | null>(null);
  const [gatewaySheetOpen, setGatewaySheetOpen] = useState(false);
  const [activeGateway, setActiveGateway] = useState<"razorpay" | "cashfree">("razorpay");

  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const isCompletingRedirectRef = useRef(false);
  const payLockRef = useRef(false);

  const cartSignature = useMemo(() => buildCartSignature(items), [items]);

  // Redirect empty cart to /cart unless we're in the middle of completing an order redirect
  useEffect(() => {
    if (!isCartInitialized || isCompletingRedirectRef.current) return;
    if (items.length === 0 && !retryOrderId) {
      router.replace("/cart");
    }
  }, [isCartInitialized, items.length, retryOrderId, router]);

  // Initialize or resume idempotency session & retry order if present
  useEffect(() => {
    if (typeof window === "undefined" || !isCartInitialized) return;

    const initSession = async () => {
      if (retryOrderId && user) {
        const existingOrder = await orderRepository.getOrderById(retryOrderId);
        if (
          existingOrder &&
          existingOrder.userId === user.id &&
          existingOrder.orderStatus === "pending_payment"
        ) {
          setPendingOrder(existingOrder);
          setSelectedAddressId(existingOrder.shippingAddress.id);
          if (existingOrder.idempotencyKey) {
            setIdempotencyKey(existingOrder.idempotencyKey);
          }
          if (
            enabledMethods.some((m) => m.id === existingOrder.paymentMethod)
          ) {
            setSelectedMethod(existingOrder.paymentMethod);
          }
          setStep(3);
          return;
        }
      }

      try {
        const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PendingCheckoutSession;
          if (parsed.cartSignature === cartSignature && parsed.idempotencyKey) {
            setIdempotencyKey(parsed.idempotencyKey);
            if (parsed.orderId && user) {
              const ord = await orderRepository.getOrderById(parsed.orderId);
              if (ord && ord.userId === user.id && ord.orderStatus === "pending_payment") {
                setPendingOrder(ord);
              }
            }
            return;
          }
        }
      } catch {
        // ignore corrupted sessionStorage
      }

      const freshKey = createIdempotencyKey();
      setIdempotencyKey(freshKey);
      setPendingOrder(null);
      try {
        sessionStorage.setItem(
          PENDING_CHECKOUT_KEY,
          JSON.stringify({
            idempotencyKey: freshKey,
            cartSignature,
          } satisfies PendingCheckoutSession)
        );
      } catch {
        // ignore
      }
    };

    initSession();
  }, [isCartInitialized, cartSignature, retryOrderId, user, enabledMethods]);

  const loadAddresses = useCallback(async () => {
    if (!user) return;
    setIsLoadingAddresses(true);
    setAddressError(null);
    try {
      const list = await addressRepository.list(user.id);
      setAddresses(list);
      setSelectedAddressId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        const def = list.find((a) => a.isDefault) || list[0];
        return def ? def.id : "";
      });
    } catch {
      setAddressError("Could not load your saved addresses. Please retry.");
    } finally {
      setIsLoadingAddresses(false);
    }
  }, [user]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const selectedAddress = useMemo(
    () => addresses.find((a) => a.id === selectedAddressId) || null,
    [addresses, selectedAddressId]
  );

  // Delivery estimate for the chosen address (Phase 8E): the SAME server
  // helper the product page uses — cached per pincode + rate-limited, and
  // it only ever returns "available + estimated days". null = unknown →
  // the generic store ETA keeps showing, so checkout never breaks.
  const [deliveryEstimate, setDeliveryEstimate] = useState<{
    available: boolean | null;
    estimatedDays: number | null;
  } | null>(null);
  const deliveryPincode = selectedAddress?.pincode ?? "";

  useEffect(() => {
    if (!deliveryPincode) {
      setDeliveryEstimate(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      shippingRepository
        .checkDelivery(deliveryPincode)
        .then((result) => {
          if (!cancelled) setDeliveryEstimate(result);
        })
        .catch(() => {
          if (!cancelled) setDeliveryEstimate(null);
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [deliveryPincode]);

  // Totals from config (or pending order when retrying with empty cart)
  const summaryTotals = useMemo(() => {
    if (items.length > 0) {
      return calculateOrderTotals(
        items.map((item) => ({
          productId: item.productId,
          sellerId: item.product.sellerId,
          unitPrice: item.product.price,
          mrp: item.product.mrp,
          quantity: item.quantity,
        })),
        {
          freeDeliveryThreshold: settings.freeDeliveryThreshold,
          flatDeliveryFee: settings.flatDeliveryFee,
          platformFee: settings.platformFee,
          commissionRate: settings.commissionRate,
        }
      );
    }

    if (pendingOrder) {
      return {
        itemsTotal: pendingOrder.itemsTotal,
        totalMrp: pendingOrder.itemsTotal + pendingOrder.discount,
        discount: pendingOrder.discount,
        deliveryFee: pendingOrder.deliveryFee,
        platformFee: pendingOrder.platformFee,
        totalPayable: pendingOrder.totalPayable,
        isFreeDelivery: pendingOrder.deliveryFee === 0,
        commissionRate: pendingOrder.commissionRate,
        commissionAmount: pendingOrder.commissionAmount,
        sellerEarning: pendingOrder.sellerEarning,
        itemBreakdowns: [],
      };
    }

    return null;
  }, [
    items,
    pendingOrder,
    settings.freeDeliveryThreshold,
    settings.flatDeliveryFee,
    settings.platformFee,
    settings.commissionRate,
  ]);

  const goToStep = (nextStep: CheckoutStep) => {
    setStep(nextStep);
    setTimeout(() => {
      stepHeadingRef.current?.focus();
    }, 60);
  };

  const handleOpenAddAddress = () => {
    if (addresses.length >= featureFlags.maxSavedAddresses) {
      showToast({
        type: "warning",
        title: "Address limit reached",
        description: `You can save up to ${featureFlags.maxSavedAddresses} addresses. Please edit an existing one.`,
      });
      return;
    }
    setEditingAddress(null);
    setIsAddressModalOpen(true);
  };

  const handleSaveAddress = async (data: AddressFormInput) => {
    if (!user) return;
    setIsSavingAddress(true);
    try {
      let saved: Address;
      if (editingAddress) {
        saved = await addressRepository.update(editingAddress.id, data);
        showToast({ type: "success", title: "Address updated" });
      } else {
        saved = await addressRepository.create({ ...data, userId: user.id });
        showToast({ type: "success", title: "Address saved" });
      }
      setIsAddressModalOpen(false);
      setEditingAddress(null);
      await loadAddresses();
      setSelectedAddressId(saved.id);
    } catch (err: unknown) {
      const errorObj = err as Error;
      showToast({
        type: "error",
        title: "Could not save address",
        description: errorObj.message || "Please check your details and try again.",
      });
    } finally {
      setIsSavingAddress(false);
    }
  };

  const clearPendingSession = () => {
    try {
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    } catch {
      // ignore
    }
  };

  const handlePayNow = async () => {
    if (!user || !selectedAddress || !selectedMethod) return;
    if (isProcessingPay || payLockRef.current) return;

    // COD path exists behind flag
    if (selectedMethod === "cod" && !paymentsConfig.cod.enabled) {
      showToast({
        type: "error",
        title: "Payment method unavailable",
        description: "Cash on Delivery is currently disabled.",
      });
      return;
    }

    payLockRef.current = true;
    setIsProcessingPay(true);
    setValidationError(null);

    try {
      let orderToPay = pendingOrder;

      // If the user switched delivery addresses after creating a pending order,
      // rotate the idempotency key so the newly created order captures the new address.
      if (
        orderToPay &&
        orderToPay.orderStatus === "pending_payment" &&
        orderToPay.shippingAddress.id !== selectedAddress.id
      ) {
        orderToPay = null;
        setPendingOrder(null);
      }

      // Re-validate stock/prices and create or reuse pending order with idempotency key
      if (!orderToPay || orderToPay.orderStatus !== "pending_payment") {
        const key =
          !pendingOrder && idempotencyKey
            ? idempotencyKey
            : createIdempotencyKey();
        setIdempotencyKey(key);

        orderToPay = await orderRepository.createOrder({
          userId: user.id,
          customerName: user.name,
          customerEmail: user.email,
          customerPhone: user.phone,
          items: items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            expectedUnitPrice: i.product.price,
          })),
          shippingAddress: selectedAddress,
          paymentMethod: selectedMethod,
          idempotencyKey: key,
        });

        setPendingOrder(orderToPay);
        try {
          sessionStorage.setItem(
            PENDING_CHECKOUT_KEY,
            JSON.stringify({
              idempotencyKey: key,
              orderId: orderToPay.id,
              cartSignature,
            } satisfies PendingCheckoutSession)
          );
        } catch {
          // ignore
        }
      } else if (orderToPay.paymentMethod !== selectedMethod) {
        // Keep selected payment method synced on pending order
        orderToPay = await orderRepository.updatePaymentStatus(orderToPay.id, {
          paymentStatus: orderToPay.paymentStatus,
          orderStatus: "pending_payment",
          paymentMethod: selectedMethod,
        });
        setPendingOrder(orderToPay);
      }

      await paymentService.initiatePayment(orderToPay, selectedMethod);

      if (selectedMethod === "manual_upi") {
        router.push(`/checkout/upi/${encodeURIComponent(orderToPay.id)}`);
        return;
      }

      if (selectedMethod === "razorpay" || selectedMethod === "cashfree") {
        // Real gateways: the server creates the gateway order, the official
        // SDK runs the payment, and only a server confirmation succeeds.
        if (availability?.mode === "supabase") {
          await startGatewayPayment(orderToPay, selectedMethod);
          return;
        }

        // Mock mode: the simulation sheet (unchanged Phase 5 behaviour).
        setActiveGateway(selectedMethod);
        setGatewaySheetOpen(true);
      }

      /* Disabled for now: Cash on Delivery (COD) order confirmation path
      if (selectedMethod === "cod" && paymentsConfig.cod.enabled) {
        const confirmedCod = await orderRepository.updatePaymentStatus(orderToPay.id, {
          paymentMethod: "cod",
          paymentStatus: "pending",
          orderStatus: "confirmed",
          paymentReference: `cod_${orderToPay.orderNumber}`,
        });
        isCompletingRedirectRef.current = true;
        if (shouldClearCartForOrderStatus(confirmedCod.orderStatus)) {
          clearCart();
        }
        clearPendingSession();
        router.replace(`/order-success/${encodeURIComponent(confirmedCod.id)}`);
      }
      */
    } catch (err: unknown) {
      if (err instanceof CheckoutValidationError) {
        setValidationError({
          message: err.message,
          details: err.details,
        });
      } else {
        const errorObj = err as Error;
        showToast({
          type: "error",
          title: "Checkout error",
          description: errorObj.message || "Something went wrong. Please try again.",
        });
      }
    } finally {
      setIsProcessingPay(false);
      payLockRef.current = false;
    }
  };

  const handleGatewayOutcome = async (outcome: GatewayOutcome) => {
    if (!pendingOrder) return;

    const result = await paymentService.completeGatewaySimulation(
      pendingOrder.id,
      activeGateway,
      outcome
    );

    setGatewaySheetOpen(false);

    if (outcome === "success") {
      isCompletingRedirectRef.current = true;
      if (shouldClearCartForOrderStatus(result.order.orderStatus)) {
        clearCart();
      }
      clearPendingSession();
      router.replace(`/order-success/${encodeURIComponent(result.order.id)}`);
      return;
    }

    // Failure or cancel: cart is NOT cleared; redirect to /payment-failed/[orderId]
    const reason = outcome === "cancel" ? "?reason=cancelled" : "";
    router.push(`/payment-failed/${encodeURIComponent(result.order.id)}${reason}`);
  };

  /* ------------------------------------------------------------------ */
  /* Real gateway checkout (Phase 8D)                                    */
  /* ------------------------------------------------------------------ */

  const finishPaidOrder = useCallback(
    (orderId: string, orderStatus: string) => {
      clearConfirmingSession();
      setConfirming(null);
      setConfirmTimedOut(false);
      isCompletingRedirectRef.current = true;
      if (shouldClearCartForOrderStatus(orderStatus as OrderStatus)) {
        clearCart();
      }
      clearPendingSession();
      router.replace(`/order-success/${encodeURIComponent(orderId)}`);
    },
    [clearCart, router]
  );

  /**
   * Creates the gateway order, opens the official SDK and only ever returns
   * after the server has confirmed (or after handing over to the polling
   * phase that the server also ends).
   */
  const startGatewayPayment = async (
    order: Order,
    provider: "razorpay" | "cashfree"
  ): Promise<void> => {
    const created = await createGatewayPaymentAction(order.id, provider);
    if (!created.ok) {
      throw new Error(created.message);
    }

    if (provider === "razorpay") {
      const keyId = created.data.keyId;
      if (!keyId) {
        throw new Error("Razorpay is not configured on this store yet.");
      }

      await loadRazorpayCheckout();
      const result = await openRazorpayCheckout({
        keyId,
        amountPaise: created.data.amountPaise,
        orderNumber: created.data.orderNumber,
        providerOrderId: created.data.providerOrderId,
      });

      if ("dismissed" in result) {
        clearConfirmingSession();
        router.push(
          `/payment-failed/${encodeURIComponent(order.id)}?reason=cancelled`
        );
        return;
      }

      const verified = await verifyRazorpayPaymentAction({
        orderId: order.id,
        providerOrderId: result.providerOrderId,
        providerPaymentId: result.providerPaymentId,
        signature: result.signature,
      });

      if (verified.ok && verified.data.paymentStatus === "paid") {
        finishPaidOrder(order.id, verified.data.orderStatus);
        return;
      }

      if (!verified.ok) {
        showToast({
          type: "warning",
          title: "Confirming your payment",
          description: verified.message,
        });
      }

      const session = { orderId: order.id, provider, startedAt: Date.now() };
      saveConfirmingSession(session);
      setConfirmTimedOut(false);
      setConfirming(session);
      return;
    }

    const paymentSessionId = created.data.paymentSessionId;
    if (!paymentSessionId) {
      throw new Error("Cashfree could not start this payment. Please try again.");
    }

    // Cashfree's SDK redirects (no success callback), so the confirmation
    // session is stored first and resumed when the customer returns.
    saveConfirmingSession({ orderId: order.id, provider, startedAt: Date.now() });
    setConfirmTimedOut(false);
    await openCashfreeCheckout({
      paymentSessionId,
      returnUrl: `${window.location.origin}/checkout?step=payment&retryOrderId=${encodeURIComponent(
        order.id
      )}`,
      mode: created.data.environment ?? "sandbox",
    });
  };

  // Resume a confirmation session that was interrupted by a redirect.
  useEffect(() => {
    if (!pendingOrder) return;
    const session = loadConfirmingSession();
    if (session && session.orderId === pendingOrder.id) {
      setConfirming(session);
    }
  }, [pendingOrder]);

  // Ask the server until it confirms the payment (max ~60s), then fall back
  // to a calm message instead of guessing.
  useEffect(() => {
    if (!confirming) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const deadline = confirming.startedAt + CONFIRM_TIMEOUT_MS;

    const tick = async () => {
      const res = await recheckOrderPaymentAction(confirming.orderId);
      if (cancelled) return;

      if (res.ok && res.data.paymentStatus === "paid") {
        finishPaidOrder(confirming.orderId, res.data.orderStatus);
        return;
      }

      if (Date.now() >= deadline) {
        clearConfirmingSession();
        setConfirming(null);
        setConfirmTimedOut(true);
        return;
      }

      timer = setTimeout(tick, CONFIRM_POLL_MS);
    };

    timer = setTimeout(tick, CONFIRM_POLL_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [confirming, finishPaidOrder]);

  const retryConfirmation = () => {
    if (!pendingOrder) return;
    const provider =
      pendingOrder.paymentMethod === "cashfree" ? "cashfree" : "razorpay";
    const session: ConfirmingSession = {
      orderId: pendingOrder.id,
      provider,
      startedAt: Date.now(),
    };
    saveConfirmingSession(session);
    setConfirmTimedOut(false);
    setConfirming(session);
  };

  if (!isCartInitialized || (!summaryTotals && !retryOrderId)) {
    return (
      <div className="space-y-6 py-2">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  const canPay =
    Boolean(selectedAddress) &&
    Boolean(selectedMethod) &&
    Boolean(summaryTotals) &&
    !isProcessingPay &&
    // Gateways can only be offered once the server has said they are
    // configured; Manual UPI never depends on that answer.
    (availability !== null ||
      selectedMethod === "manual_upi" ||
      selectedMethod === "cod");

  const displayItems =
    items.length > 0
      ? items.map((i) => ({
          id: i.id,
          title: i.product.title,
          image: i.product.images[0]?.url ?? "default",
          category: i.product.category,
          sellerName: i.product.sellerName,
          quantity: i.quantity,
          unitPrice: i.product.price,
          totalPrice: i.product.price * i.quantity,
        }))
      : (pendingOrder?.items || []).map((i) => ({
          id: i.id,
          title: i.title,
          image: i.image,
          category: undefined,
          sellerName: i.sellerName,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          totalPrice: i.itemTotal,
        }));

  const stepsMeta = [
    { id: 1 as CheckoutStep, label: "Address", icon: MapPin },
    { id: 2 as CheckoutStep, label: "Review", icon: PackageCheck },
    { id: 3 as CheckoutStep, label: "Payment", icon: CreditCard },
  ];

  return (
    <div className="space-y-6 py-2 pb-28 lg:pb-10">
      {/* Live status announcement for screen readers */}
      <div className="sr-only" aria-live="polite">
        {isProcessingPay
          ? "Validating items and preparing payment..."
          : `Checkout step ${step} of 3: ${stepsMeta.find((s) => s.id === step)?.label || ""}`}
      </div>

      {/* Header & Back to Cart */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Cart</span>
          </Link>
          <h1 className="text-display-sm font-bold text-text-primary">
            Checkout
          </h1>
        </div>
      </div>

      {/* 3-Step Progress Indicator */}
      <nav
        aria-label="Checkout progress"
        className="p-3 sm:p-4 rounded-2xl bg-surface border border-border/80 shadow-soft-xs"
      >
        <ol className="grid grid-cols-3 gap-2">
          {stepsMeta.map((s) => {
            const isCurrent = step === s.id;
            const isCompleted = step > s.id;
            const canJump = s.id < step || (s.id === 2 && Boolean(selectedAddress)) || (s.id === 3 && Boolean(selectedAddress));
            const Icon = s.icon;

            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={!canJump && !isCurrent}
                  onClick={() => canJump && goToStep(s.id)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={cn(
                    "w-full min-h-[44px] px-2 sm:px-3 py-2 rounded-xl flex items-center justify-center gap-2 text-caption font-semibold transition-colors",
                    isCurrent
                      ? "bg-primary text-white shadow-soft-xs"
                      : isCompleted
                      ? "bg-status-success-subtle text-status-success hover:bg-status-success-subtle/80"
                      : "bg-surface-soft text-text-muted disabled:opacity-70"
                  )}
                >
                  <span
                    className={cn(
                      "w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0",
                      isCurrent
                        ? "bg-white/20 text-white"
                        : isCompleted
                        ? "bg-status-success text-white"
                        : "bg-border/80 text-text-secondary"
                    )}
                  >
                    {isCompleted ? <Check className="w-3 h-3" /> : s.id}
                  </span>
                  <Icon className="w-4 h-4 hidden sm:block shrink-0" />
                  <span>{s.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Stock / Price Validation Banner */}
      {validationError && (
        <div
          role="alert"
          aria-live="assertive"
          className="p-4 sm:p-5 rounded-2xl bg-status-error-subtle border border-status-error/30 space-y-2.5"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-status-error shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <p className="text-body-sm font-semibold text-status-error">
                {validationError.message}
              </p>
              {validationError.details && validationError.details.length > 0 && (
                <ul className="list-disc list-inside text-caption text-text-primary space-y-0.5">
                  {validationError.details.map((detail, idx) => (
                    <li key={idx}>{detail}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="pl-8">
            <Link href="/cart">
              <Button variant="outline" size="md">
                Update Cart
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Main Two-Column Desktop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left: Active Step Content */}
        <div className="lg:col-span-8">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.section
                key="step-1"
                variants={fadeInUp}
                initial="hidden"
                animate="visible"
                exit="exit"
                aria-labelledby="step-address-heading"
                className="bg-surface rounded-3xl border border-border/80 shadow-soft-xs p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2
                      id="step-address-heading"
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-h3 font-bold text-text-primary focus:outline-none"
                    >
                      1. Select Delivery Address
                    </h2>
                    <p className="text-caption text-text-secondary mt-0.5">
                      Choose where your handcrafted parcel should be delivered
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={handleOpenAddAddress}
                    leftIcon={<Plus className="w-4 h-4" />}
                  >
                    Add new address
                  </Button>
                </div>

                {isLoadingAddresses ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Skeleton className="h-36 w-full rounded-2xl" />
                    <Skeleton className="h-36 w-full rounded-2xl" />
                  </div>
                ) : addressError ? (
                  <div className="p-5 rounded-2xl bg-surface-soft border border-status-error/30 text-center space-y-3">
                    <p className="text-body-sm text-status-error font-medium">{addressError}</p>
                    <Button variant="secondary" size="md" onClick={loadAddresses}>
                      Retry
                    </Button>
                  </div>
                ) : addresses.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-surface-soft border border-border/70 text-center space-y-3">
                    <MapPin className="w-8 h-8 text-primary mx-auto" />
                    <div>
                      <p className="text-body-sm font-semibold text-text-primary">
                        No delivery address saved
                      </p>
                      <p className="text-caption text-text-secondary mt-0.5">
                        Add your delivery address to continue to order review.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={handleOpenAddAddress}
                      leftIcon={<Plus className="w-4 h-4" />}
                    >
                      Add new address
                    </Button>
                  </div>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label="Saved delivery addresses"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    {addresses.map((addr) => {
                      const isSelected = selectedAddressId === addr.id;
                      const TypeIcon =
                        addr.type === "work"
                          ? Briefcase
                          : addr.type === "other"
                          ? Building
                          : Home;

                      return (
                        <div
                          key={addr.id}
                          onClick={() => setSelectedAddressId(addr.id)}
                          className={cn(
                            "p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3",
                            isSelected
                              ? "border-primary bg-primary-subtle/20 ring-1 ring-primary/30 shadow-soft-xs"
                              : "border-border/80 bg-surface hover:border-border"
                          )}
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                                <input
                                  type="radio"
                                  name="checkout-address"
                                  checked={isSelected}
                                  onChange={() => setSelectedAddressId(addr.id)}
                                  className="w-4 h-4 text-primary accent-primary shrink-0"
                                />
                                <span className="font-semibold text-body-sm text-text-primary truncate">
                                  {addr.fullName}
                                </span>
                              </label>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-soft border border-border text-text-secondary capitalize">
                                  <TypeIcon className="w-3 h-3" />
                                  {addr.type}
                                </span>
                                {addr.isDefault && (
                                  <Badge variant="primary" size="sm">
                                    Default
                                  </Badge>
                                )}
                              </div>
                            </div>

                            <div className="pl-6 text-caption text-text-secondary space-y-0.5">
                              <p className="line-clamp-2">{addr.addressLine1}</p>
                              {addr.addressLine2 && (
                                <p className="line-clamp-1">{addr.addressLine2}</p>
                              )}
                              <p className="font-medium text-text-primary">
                                {addr.city}, {addr.state} — {addr.pincode}
                              </p>
                              <p className="text-text-muted">Mobile: +91 {addr.phone}</p>
                            </div>
                          </div>

                          <div className="pl-6 flex justify-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingAddress(addr);
                                setIsAddressModalOpen(true);
                              }}
                              leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                              className="min-h-[44px] px-3 text-caption"
                            >
                              Edit
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    disabled={!selectedAddress}
                    onClick={() => goToStep(2)}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Continue to Review
                  </Button>
                </div>
              </motion.section>
            )}

            {step === 2 && (
              <motion.section
                key="step-2"
                variants={fadeInUp}
                initial="hidden"
                animate="visible"
                exit="exit"
                aria-labelledby="step-review-heading"
                className="bg-surface rounded-3xl border border-border/80 shadow-soft-xs p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2
                      id="step-review-heading"
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-h3 font-bold text-text-primary focus:outline-none"
                    >
                      2. Review Your Order
                    </h2>
                    <p className="text-caption text-text-secondary mt-0.5">
                      Confirm items, quantities, and delivery details
                    </p>
                  </div>

                  <Link
                    href="/cart"
                    className="inline-flex items-center gap-1 min-h-[44px] px-2 text-caption font-semibold text-primary hover:underline"
                  >
                    Edit cart
                  </Link>
                </div>

                {/* Selected Delivery Address Snapshot */}
                {selectedAddress && (
                  <div className="p-4 rounded-2xl bg-surface-soft/80 border border-border/70 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 text-caption">
                      <span className="font-semibold text-text-primary block">
                        Delivering to {selectedAddress.fullName} ({selectedAddress.type})
                      </span>
                      <p className="text-text-secondary">
                        {selectedAddress.addressLine1}, {selectedAddress.city},{" "}
                        {selectedAddress.state} - {selectedAddress.pincode}
                      </p>
                      <p className="text-text-muted">Mobile: +91 {selectedAddress.phone}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => goToStep(1)}
                      className="min-h-[44px] shrink-0 text-caption"
                    >
                      Change
                    </Button>
                  </div>
                )}

                {/* Estimated Delivery Note */}
                <div
                  className={cn(
                    "p-3.5 rounded-xl border flex items-center gap-2.5 text-caption font-medium",
                    deliveryEstimate?.available === false
                      ? "bg-status-error-subtle border-status-error/25 text-status-error"
                      : "bg-status-success-subtle border-status-success/25 text-status-success"
                  )}
                >
                  <Truck className="w-4 h-4 shrink-0" />
                  <span>
                    {deliveryEstimate?.available === false
                      ? `We don't deliver to ${deliveryPincode} yet — contact support and we'll try to help.`
                      : deliveryEstimate?.available && deliveryEstimate.estimatedDays
                        ? `Estimated delivery in ${deliveryEstimate.estimatedDays} business day${
                            deliveryEstimate.estimatedDays === 1 ? "" : "s"
                          } to ${deliveryPincode}.`
                        : `Estimated delivery in ${siteConfig.shipping.estimatedDaysMin}–${siteConfig.shipping.estimatedDaysMax} business days from dispatch.`}
                  </span>
                </div>

                {/* Items List */}
                <div className="divide-y divide-border/60 border border-border/70 rounded-2xl overflow-hidden">
                  {displayItems.map((item) => (
                    <div key={item.id} className="p-4 flex items-center gap-3.5 bg-surface">
                      <div className="w-16 h-20 rounded-xl overflow-hidden shrink-0 border border-border/60">
                        <ProductImage
                          imageKey={item.image}
                          title={item.title}
                          category={item.category}
                          aspectRatio="4/5"
                          className="w-full h-full"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <h3 className="text-body-sm font-semibold text-text-primary line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="text-caption text-text-muted truncate">
                          By {item.sellerName}
                        </p>
                        <p className="text-caption text-text-secondary mt-1">
                          Qty: <strong className="text-text-primary">{item.quantity}</strong> ·{" "}
                          {formatINR(item.unitPrice)} each
                        </p>
                      </div>

                      <div className="text-right shrink-0 font-bold text-body-sm text-text-primary">
                        {formatINR(item.totalPrice)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Price Breakdown inside Review */}
                {summaryTotals && (
                  <div className="p-4 rounded-2xl bg-surface-soft/60 border border-border/70 space-y-2.5 text-body-sm lg:hidden">
                    <div className="flex justify-between text-text-secondary">
                      <span>Items Total (MRP)</span>
                      <span className="text-text-primary font-medium">
                        {formatINR(summaryTotals.totalMrp)}
                      </span>
                    </div>
                    {summaryTotals.discount > 0 && (
                      <div className="flex justify-between text-status-success font-medium">
                        <span>Discount</span>
                        <span>- {formatINR(summaryTotals.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-text-secondary">
                      <span>Delivery Fee</span>
                      <span>
                        {summaryTotals.deliveryFee === 0 ? (
                          <Badge variant="success" size="sm">
                            Free
                          </Badge>
                        ) : (
                          formatINR(summaryTotals.deliveryFee)
                        )}
                      </span>
                    </div>
                    {summaryTotals.platformFee > 0 && (
                      <div className="flex justify-between text-text-secondary">
                        <span>Platform Fee</span>
                        <span>{formatINR(summaryTotals.platformFee)}</span>
                      </div>
                    )}
                    <div className="pt-2.5 border-t border-border flex justify-between font-bold text-text-primary text-body">
                      <span>Total Payable</span>
                      <span>{formatINR(summaryTotals.totalPayable)}</span>
                    </div>
                    {summaryTotals.discount > 0 && (
                      <p className="text-caption font-semibold text-status-success">
                        You saved {formatINR(summaryTotals.discount)} on this order
                      </p>
                    )}
                  </div>
                )}

                <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => goToStep(1)}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Back to Address
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    onClick={() => goToStep(3)}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Continue to Payment
                  </Button>
                </div>
              </motion.section>
            )}

            {step === 3 && (
              <motion.section
                key="step-3"
                variants={fadeInUp}
                initial="hidden"
                animate="visible"
                exit="exit"
                aria-labelledby="step-payment-heading"
                className="bg-surface rounded-3xl border border-border/80 shadow-soft-xs p-5 sm:p-6 space-y-5"
              >
                <div>
                  <h2
                    id="step-payment-heading"
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-h3 font-bold text-text-primary focus:outline-none"
                  >
                    3. Choose Payment Method
                  </h2>
                  <p className="text-caption text-text-secondary mt-0.5">
                    100% prepaid checkout · Safe &amp; encrypted payments
                  </p>
                </div>

                {/* Enabled Payment Methods Radio Cards */}
                <div
                  role="radiogroup"
                  aria-label="Payment methods"
                  className="space-y-3"
                >
                  {availableMethods.map((method) => {
                    const isSelected = selectedMethod === method.id;
                    return (
                      <label
                        key={method.id}
                        className={cn(
                          "flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all min-h-[68px]",
                          isSelected
                            ? "border-primary bg-primary-subtle/20 ring-1 ring-primary/30 shadow-soft-xs"
                            : "border-border/80 bg-surface hover:border-border"
                        )}
                      >
                        <input
                          type="radio"
                          name="payment-method"
                          value={method.id}
                          checked={isSelected}
                          onChange={() => setSelectedMethod(method.id)}
                          className="mt-1 w-4 h-4 text-primary accent-primary shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-body-sm font-semibold text-text-primary">
                              {method.name}
                            </span>
                            {method.id === paymentsConfig.defaultMethod && (
                              <Badge variant="primary" size="sm">
                                Recommended
                              </Badge>
                            )}
                          </div>
                          <p className="text-caption text-text-secondary mt-0.5">
                            {method.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}

                  {/* Disabled for now: Cash on Delivery UI option (hidden when paymentsConfig.cod.enabled === false)
                  {paymentsConfig.cod.enabled && (
                    <label
                      className={cn(
                        "flex items-start gap-3.5 p-4 rounded-2xl border cursor-pointer transition-all min-h-[68px]",
                        selectedMethod === "cod"
                          ? "border-primary bg-primary-subtle/20 ring-1 ring-primary/30 shadow-soft-xs"
                          : "border-border/80 bg-surface hover:border-border"
                      )}
                    >
                      <input
                        type="radio"
                        name="payment-method"
                        value="cod"
                        checked={selectedMethod === "cod"}
                        onChange={() => setSelectedMethod("cod")}
                        className="mt-1 w-4 h-4 text-primary accent-primary shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <span className="text-body-sm font-semibold text-text-primary">
                          {paymentsConfig.methods.cod.name}
                        </span>
                        <p className="text-caption text-text-secondary mt-0.5">
                          {paymentsConfig.methods.cod.description}
                        </p>
                      </div>
                    </label>
                  )}
                  */}
                </div>

                {selectedMethod === "razorpay" && (
                  <p className="text-caption text-text-muted text-center">
                    Secure payment powered by Razorpay · UPI, cards &amp;
                    netbanking
                  </p>
                )}
                {selectedMethod === "cashfree" && (
                  <p className="text-caption text-text-muted text-center">
                    Secure payment powered by Cashfree · UPI, cards &amp;
                    netbanking
                  </p>
                )}

                <div className="p-3.5 rounded-xl bg-surface-soft border border-border/60 flex items-center gap-2.5 text-caption text-text-secondary">
                  <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
                  <span>
                    Prepaid only: helps independent artisans source authentic materials for your order.
                  </span>
                </div>

                <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => goToStep(2)}
                    disabled={isProcessingPay}
                    leftIcon={<ArrowLeft className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Back to Review
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    disabled={!canPay}
                    isLoading={isProcessingPay}
                    onClick={handlePayNow}
                    className="hidden sm:inline-flex min-w-[200px]"
                  >
                    {summaryTotals ? `Pay ${formatINR(summaryTotals.totalPayable)}` : "Pay Now"}
                  </Button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Sticky Order Summary (Desktop) */}
        {summaryTotals && (
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
            <div className="p-6 rounded-3xl bg-surface border border-border/80 shadow-soft-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <h2 className="text-h3 font-bold text-text-primary">
                  Order Summary
                </h2>
                <span className="text-caption text-text-muted">
                  {displayItems.reduce((sum, i) => sum + i.quantity, 0)} items
                </span>
              </div>

              <div className="space-y-3 text-body-sm">
                <div className="flex items-center justify-between text-text-secondary">
                  <span>Items Total (MRP)</span>
                  <span className="text-text-primary font-medium">
                    {formatINR(summaryTotals.totalMrp)}
                  </span>
                </div>

                {summaryTotals.discount > 0 && (
                  <div className="flex items-center justify-between text-status-success font-medium">
                    <span>Discount</span>
                    <span>- {formatINR(summaryTotals.discount)}</span>
                  </div>
                )}

                <div className="flex items-center justify-between text-text-secondary">
                  <span>Delivery Fee</span>
                  <span>
                    {summaryTotals.deliveryFee === 0 ? (
                      <Badge variant="success" size="sm">
                        Free
                      </Badge>
                    ) : (
                      formatINR(summaryTotals.deliveryFee)
                    )}
                  </span>
                </div>

                {summaryTotals.platformFee > 0 && (
                  <div className="flex items-center justify-between text-text-secondary">
                    <span>Platform Fee</span>
                    <span>{formatINR(summaryTotals.platformFee)}</span>
                  </div>
                )}

                <div className="pt-3 border-t border-border flex items-baseline justify-between">
                  <div>
                    <span className="text-h3 font-bold text-text-primary block">
                      Total Payable
                    </span>
                    <span className="text-[11px] text-text-muted">
                      Inclusive of all taxes
                    </span>
                  </div>
                  <span className="text-h2 font-bold text-text-primary">
                    {formatINR(summaryTotals.totalPayable)}
                  </span>
                </div>
              </div>

              {summaryTotals.discount > 0 && (
                <div className="p-2.5 rounded-xl bg-status-success-subtle border border-status-success/30 text-center text-caption font-semibold text-status-success flex items-center justify-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>You saved {formatINR(summaryTotals.discount)}</span>
                </div>
              )}

              {step === 3 && (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={!canPay}
                  isLoading={isProcessingPay}
                  onClick={handlePayNow}
                >
                  Pay {formatINR(summaryTotals.totalPayable)}
                </Button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Sticky Mobile Bottom Bar (shown on Step 3 Payment) */}
      {step === 3 && summaryTotals && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface border-t border-border p-3 pb-safe shadow-bottom-nav">
          <div className="flex items-center justify-between gap-4">
            <div>
              <span className="text-[11px] text-text-muted block">Total Payable</span>
              <span className="text-h3 font-bold text-text-primary leading-tight">
                {formatINR(summaryTotals.totalPayable)}
              </span>
            </div>

            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={!canPay}
              isLoading={isProcessingPay}
              onClick={handlePayNow}
              className="flex-1"
            >
              Pay {formatINR(summaryTotals.totalPayable)}
            </Button>
          </div>
        </div>
      )}

      {/* Inline Add / Edit Address Modal */}
      <AddressFormModal
        isOpen={isAddressModalOpen}
        onClose={() => {
          setIsAddressModalOpen(false);
          setEditingAddress(null);
        }}
        initialData={editingAddress}
        onSave={handleSaveAddress}
        isSaving={isSavingAddress}
      />

      {/* Simulated Razorpay / Cashfree Sheet (mock mode only) */}
      {pendingOrder && (
        <PaymentGatewaySheet
          isOpen={gatewaySheetOpen}
          provider={activeGateway}
          orderNumber={pendingOrder.orderNumber}
          amount={pendingOrder.totalPayable}
          onOutcome={handleGatewayOutcome}
          onClose={() => setGatewaySheetOpen(false)}
        />
      )}

      {/* Confirming phase: only the server can declare a payment successful */}
      <AnimatePresence>
        {(confirming || confirmTimedOut) && (
          <motion.div
            key="confirming-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-live="polite"
          >
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-sm rounded-3xl bg-surface border border-border p-6 space-y-4 text-center shadow-soft-sm"
            >
              {confirmTimedOut ? (
                <>
                  <AlertCircle className="w-10 h-10 text-text-secondary mx-auto" />
                  <div className="space-y-1.5">
                    <h3 className="text-h3 font-bold text-text-primary">
                      We are still confirming your payment
                    </h3>
                    <p className="text-caption text-text-secondary">
                      Please do not pay again. If the payment went through, your
                      order confirms automatically and we will notify you.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      fullWidth
                      onClick={retryConfirmation}
                    >
                      Check again
                    </Button>
                    <Link
                      href={
                        pendingOrder
                          ? `/payment-failed/${encodeURIComponent(pendingOrder.id)}`
                          : "/orders"
                      }
                    >
                      <Button type="button" variant="outline" size="lg" fullWidth>
                        View payment status
                      </Button>
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <div
                    aria-hidden="true"
                    className="w-12 h-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin mx-auto"
                  />
                  <div className="space-y-1.5">
                    <h3 className="text-h3 font-bold text-text-primary">
                      Confirming your payment…
                    </h3>
                    <p className="text-caption text-text-secondary">
                      Please keep this page open. This usually takes a few
                      seconds.
                    </p>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    Secure payment powered by{" "}
                    {confirming?.provider === "cashfree"
                      ? "Cashfree"
                      : "Razorpay"}
                  </p>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
