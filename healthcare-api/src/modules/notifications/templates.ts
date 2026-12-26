/** Every message the system sends, except login links and codes, which are never stored. The texts are added below each key. */
export const TEMPLATE_KEYS = [
  "order.confirmed",
  "order.awaiting_transfer",
  "order.transfer_rejected",
  "order.cancelled",
  "order.expired",
  "order.dispatched",
  "order.delivered",
  "order.link",
  "refund.details_needed",
  "refund.completed",
  "return.requested",
  "return.approved",
  "return.rejected",
  "quote.sent",
  "quote.declined",
  "grievance.received",
  "grievance.reply",
  "grievance.resolved",
  "business.approved",
  "business.rejected",
  "business.suspended",
  "business.closed",
  "business.information",
  "privacy.completed",
  "privacy.rejected",
  // To the team, at the business email address in Settings.
  "staff.attention",
  "staff.new_quote",
  "staff.new_return",
  "staff.new_grievance",
  // To the employee who looks after the lead, or to the team when nobody does.
  "staff.lead_message",
  "staff.lead_assigned",
  "staff.lead_reminder",
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];
export type Channel = "EMAIL" | "SMS";

/** Values that a text may use, with the explanation staff see. */
export const PLACEHOLDERS = {
  number: "Number of the order, quote or complaint",
  name: "Name of the buyer, business or lead",
  total: "Order total",
  amount: "Amount of the refund",
  link: "Link to the page about it",
  courier: "Name of the courier",
  tracking: "Tracking number, with the courier's link if there is one",
  reason: "The reason or note staff gave",
  bankDetails: "Bank account from Settings",
  payBy: "Last day to pay",
  returnDays: "Days in which a return can be asked for, from Settings",
  validUntil: "Last day to accept the quote",
  resolveBy: "Day by which the complaint must be settled",
} as const;
export type Placeholder = keyof typeof PLACEHOLDERS;
export type Values = Partial<Record<Placeholder, string>>;

type Template = { label: string; placeholders: Placeholder[]; email: { subject: string; body: string }; sms?: string };

const ORDER: Placeholder[] = ["number", "name", "total", "link"];
const BUSINESS: Placeholder[] = ["name", "reason", "link"];

