export interface FAQItem {
  id: string;
  category: "shipping" | "returns" | "payments" | "order_issues";
  question: string;
  answer: string;
}

export const faqCategories = [
  { id: "all", label: "All Questions" },
  { id: "shipping", label: "Shipping & Delivery" },
  { id: "returns", label: "Returns & Refunds" },
  { id: "payments", label: "Payments" },
  { id: "order_issues", label: "Order Issues" },
] as const;

export const faqs: FAQItem[] = [
  {
    id: "faq_1",
    category: "shipping",
    question: "How long does it take for handcrafted items to be dispatched?",
    answer:
      "Because our products are made by independent artisans with meticulous care, most orders are carefully packed and dispatched within 24 to 48 hours. Express courier delivery across metro cities in India typically takes 2–3 business days, and 4–5 business days for other regions.",
  },
  {
    id: "faq_2",
    category: "shipping",
    question: "How can I track my order status?",
    answer:
      "You can track your order under Account > My Orders. As soon as the artisan hands over the parcel to our courier partner, live tracking updates appear at every milestone from pickup to delivery.",
  },
  {
    id: "faq_3",
    category: "shipping",
    question: "Do you deliver to my PIN code?",
    answer:
      "Craftly delivers across 19,000+ PIN codes in India through verified courier partners. You can check estimated delivery times on any product page using the Delivery Checker.",
  },
  {
    id: "faq_4",
    category: "order_issues",
    question: "What should I do if my item arrives damaged or broken?",
    answer:
      "While our artisans use multi-layered eco-friendly cushioning, transit damage can occasionally happen. Please share photos of the parcel and item within 7 days of delivery via WhatsApp or our support email, and we will arrange a free replacement or full refund.",
  },
  {
    id: "faq_5",
    category: "order_issues",
    question: "My order is delayed or I received the wrong item. How do I get help?",
    answer:
      "Reach out to our support team via WhatsApp or email with your Order Number (e.g., CR-2026-XXXX). We coordinate directly with the artisan studio and courier partner to resolve the issue promptly.",
  },
  {
    id: "faq_6",
    category: "returns",
    question: "What is your replacement or refund policy?",
    answer:
      "We offer a 7-day replacement or refund guarantee if an item arrives damaged, defective, or significantly different from its description. Contact us within 7 days of delivery with photos to initiate a quick resolution.",
  },
  {
    id: "faq_7",
    category: "returns",
    question: "Can I cancel my order before dispatch?",
    answer:
      "You can cancel your order within 6 hours of placement from Account > My Orders before the artisan begins custom packing. Once dispatched, our standard 7-day replacement guarantee applies.",
  },
  {
    id: "faq_8",
    category: "payments",
    question: "Which payment methods are accepted?",
    answer:
      "We accept all major prepaid payment methods including UPI (Google Pay, PhonePe, Paytm, BHIM), Credit and Debit cards (Visa, MasterCard, RuPay), and Netbanking via secure encrypted payment gateways.",
  },
  {
    id: "faq_9",
    category: "payments",
    question: "Why is Cash on Delivery (COD) unavailable?",
    answer:
      "Craftly supports independent artisans who craft pieces in small batches and invest upfront in raw materials. Prepaid orders protect creators from unnecessary return freight losses.",
  },
  {
    id: "faq_10",
    category: "order_issues",
    question: "Why are there slight variations in handmade items?",
    answer:
      "Every piece on Craftly is handmade by independent artisans rather than mass-produced in a factory. Subtle variations in glaze, grain, weave, or color tone are natural hallmarks of authentic craft.",
  },
];
