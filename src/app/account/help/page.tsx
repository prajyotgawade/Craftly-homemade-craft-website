"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Search,
  MessageCircle,
  Mail,
  Clock,
  ChevronDown,
  ChevronUp,
  Package,
} from "lucide-react";
import { faqs, faqCategories } from "@/data/faqs";
import { siteConfig } from "@/config/site";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

function HelpSupportContent() {
  const searchParams = useSearchParams();
  const orderNumber = searchParams.get("orderNumber");

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({
    faq_1: true,
    faq_6: true,
  });

  const toggleFaq = (id: string) => {
    setOpenFaqIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const filteredFaqs = faqs.filter((faq) => {
    const matchesCategory =
      selectedCategory === "all" || faq.category === selectedCategory;
    const matchesSearch =
      searchQuery.trim() === "" ||
      faq.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const emailHref = orderNumber
    ? `mailto:${siteConfig.contact.email}?subject=${encodeURIComponent(
        `Help with Craftly Order #${orderNumber}`
      )}`
    : `mailto:${siteConfig.contact.email}`;

  const whatsappHref = orderNumber
    ? `${siteConfig.contact.whatsappUrl}?text=${encodeURIComponent(
        `Hi Craftly Support, I need help with Order #${orderNumber}.`
      )}`
    : siteConfig.contact.whatsappUrl;

  return (
    <div className="space-y-6 py-2">
      {/* Header and Back Link */}
      <div>
        <Link
          href={orderNumber ? "/account/orders" : "/account"}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-caption font-medium text-text-secondary hover:text-text-primary transition-colors mb-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{orderNumber ? "Back to My Orders" : "Back to Account"}</span>
        </Link>

        <div>
          <h1 className="text-display-sm font-bold text-text-primary">
            Help &amp; Support
          </h1>
          <p className="text-caption text-text-secondary">
            Answers on shipping, returns, payments, and order support
          </p>
        </div>
      </div>

      {/* Prefilled Order Context Banner */}
      {orderNumber && (
        <div className="p-4 rounded-2xl bg-primary-subtle/50 border border-primary/25 flex items-center gap-3 text-body-sm">
          <Package className="w-5 h-5 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-text-primary">
              Support for Order <span className="font-mono">#{orderNumber}</span>
            </p>
            <p className="text-caption text-text-secondary">
              Your order number is pre-filled when you contact us via Email or WhatsApp below.
            </p>
          </div>
        </div>
      )}

      {/* Contact Us Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-border/80 shadow-soft-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-h3 font-bold text-text-primary">Contact us</h2>
            <p className="text-caption text-text-secondary mt-0.5">
              Need help with an order or delivery? Reach our support desk directly.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-caption text-text-secondary bg-surface-soft px-3 py-1.5 rounded-xl border border-border/60 self-start sm:self-auto">
            <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>{siteConfig.contact.supportHours}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Email Support */}
          <a
            href={emailHref}
            className="flex items-center justify-between gap-3 p-4 rounded-xl bg-surface-soft/70 border border-border/70 hover:border-primary/40 transition-colors min-h-[60px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary-subtle text-primary flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-caption text-text-muted block">Support Email</span>
                <span className="text-body-sm font-semibold text-text-primary truncate block">
                  {siteConfig.contact.email}
                </span>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center justify-center h-11 px-5 text-body-sm font-medium rounded-xl bg-surface-soft text-text-primary border border-border/80">
              Email Us
            </span>
          </a>

          {/* WhatsApp Support */}
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 p-4 rounded-xl bg-surface-soft/70 border border-border/70 hover:border-status-success/40 transition-colors min-h-[60px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-status-success-subtle text-status-success flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-caption text-text-muted block">WhatsApp Support</span>
                <span className="text-body-sm font-semibold text-text-primary truncate block">
                  {siteConfig.contact.phone}
                </span>
              </div>
            </div>
            <span className="shrink-0 inline-flex items-center justify-center h-11 px-5 text-body-sm font-medium rounded-xl bg-surface-soft text-text-primary border border-border/80">
              WhatsApp
            </span>
          </a>
        </div>
      </div>

      {/* FAQ Search & Accordion */}
      <div className="space-y-4 pt-1">
        <div className="relative">
          <label htmlFor="faq-search" className="sr-only">
            Search frequently asked questions
          </label>
          <Search className="w-5 h-5 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="faq-search"
            type="search"
            placeholder="Search questions (e.g. shipping, returns, payment, damaged)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-12 pl-11 pr-4 bg-surface rounded-2xl border border-border text-body-sm focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-colors"
          />
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {faqCategories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={cn(
                  "px-4 py-2 rounded-xl text-caption font-medium transition-colors whitespace-nowrap min-h-[44px]",
                  isSelected
                    ? "bg-primary text-white font-semibold shadow-soft-xs"
                    : "bg-surface border border-border text-text-secondary hover:text-text-primary hover:bg-surface-soft"
                )}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* FAQs Accordion */}
        <div className="space-y-3 pt-1">
          {filteredFaqs.length > 0 ? (
            filteredFaqs.map((faq) => {
              const isOpen = !!openFaqIds[faq.id];
              const panelId = `faq-panel-${faq.id}`;
              return (
                <div
                  key={faq.id}
                  className="rounded-2xl bg-surface border border-border/80 shadow-soft-xs overflow-hidden transition-all"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleFaq(faq.id)}
                    className="w-full p-4 sm:p-5 min-h-[52px] flex items-center justify-between text-left gap-4 hover:bg-surface-soft/40 transition-colors"
                  >
                    <span className="font-semibold text-text-primary text-body-sm sm:text-body">
                      {faq.question}
                    </span>
                    <span className="text-text-muted shrink-0">
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-primary" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      id={panelId}
                      className="px-4 pb-4 sm:px-5 sm:pb-5 pt-0 text-body-sm text-text-secondary leading-relaxed border-t border-border/40"
                    >
                      <p className="pt-3">{faq.answer}</p>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center bg-surface rounded-2xl border border-border text-text-muted text-caption">
              No matching questions found for &ldquo;{searchQuery}&rdquo;. Try another keyword or reach out via email or WhatsApp above.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HelpSupportPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="space-y-4 py-4">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </div>
        }
      >
        <HelpSupportContent />
      </Suspense>
    </AuthGuard>
  );
}