// Anyone can type someone else's email in the store, so texts sent before that person has confirmed
// anything do not repeat what was typed. Links are too long for one SMS.
export const TEMPLATES: Record<TemplateKey, Template> = {
  "order.confirmed": {
    label: "Order confirmed",
    placeholders: ORDER,
    email: {
      subject: "Your order {{number}} is confirmed",
      body: "Hello {{name}},\n\nThank you for your order. We have confirmed order {{number}}. The total is {{total}}.\n\nSee your order:\n{{link}}\n\nWe will write again when it is on its way.",
    },
    sms: "Healtheasy: your order {{number}} is confirmed. Total {{total}}. We will tell you when it is on its way.",
  },
  "order.awaiting_transfer": {
    label: "Bank transfer needed",
    placeholders: [...ORDER, "bankDetails", "payBy"],
    email: {
      subject: "Please pay for your order {{number}}",
      body: "Hello {{name}},\n\nWe are holding the goods for order {{number}}. Please send {{total}} by bank transfer by {{payBy}}.\n\n{{bankDetails}}\n\nWrite the order number with the transfer. Then enter the bank's reference number on the order page:\n{{link}}",
    },
  },
  "order.transfer_rejected": {
    label: "Bank transfer not found",
    placeholders: [...ORDER, "reason"],
    email: {
      subject: "We could not confirm the transfer for order {{number}}",
      body: "Hello {{name}},\n\nWe could not confirm your bank transfer for order {{number}}.\n\nReason: {{reason}}\n\nPlease check the reference number and enter it again:\n{{link}}",
    },
  },
  "order.cancelled": {
    label: "Order cancelled",
    placeholders: [...ORDER, "reason"],
    email: {
      subject: "Your order {{number}} is cancelled",
      body: "Hello {{name}},\n\nOrder {{number}} is cancelled.\n\nReason: {{reason}}\n\nIf you have already paid, we will send the money back and tell you when it is done.\n\nSee your order:\n{{link}}",
    },
  },
  "order.expired": {
    label: "Order not completed in time",
    placeholders: ORDER,
    email: {
      subject: "Your order {{number}} was not completed",
      body: "Hello,\n\nOrder {{number}} was not paid or confirmed in time, so we have closed it. You do not need to do anything. You can order again at any time.\n\nIf you did pay, we will check the payment and write to you.\n\n{{link}}",
    },
  },
  "order.dispatched": {
    label: "Order on its way",
    placeholders: [...ORDER, "courier", "tracking"],
    email: {
      subject: "Your order {{number}} is on its way",
      body: "Hello {{name}},\n\nOrder {{number}} is on its way with {{courier}}.\n\nTracking number: {{tracking}}\n\nSee your order and invoice:\n{{link}}",
    },
    sms: "Healtheasy: your order {{number}} is on its way with {{courier}}. Tracking number: {{tracking}}",
  },
  "order.delivered": {
    label: "Order delivered",
    placeholders: [...ORDER, "returnDays"],
    email: {
      subject: "Your order {{number}} was delivered",
      body: "Hello {{name}},\n\nOrder {{number}} was delivered.\n\nIf something arrived damaged or wrong, tell us within {{returnDays}} days on the order page:\n{{link}}",
    },
  },
  "order.link": {
    label: "Link to an order",
    placeholders: ORDER,
    email: {
      subject: "Your link to order {{number}}",
      body: "Hello,\n\nHere is the link to order {{number}}:\n{{link}}\n\nAnyone with this link can see the order, so please do not share it. If you did not ask for it, you can ignore this email.",
    },
  },
  "refund.details_needed": {
    label: "Account details needed for a refund",
    placeholders: [...ORDER, "amount"],
    email: {
      subject: "Where should we send your refund for order {{number}}?",
      body: "Hello {{name}},\n\nWe want to send you {{amount}} for order {{number}}. Please enter your UPI ID or bank account on the order page:\n{{link}}\n\nWe never ask for these details, a PIN or a password by phone or email.",
    },
  },
  "refund.completed": {
    label: "Refund sent",
    placeholders: [...ORDER, "amount"],
    email: {
      subject: "Your refund for order {{number}} is sent",
      body: "Hello {{name}},\n\nWe have sent you {{amount}} for order {{number}}. Your bank may need a few working days to show it.\n\nSee your order:\n{{link}}",
    },
    sms: "Healtheasy: we have sent your refund of {{amount}} for order {{number}}. Your bank may need a few working days to show it.",
  },
  "return.requested": {
    label: "Return request received",
    placeholders: ORDER,
    email: {
      subject: "We received your return request for order {{number}}",
      body: "Hello {{name}},\n\nWe received your return request for order {{number}}. We will check it and write to you. Please keep the goods and the packaging until then.\n\nSee your order:\n{{link}}",
    },
  },
  "return.approved": {
    label: "Return accepted",
    placeholders: [...ORDER, "reason"],
    email: {
      subject: "Your return for order {{number}} is accepted",
      body: "Hello {{name}},\n\nWe have accepted your return for order {{number}}.\n\nOur note: {{reason}}\n\nSee the next steps on the order page:\n{{link}}",
    },
  },
  "return.rejected": {
    label: "Return refused",
    placeholders: [...ORDER, "reason"],
    email: {
      subject: "About your return for order {{number}}",
      body: "Hello {{name}},\n\nWe cannot accept your return for order {{number}}.\n\nReason: {{reason}}\n\nSee your order:\n{{link}}\n\nIf you do not agree, you can send us a complaint from our website.",
    },
  },
  "quote.sent": {
    label: "Quote ready",
    placeholders: ["number", "name", "link", "validUntil"],
    email: {
      subject: "Your quote {{number}} is ready",
      body: "Hello {{name}},\n\nQuote {{number}} is ready. You can accept it until {{validUntil}}.\n\nSee the prices:\n{{link}}",
    },
  },
  "quote.declined": {
    label: "Quote request declined",
    placeholders: ["number", "name", "link", "reason"],
    email: {
      subject: "About your quote request {{number}}",
      body: "Hello {{name}},\n\nWe are sorry, we cannot make an offer for quote request {{number}}.\n\nReason: {{reason}}\n\nSee your request:\n{{link}}",
    },
  },
  "grievance.received": {
    label: "Complaint received",
    placeholders: ["number", "link", "resolveBy"],
    email: {
      subject: "We received your complaint {{number}}",
      body: "Hello,\n\nWe received your complaint. Its number is {{number}}. We will answer within 48 hours and settle it by {{resolveBy}}.\n\nRead our answers and add details here:\n{{link}}\n\nIf you did not send a complaint, you can ignore this email.",
    },
  },
  "grievance.reply": {
    label: "Answer to a complaint",
    placeholders: ["number", "link", "resolveBy"],
    email: {
      subject: "We answered your complaint {{number}}",
      body: "Hello,\n\nWe have answered your complaint {{number}}. Read the answer and reply here:\n{{link}}",
    },
  },
  "grievance.resolved": {
    label: "Complaint settled",
    placeholders: ["number", "link"],
    email: {
      subject: "Your complaint {{number}} is settled",
      body: "Hello,\n\nWe have settled your complaint {{number}}. Read our answer here:\n{{link}}\n\nIf you do not agree, reply on that page and we will open it again.",
    },
  },
  "business.approved": {
    label: "Business approved",
    placeholders: BUSINESS,
    email: { subject: "Your business account is approved", body: "Hello,\n\n{{name}} is approved. Log in to see business prices:\n{{link}}\n\nMessage from our team: {{reason}}" },
  },
  "business.rejected": {
    label: "Business application rejected",
    placeholders: BUSINESS,
    email: { subject: "About your business application", body: "Hello,\n\nWe could not approve the application of {{name}}.\n\nMessage from our team: {{reason}}\n\n{{link}}" },
  },
  "business.suspended": {
    label: "Business suspended",
    placeholders: BUSINESS,
    email: { subject: "Your business account is suspended", body: "Hello,\n\nThe account of {{name}} is suspended, and business prices are not available for now.\n\nMessage from our team: {{reason}}\n\n{{link}}" },
  },
  "business.closed": {
    label: "Business account closed",
    placeholders: BUSINESS,
    email: { subject: "Your business account is closed", body: "Hello,\n\nThe business account of {{name}} is closed.\n\nMessage from our team: {{reason}}\n\nYou can still see your orders and invoices:\n{{link}}" },
  },
  "business.information": {
    label: "More information about a business needed",
    placeholders: BUSINESS,
    email: { subject: "We need more information about your business", body: "Hello,\n\nBefore we can approve {{name}}, we need a little more information.\n\nMessage from our team: {{reason}}\n\nAnswer here:\n{{link}}" },
  },
  "privacy.completed": {
    label: "Data request completed",
    placeholders: ["reason"],
    email: { subject: "About your data request", body: "Hello,\n\nYour data request is completed.\n\n{{reason}}" },
  },
  "privacy.rejected": {
    label: "Data request closed without the change",
    placeholders: ["reason"],
    email: { subject: "About your data request", body: "Hello,\n\nYour data request is closed without the change you asked for.\n\n{{reason}}" },
  },
  "staff.attention": {
    label: "To the team: order needs attention",
    placeholders: [...ORDER, "reason"],
    email: { subject: "Order {{number}} needs attention", body: "Order {{number}} needs attention.\n\n{{reason}}\n\n{{link}}" },
  },
  "staff.new_quote": {
    label: "To the team: new quote request",
    placeholders: ["number", "name", "link"],
    email: { subject: "New quote request {{number}}", body: "{{name}} asked for quote {{number}}.\n\n{{link}}" },
  },
  "staff.new_return": {
    label: "To the team: new return request",
    placeholders: ORDER,
    email: { subject: "New return request for order {{number}}", body: "A buyer asked to return goods from order {{number}}.\n\n{{link}}" },
  },
  "staff.new_grievance": {
    label: "To the team: complaint waiting for an answer",
    placeholders: ["number", "link", "resolveBy"],
    email: { subject: "Complaint {{number}} needs an answer", body: "Complaint {{number}} is new or has a new reply. It must be settled by {{resolveBy}}.\n\n{{link}}" },
  },
  "staff.lead_message": {
    label: "To the team: new lead, or a new message from one",
    placeholders: ["name", "link"],
    email: { subject: "{{name}} is waiting for an answer", body: "{{name}} has contacted us.\n\nRead the message:\n{{link}}" },
  },
  "staff.lead_assigned": {
    label: "To an employee: lead assigned",
    placeholders: ["name", "link"],
    email: { subject: "You now look after {{name}}", body: "The lead {{name}} was assigned to you.\n\n{{link}}" },
  },
  "staff.lead_reminder": {
    label: "To an employee: follow-up is due",
    placeholders: ["name", "link", "reason"],
    email: { subject: "Follow up with {{name}}", body: "It is time to follow up with {{name}}.\n\nNote: {{reason}}\n\n{{link}}" },
  },
};

export type MessageText = { subject: string | null; body: string };

/** The text used until staff change it, or null when this message is not sent this way. */
export function defaultText(key: TemplateKey, channel: Channel): MessageText | null {
  const { email, sms } = TEMPLATES[key];
  if (channel === "EMAIL") return email;
  return sms ? { subject: null, body: sms } : null;
}

const PLACE = /\{\{\s*([^{}]*?)\s*\}\}/g;

/** Fills in a text in one pass, so a value that looks like a placeholder stays as it was typed. */
export const render = (text: string, values: Values) => text.replace(PLACE, (_all, name: string) => values[name as Placeholder] || "not given");

/** What stops a text from being saved: placeholders this message cannot fill in, or loose brackets. */
export function textProblem(key: TemplateKey, text: string): string | null {
  const allowed: readonly string[] = TEMPLATES[key].placeholders;
  const unknown = new Set([...text.matchAll(PLACE)].map(([, name]) => name!).filter((name) => !allowed.includes(name)));
  if (unknown.size) return `This message cannot use ${[...unknown].map((name) => `{{${name}}}`).join(", ")}.`;
  return /\{\{|\}\}/.test(text.replace(PLACE, "")) ? "Write each placeholder with two brackets on both sides, such as {{number}}." : null;
}
