"use client";

import React, { useState } from "react";
import {
  Heart,
  ShoppingBag,
  Sparkles,
  Search,
  Bell,
  Trash2,
  Share2,
  Check,
  AlertCircle,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Badge } from "@/components/ui/Badge";
import { Chip } from "@/components/ui/Chip";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Rating } from "@/components/ui/Rating";
import { PriceTag } from "@/components/ui/PriceTag";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { Divider } from "@/components/ui/Divider";
import { Modal } from "@/components/ui/Modal";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useToast } from "@/components/ui/Toast";
import { siteConfig } from "@/config/site";

export default function DesignSystemPage() {
  const { showToast } = useToast();

  // State for interactive widgets
  const [inputValue, setInputValue] = useState("");
  const [searchVal, setSearchVal] = useState("Handmade soy candle");
  const [selectedChip, setSelectedChip] = useState("Pottery");
  const [interactiveRating, setInteractiveRating] = useState(4);
  const [quantity, setQuantity] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [buttonLoading, setButtonLoading] = useState(false);

  return (
    <div className="space-y-12 py-6 max-w-5xl">
      {/* Header */}
      <div className="border-b border-border pb-6 space-y-2">
        <div className="inline-flex items-center gap-2">
          <Badge variant="primary" dot>
            Design Tokens & Component Lab
          </Badge>
          <Badge variant="secondary">WCAG AA Compliant</Badge>
        </div>
        <h1 className="text-display-lg font-bold text-text-primary">
          Craftly Design System
        </h1>
        <p className="text-body text-text-secondary max-w-2xl">
          Visual documentation of our warm handmade identity tokens, accessibility rules (44px touch targets), micro-interactions, and reusable UI components.
        </p>
      </div>

      {/* SECTION 1: COLOR PALETTE */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">1. Color Tokens</h2>
          <p className="text-caption text-text-secondary">
            Defined as CSS variables in <code>globals.css</code> and mapped to Tailwind tokens.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <ColorSwatch name="Background" value="#FBF8F4" bgClass="bg-background" textDark />
          <ColorSwatch name="Surface" value="#FFFFFF" bgClass="bg-surface" textDark bordered />
          <ColorSwatch name="Surface Soft" value="#F4EEE7" bgClass="bg-surface-soft" textDark />
          <ColorSwatch name="Primary" value="#B24A33" bgClass="bg-primary" textLight />
          <ColorSwatch name="Primary Hover" value="#9E3F2B" bgClass="bg-primary-hover" textLight />
          <ColorSwatch name="Secondary" value="#F2B84B" bgClass="bg-secondary" textDark />
          <ColorSwatch name="Text Primary" value="#1F1B16" bgClass="bg-text-primary" textLight />
          <ColorSwatch name="Text Secondary" value="#6B635A" bgClass="bg-text-secondary" textLight />
          <ColorSwatch name="Border" value="#E8DFD3" bgClass="bg-border" textDark />
          <ColorSwatch name="Success" value="#1F7A46" bgClass="bg-status-success" textLight />
          <ColorSwatch name="Error" value="#D64545" bgClass="bg-status-error" textLight />
          <ColorSwatch name="Warning" value="#E0A21B" bgClass="bg-status-warning" textLight />
        </div>
      </section>

      {/* SECTION 2: TYPOGRAPHY SCALE */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">2. Typography Scale</h2>
          <p className="text-caption text-text-secondary">
            Set in <strong>Plus Jakarta Sans</strong> with proportional line-heights and tracking.
          </p>
        </div>

        <Card className="p-6 space-y-4">
          <div className="space-y-1 pb-3 border-b border-border/50">
            <span className="text-caption text-text-muted">Display Lg — 36px / 700</span>
            <div className="text-display-lg">Handcrafted Treasures</div>
          </div>
          <div className="space-y-1 pb-3 border-b border-border/50">
            <span className="text-caption text-text-muted">Display Sm — 30px / 700</span>
            <div className="text-display-sm">Artisan Stories & Collections</div>
          </div>
          <div className="space-y-1 pb-3 border-b border-border/50">
            <span className="text-caption text-text-muted">Heading 1 — 24px / 700</span>
            <div className="text-h1">Terracotta Pottery & Crafts</div>
          </div>
          <div className="space-y-1 pb-3 border-b border-border/50">
            <span className="text-caption text-text-muted">Heading 2 — 20px / 600</span>
            <div className="text-h2">Popular Artisan Picks</div>
          </div>
          <div className="space-y-1 pb-3 border-b border-border/50">
            <span className="text-caption text-text-muted">Heading 3 — 18px / 600</span>
            <div className="text-h3">Hand-poured Soy Candle</div>
          </div>
          <div className="space-y-1 pb-3 border-b border-border/50">
            <span className="text-caption text-text-muted">Body — 15px / 400</span>
            <div className="text-body text-text-secondary">
              Each piece is created individually by local artisans, ensuring that no two items are ever entirely identical.
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-caption text-text-muted">Caption — 12px / 500</span>
            <div className="text-caption text-text-muted">
            Free delivery on orders above ₹{siteConfig.shipping.freeDeliveryThreshold} • All taxes included
          </div>
          </div>
        </Card>
      </section>

      {/* SECTION 3: BUTTONS & INTERACTION */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">3. Buttons & IconButtons</h2>
          <p className="text-caption text-text-secondary">
            Spring micro-press animation (scale 0.965), &gt;= 44px touch targets on mobile, loading and disabled states.
          </p>
        </div>

        <Card className="p-6 space-y-6">
          {/* Variants */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Variants</span>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary">Primary Action</Button>
              <Button variant="secondary">Secondary Action</Button>
              <Button variant="outline">Outline Action</Button>
              <Button variant="ghost">Ghost Action</Button>
            </div>
          </div>

          {/* Sizes */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Sizes</span>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">Small (36px)</Button>
              <Button size="md">Medium (44px touch)</Button>
              <Button size="lg">Large (48px)</Button>
            </div>
          </div>

          {/* States & Icons */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Icons, Loading & Disabled</span>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                leftIcon={<ShoppingBag className="w-4 h-4" />}
              >
                Add to Cart
              </Button>
              <Button
                variant="secondary"
                rightIcon={<Sparkles className="w-4 h-4 text-secondary" />}
              >
                Wishlist
              </Button>
              <Button
                variant="primary"
                isLoading={buttonLoading}
                onClick={() => {
                  setButtonLoading(true);
                  setTimeout(() => setButtonLoading(false), 2000);
                }}
              >
                {buttonLoading ? "Processing" : "Click to Test Loading"}
              </Button>
              <Button variant="primary" disabled>
                Disabled
              </Button>
            </div>
          </div>

          {/* Icon Buttons */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Icon Buttons (with optional badges)</span>
            <div className="flex flex-wrap items-center gap-3">
              <IconButton aria-label="Cart" icon={<ShoppingBag className="w-5 h-5" />} badge={3} />
              <IconButton aria-label="Notifications" icon={<Bell className="w-5 h-5" />} badge />
              <IconButton aria-label="Wishlist" icon={<Heart className="w-5 h-5 text-primary" />} variant="secondary" />
              <IconButton aria-label="Share" icon={<Share2 className="w-5 h-5" />} variant="outline" />
              <IconButton aria-label="Delete" icon={<Trash2 className="w-5 h-5 text-status-error" />} variant="ghost" />
              <IconButton aria-label="Disabled" icon={<Heart className="w-5 h-5" />} disabled />
            </div>
          </div>
        </Card>
      </section>

      {/* SECTION 4: FORM CONTROLS */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">4. Form Inputs & Search</h2>
          <p className="text-caption text-text-secondary">
            Standardized focus rings, error messaging, and clear actions.
          </p>
        </div>

        <Card className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Customer Name"
              placeholder="e.g. Aditi Sharma"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              helperText="As printed on shipping label"
            />

            <Input
              label="Email Address"
              placeholder="aditi@example.com"
              defaultValue="invalid-email"
              error="Please enter a valid email address"
            />
          </div>

          <div className="space-y-1.5 pt-2">
            <label className="block text-caption font-semibold text-text-primary">
              Interactive Search Input (Type to test clear button)
            </label>
            <SearchInput
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              onClear={() => setSearchVal("")}
              placeholder="Search handcrafted products..."
            />
          </div>
        </Card>
      </section>

      {/* SECTION 5: BADGES & CHIPS */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">5. Badges & Filter Chips</h2>
          <p className="text-caption text-text-secondary">
            Semantic indicators for stock, discounts, and selectable categories.
          </p>
        </div>

        <Card className="p-6 space-y-4">
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Badges</span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary">Terracotta</Badge>
              <Badge variant="secondary" dot>Artisan Pick</Badge>
              <Badge variant="success" dot>In Stock</Badge>
              <Badge variant="warning">Low Stock</Badge>
              <Badge variant="error">Sold Out</Badge>
              <Badge variant="muted">Prepaid Only</Badge>
              <Badge variant="outline">Made in Jaipur</Badge>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <span className="text-caption font-semibold text-text-secondary">
              Interactive Filter Chips (Click to select)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {["All", "Pottery", "Candles", "Flowers", "Crochet"].map((category) => (
                <Chip
                  key={category}
                  label={category}
                  selected={selectedChip === category}
                  onSelect={() => setSelectedChip(category)}
                  onDismiss={selectedChip === category ? () => setSelectedChip("All") : undefined}
                />
              ))}
            </div>
          </div>
        </Card>
      </section>

      {/* SECTION 6: PRODUCT METRICS (RATING, PRICE, STEPPER) */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">6. E-Commerce Micro-Components</h2>
          <p className="text-caption text-text-secondary">
            Price tags with INR formatting, star ratings, and quantity steppers.
          </p>
        </div>

        <Card className="p-6 space-y-6">
          {/* Price Tags */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Price Tags (Small, Medium, Large)</span>
            <div className="flex flex-wrap items-center gap-6">
              <PriceTag price={749} mrp={1199} size="sm" />
              <PriceTag price={1499} mrp={2499} size="md" />
              <PriceTag price={3999} mrp={5999} size="lg" />
            </div>
          </div>

          {/* Rating */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Ratings (Read-only vs Interactive)</span>
            <div className="flex flex-wrap items-center gap-6">
              <Rating value={4.8} count={86} showScore size="sm" />
              <Rating value={4.5} count={124} showScore size="md" />
              <div className="flex items-center gap-2">
                <span className="text-caption text-text-muted">Try rating:</span>
                <Rating
                  value={interactiveRating}
                  interactive
                  onChange={setInteractiveRating}
                  size="md"
                />
              </div>
            </div>
          </div>

          {/* Quantity Stepper */}
          <div className="space-y-2">
            <span className="text-caption font-semibold text-text-secondary">Quantity Steppers</span>
            <div className="flex flex-wrap items-center gap-6">
              <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={10} size="sm" />
              <QuantityStepper value={quantity} onChange={setQuantity} min={1} max={10} size="md" />
              <QuantityStepper value={1} onChange={() => {}} disabled size="md" />
            </div>
          </div>
        </Card>
      </section>

      {/* SECTION 7: CARDS & SKELETONS */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">7. Cards & Skeleton Loaders</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card variant="default">
            <CardHeader>
              <CardTitle>Default Card</CardTitle>
              <CardDescription>Clean white surface with soft border</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-caption text-text-secondary">Standard container for content blocks.</p>
            </CardContent>
          </Card>

          <Card variant="elevated">
            <CardHeader>
              <CardTitle>Elevated Card</CardTitle>
              <CardDescription>Higher z-index shadow</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-caption text-text-secondary">Ideal for popovers and checkout steps.</p>
            </CardContent>
          </Card>

          <Card variant="flat">
            <CardHeader>
              <CardTitle>Flat Card</CardTitle>
              <CardDescription>Warm soft surface</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-caption text-text-secondary">Subtle background separation.</p>
            </CardContent>
          </Card>

          <Card variant="interactive">
            <CardHeader>
              <CardTitle>Interactive Card</CardTitle>
              <CardDescription>Hover & tap feedback</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-caption text-text-secondary">Product listing and category tiles.</p>
            </CardContent>
          </Card>
        </div>

        {/* Skeleton Previews */}
        <Card className="p-6 space-y-3">
          <span className="text-caption font-semibold text-text-secondary">Skeleton Loading States</span>
          <div className="flex items-center gap-4">
            <Skeleton variant="circular" className="w-12 h-12 shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        </Card>
      </section>

      {/* SECTION 8: MODALS, BOTTOM SHEET & TOASTS */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">8. Overlays, Dialogs & Toast Feedback</h2>
          <p className="text-caption text-text-secondary">
            Mobile bottom sheet with drag-to-dismiss gesture, dialog modals, and toast messages.
          </p>
        </div>

        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={() => setIsModalOpen(true)}>
              Open Centered Modal
            </Button>

            <Button variant="secondary" onClick={() => setIsSheetOpen(true)}>
              Open Bottom Sheet (Drag Down to Dismiss)
            </Button>
          </div>

          <Divider label="Test Toast Notifications" />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                showToast({
                  type: "success",
                  title: "Item added to cart",
                  description: "Terracotta Flower Vase is in your shopping bag.",
                })
              }
            >
              Success Toast
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                showToast({
                  type: "error",
                  title: "Payment verification failed",
                  description: "Please check your 12-digit UTR reference number.",
                })
              }
            >
              Error Toast
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                showToast({
                  type: "warning",
                  title: "Only 2 items remaining",
                  description: "High demand artisan drop.",
                })
              }
            >
              Warning Toast
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                showToast({
                  type: "info",
                  title: "New artisan joined Craftly",
                  description: "Explore Jaipur handcrafted brass bells.",
                })
              }
            >
              Info Toast
            </Button>
          </div>
        </Card>

        {/* Modal Instance */}
        <Modal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          title="Artisan Craftsmanship Guarantee"
          description="Every product on Craftly is handmade with non-toxic, sustainable materials."
        >
          <div className="space-y-3 py-2 text-body-sm text-text-secondary">
            <p>
              Every creation on Craftly is handmade by independent artisans and verified small-batch craft studios across India.
            </p>
            <Button variant="primary" fullWidth onClick={() => setIsModalOpen(false)}>
              Understood
            </Button>
          </div>
        </Modal>

        {/* BottomSheet Instance */}
        <BottomSheet
          isOpen={isSheetOpen}
          onClose={() => setIsSheetOpen(false)}
          title="Artisan Delivery Filters"
        >
          <div className="space-y-4 py-2">
            <p className="text-body-sm text-text-secondary">
              Swipe down on the handle or drag down anywhere on the sheet to dismiss.
            </p>
            <div className="flex flex-wrap gap-2">
              <Chip label="Ready to Ship" selected />
              <Chip label="Under ₹999" />
              <Chip label="Top Rated Artists" />
              <Chip label="Free Shipping" />
            </div>
            <Button variant="primary" fullWidth onClick={() => setIsSheetOpen(false)}>
              Apply Filters
            </Button>
          </div>
        </BottomSheet>
      </section>

      {/* SECTION 9: EMPTY STATE PREVIEW */}
      <section className="space-y-4">
        <div>
          <h2 className="text-h2 font-semibold text-text-primary">9. Empty State</h2>
        </div>
        <Card className="p-4">
          <EmptyState
            icon={<HelpCircle className="w-10 h-10 text-primary" />}
            title="Design System Complete"
            description="All tokens, foundation components, and the app shell are verified and ready for Phase 2."
            actionLabel="Go to Home"
            onAction={() => (window.location.href = "/")}
          />
        </Card>
      </section>
    </div>
  );
}

const ColorSwatch: React.FC<{
  name: string;
  value: string;
  bgClass: string;
  textDark?: boolean;
  textLight?: boolean;
  bordered?: boolean;
}> = ({ name, value, bgClass, textDark, bordered }) => {
  return (
    <div
      className={`p-3 rounded-2xl flex flex-col justify-between h-24 ${bgClass} ${
        bordered ? "border border-border" : ""
      } shadow-soft-xs`}
    >
      <span
        className={`text-caption font-semibold ${
          textDark ? "text-text-primary" : "text-white"
        }`}
      >
        {name}
      </span>
      <span
        className={`text-[11px] font-mono opacity-80 ${
          textDark ? "text-text-secondary" : "text-white/80"
        }`}
      >
        {value}
      </span>
    </div>
  );
};
