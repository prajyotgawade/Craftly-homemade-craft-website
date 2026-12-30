"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { siteConfig } from "@/config/site";
import { businessDetails } from "@/content/business";
import { legalLinks } from "@/content/legal";
import { Container } from "./Container";

/**
 * Desktop footer (Phase 8F): business identity, GSTIN, policy links and
 * support contact. Hidden on mobile, where the bottom tab bar owns
 * navigation and the Account page carries the "About & policies" section.
 */
export const Footer: React.FC = () => {
  const year = new Date().getFullYear();

  return (
    <footer
      className="hidden lg:block border-t border-border/80 bg-surface mt-12"
      aria-label="Site footer"
    >
      <Container>
        <div className="py-10 grid grid-cols-12 gap-8">
          {/* Brand */}
          <div className="col-span-4 space-y-3">
            <p className="text-h3 font-bold text-text-primary">
              {siteConfig.name}
            </p>
            <p className="text-caption text-text-secondary leading-relaxed">
              {siteConfig.tagline}. A marketplace for independent Indian
              artisans — handmade, prepaid, delivered across India.
            </p>
            <p className="text-caption text-text-muted">
              {businessDetails.legalName}
            </p>
            <p className="text-caption text-text-muted leading-relaxed">
              {businessDetails.addressLines.slice(1).join(", ")}
            </p>
            {businessDetails.gstin ? (
              <p className="text-caption font-medium text-text-secondary">
                GSTIN: {businessDetails.gstin}
              </p>
            ) : null}
          </div>

          {/* Policies */}
          <nav className="col-span-4" aria-label="Policies and information">
            <p className="text-caption font-semibold text-text-primary uppercase tracking-wide mb-3">
              About &amp; policies
            </p>
            <ul className="space-y-1">
              {legalLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex items-center min-h-[36px] text-body-sm text-text-secondary hover:text-primary transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Support */}
          <div className="col-span-4 space-y-3">
            <p className="text-caption font-semibold text-text-primary uppercase tracking-wide">
              Support
            </p>
            <ul className="space-y-1.5 text-body-sm text-text-secondary">
              <li>
                <a
                  href={`mailto:${businessDetails.supportEmail}`}
                  className="hover:text-primary transition-colors"
                >
                  {businessDetails.supportEmail}
                </a>
              </li>
              <li>
                <a
                  href={`tel:${businessDetails.supportPhone.replace(/\s/g, "")}`}
                  className="hover:text-primary transition-colors"
                >
                  {businessDetails.supportPhone}
                </a>
              </li>
              <li className="text-caption text-text-muted">
                {businessDetails.supportHours}
              </li>
            </ul>
            <p className="flex items-center gap-1.5 text-caption text-text-secondary pt-1">
              <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" />
              Prepaid orders only · Secure gateway payments
            </p>
          </div>
        </div>

        <div className="py-5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-caption text-text-muted">
          <p>
            © {year} {businessDetails.legalName}. All rights reserved.
          </p>
          <p>Handcrafted in India</p>
        </div>
      </Container>
    </footer>
  );
};
