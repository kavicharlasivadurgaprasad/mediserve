import type { DeliveryLocation, DemoStory, FaqItem } from "@/types";

export const DELIVERY_LOCATIONS: DeliveryLocation[] = [
  {
    id: "loc-hyd",
    city: "Hyderabad",
    pincode: "500032",
    etaLabel: "35–45 mins",
    hubLabel: "Gachibowli Pharmacy Hub",
  },
  {
    id: "loc-blr",
    city: "Bengaluru",
    pincode: "560038",
    etaLabel: "40–55 mins",
    hubLabel: "Indiranagar Pharmacy Hub",
  },
  {
    id: "loc-bom",
    city: "Mumbai",
    pincode: "400050",
    etaLabel: "45–60 mins",
    hubLabel: "Bandra West Pharmacy Hub",
  },
  {
    id: "loc-del",
    city: "New Delhi",
    pincode: "110016",
    etaLabel: "45–60 mins",
    hubLabel: "Hauz Khas Pharmacy Hub",
  },
];

export const MEDISERVE_FAQS: FaqItem[] = [
  {
    id: "faq-1",
    question: "Why does MediServe verify prescriptions before payment?",
    answer:
      "Patient safety comes first. For any medicine marked Rx Required, a licensed pharmacist reviews your uploaded prescription before payment is unlocked so your order is verified upfront.",
  },
  {
    id: "faq-2",
    question: "How can I check medicine expiry dates before ordering?",
    answer:
      "Every item displays its dosage strength, pack size, and nearest batch expiry date clearly right on the product card and product detail view.",
  },
  {
    id: "faq-3",
    question: "Are my uploaded prescriptions kept private?",
    answer:
      "Yes. Prescription documents are stored privately and shared only with the reviewing pharmacist handling your order verification.",
  },
  {
    id: "faq-4",
    question: "What happens if my uploaded prescription cannot be approved?",
    answer:
      "If a prescription is unclear, expired, or mismatched, checkout pauses with pharmacist feedback so you can upload an updated document safely.",
  },
  {
    id: "faq-5",
    question: "Which features are live in this storefront preview?",
    answer:
      "You can browse sample categories and medicines, search, save items to your wishlist, and manage your local shopping cart. Account login, live database orders, and test payments are prepared for backend integration.",
  },
];

export const DEMO_PATIENT_STORIES: DemoStory[] = [
  {
    id: "demo-1",
    persona: "Caregiver Journey · Sample Scenario",
    city: "Hyderabad",
    careScenario: "Monthly Refill",
    quote:
      "Uploading my father's prescription first and paying only after the pharmacist confirmed the dosage gave our family real peace of mind.",
  },
  {
    id: "demo-2",
    persona: "Family Essentials · Sample Scenario",
    city: "Bengaluru",
    careScenario: "Everyday Fever & Relief",
    quote:
      "Clear OTC and prescription badges alongside visible expiry dates made choosing children's hydration salts and home monitors quick and calm.",
  },
  {
    id: "demo-3",
    persona: "Respiratory Care · Sample Scenario",
    city: "Mumbai",
    careScenario: "Inhaler & Doorstep Handoff",
    quote:
      "Knowing our prescription stays private while delivery follows a step-by-step confirmation PIN makes everyday refills effortless.",
  },
];
