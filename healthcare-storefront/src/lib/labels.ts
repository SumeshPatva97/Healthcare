import type { Tone } from "@/components/ui/badge";
import type { components } from "./api/schema";

type Schemas = components["schemas"];
export type Application = Schemas["BusinessApplication"];
export type PrivacyRequest = Schemas["PrivacyRequest"];
export type Address = Schemas["Address"];

// Records typed by the API contract. A value added there fails the type check until it has a label here.

export const BUSINESS_TYPES: Record<Application["businessType"], string> = {
  RETAILER: "Retail shop",
  PHARMACY: "Pharmacy",
  DISTRIBUTOR: "Distributor or wholesaler",
  CLINIC_OR_HOSPITAL: "Clinic or hospital",
  GYM_OR_FITNESS: "Gym or fitness centre",
  ONLINE_SELLER: "Online seller",
  OTHER: "Other",
};

export const DOCUMENT_KINDS: Record<Schemas["BusinessDocument"]["kind"], string> = {
  GST_CERTIFICATE: "GST certificate",
  BUSINESS_REGISTRATION: "Business registration",
  TRADE_LICENCE: "Trade licence",
  OTHER: "Other document",
};

export const APPLICATION_STATUS: Record<Application["status"], { label: string; tone: Tone; meaning: string }> = {
  SUBMITTED: { label: "In review", tone: "neutral", meaning: "We are checking your details. We will email you when this changes." },
  INFO_REQUESTED: { label: "Needs your attention", tone: "warning", meaning: "We need more information. Correct the details below and send them again." },
  APPROVED: { label: "Approved", tone: "success", meaning: "This account can order at business prices." },
  REJECTED: { label: "Not approved", tone: "danger", meaning: "You can correct the details below and send them again." },
  SUSPENDED: { label: "Suspended", tone: "danger", meaning: "Business prices are switched off for now. Please contact us." },
};

export const REQUEST_TYPES: Record<PrivacyRequest["type"], string> = {
  ACCESS: "Send me a copy of my data",
  CORRECTION: "Correct my data",
  DELETION: "Delete my account and data",
};

export const REQUEST_STATUS: Record<PrivacyRequest["status"], { label: string; tone: Tone }> = {
  OPEN: { label: "Open", tone: "warning" },
  COMPLETED: { label: "Done", tone: "success" },
  REJECTED: { label: "Not possible", tone: "danger" },
};

export const STATES: Record<Address["stateCode"], string> = {
  "35": "Andaman and Nicobar Islands",
  "37": "Andhra Pradesh",
  "12": "Arunachal Pradesh",
  "18": "Assam",
  "10": "Bihar",
  "04": "Chandigarh",
  "22": "Chhattisgarh",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "07": "Delhi",
  "30": "Goa",
  "24": "Gujarat",
  "06": "Haryana",
  "02": "Himachal Pradesh",
  "01": "Jammu and Kashmir",
  "20": "Jharkhand",
  "29": "Karnataka",
  "32": "Kerala",
  "38": "Ladakh",
  "31": "Lakshadweep",
  "23": "Madhya Pradesh",
  "27": "Maharashtra",
  "14": "Manipur",
  "17": "Meghalaya",
  "15": "Mizoram",
  "13": "Nagaland",
  "21": "Odisha",
  "34": "Puducherry",
  "03": "Punjab",
  "08": "Rajasthan",
  "11": "Sikkim",
  "33": "Tamil Nadu",
  "36": "Telangana",
  "16": "Tripura",
  "09": "Uttar Pradesh",
  "05": "Uttarakhand",
  "19": "West Bengal",
};

export const optionsOf = (labels: Record<string, string>) =>
  Object.entries(labels)
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const formatDate = (value: string) => date.format(new Date(value));
export const formatDateTime = (value: string) => dateTime.format(new Date(value));
