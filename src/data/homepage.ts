import type { DeliveryLocation, DemoStory, FaqItem } from "@/types";

export const DELIVERY_LOCATIONS: DeliveryLocation[] = [
  {
    id: "loc-hyd",
    city: "Hyderabad",
    pincode: "500032",
    etaLabel: "35–45 mins",
    hubLabel: "Gachibowli Clinical Hub",
  },
  {
    id: "loc-blr",
    city: "Bengaluru",
    pincode: "560038",
    etaLabel: "40–55 mins",
    hubLabel: "Indiranagar Cold-Chain Hub",
  },
  {
    id: "loc-bom",
    city: "Mumbai",
    pincode: "400050",
    etaLabel: "45–60 mins",
    hubLabel: "Bandra West Pharmacy Node",
  },
  {
    id: "loc-del",
    city: "New Delhi",
    pincode: "110016",
    etaLabel: "45–60 mins",
    hubLabel: "Hauz Khas Verified Depot",
  },
];

export const MEDISERVE_FAQS: FaqItem[] = [
  {
    id: "faq-1",
    question: "Why must a pharmacist approve prescription medicines before payment?",
    answer:
      "Patient safety comes before checkout speed. In MediServe's clinical workflow, orders containing Rx-marked medicines cannot initiate payment or enter warehouse packing until a licensed pharmacist inspects your uploaded prescription and marks it approved and unexpired.",
  },
  {
    id: "faq-2",
    question: "How does MediServe ensure medicines are not near expiration?",
    answer:
      "Every inventory item is tracked at the batch level using FEFO (First-Expired, First-Out) allocation across non-expired batches only. You can inspect the nearest batch expiry directly on each product card before ordering.",
  },
  {
    id: "faq-3",
    question: "How are uploaded prescriptions stored and protected?",
    answer:
      "Prescription PDFs and images are never placed in public web folders. In full-stack mode, files are validated by binary magic bytes (rejecting SVG or HTML uploads), stored in private encrypted storage, and streamed only to the owning customer or reviewing pharmacist.",
  },
  {
    id: "faq-4",
    question: "What happens if a pharmacist rejects my prescription?",
    answer:
      "Rejected prescriptions are blocked from checkout and payment immediately, with clear clinical review notes explaining whether the dosage, date, or image clarity needs an updated upload.",
  },
  {
    id: "faq-5",
    question: "Are the products and payments on this preview live?",
    answer:
      "No. This Frontend Preview milestone uses 100% synthetic product data and local demo cart state. Backend PostgreSQL persistence, Auth.js accounts, and Razorpay Test Mode payments follow in subsequent milestones.",
  },
];

export const DEMO_PATIENT_STORIES: DemoStory[] = [
  {
    id: "demo-1",
    persona: "Sample Persona — Chronic Care Caregiver",
    city: "Hyderabad (Demo)",
    careScenario: "Monthly Cardiac Refill",
    quote:
      "Uploading my father's prescription first and only paying after the pharmacist confirmed the dosage strength eliminated the usual worry of ordering the wrong strip.",
  },
  {
    id: "demo-2",
    persona: "Sample Persona — Working Parent",
    city: "Bengaluru (Demo)",
    careScenario: "Evening Fever & ORS Care",
    quote:
      "Clear OTC vs Rx badges and visible batch expiry dates made it effortless to pick up children's rehydration sachets and a calibrated monitor in one calm flow.",
  },
  {
    id: "demo-3",
    persona: "Sample Persona — Respiratory Patient",
    city: "Mumbai (Demo)",
    careScenario: "Inhaler Cold-Chain Delivery",
    quote:
      "Knowing the inhaler was checked by a pharmacist and dispatched with a 4-digit doorstep verification PIN felt far more clinical than a generic grocery app.",
  },
];
