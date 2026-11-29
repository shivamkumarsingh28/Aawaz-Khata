import { z } from "zod";

export const healthSchema = z.object({
  ok: z.literal(true),
  version: z.string(),
});
export type Health = z.infer<typeof healthSchema>;

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.union([z.literal("owner"), z.literal("helper")]),
  shopId: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const loginResponseSchema = z.object({
  token: z.string(),
  user: userSchema,
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const customerSchema = z.object({
  id: z.string(),
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  hint: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  creditLimit: z.number().default(0),
  balance: z.number().default(0),
  promiseDate: z.string().nullable().optional(),
});
export type Customer = z.infer<typeof customerSchema>;

export const customersResponseSchema = z.object({
  customers: z.array(customerSchema),
});
export type CustomersResponse = z.infer<typeof customersResponseSchema>;

export const entryItemSchema = z.object({
  name: z.string(),
  qty: z.number(),
  unit: z.string(),
});
export type EntryItem = z.infer<typeof entryItemSchema>;

export const ledgerEntrySchema = z.object({
  id: z.string(),
  type: z.union([z.literal("udhaar"), z.literal("jama")]),
  amount: z.number(),
  items: z.array(entryItemSchema).default([]),
  status: z.union([
    z.literal("saved"),
    z.literal("pending_approval"),
    z.literal("reversed"),
  ]),
  createdAt: z.string(),
  createdBy: z.string(),
});
export type LedgerEntry = z.infer<typeof ledgerEntrySchema>;

export const ledgerResponseSchema = z.object({
  customer: customerSchema,
  balance: z.number(),
  entries: z.array(ledgerEntrySchema),
});
export type LedgerResponse = z.infer<typeof ledgerResponseSchema>;

export const voiceIntentSchema = z.union([
  z.literal("udhaar"),
  z.literal("jama"),
  z.literal("balance_query"),
  z.literal("daily_summary"),
  z.literal("undo"),
  z.literal("stock_in"),
  z.literal("unknown"),
]);
export type VoiceIntent = z.infer<typeof voiceIntentSchema>;

export const customerMatchSchema = z.object({
  id: z.string(),
  name: z.string(),
  hint: z.string().nullable().optional(),
  score: z.number(),
});
export type CustomerMatch = z.infer<typeof customerMatchSchema>;

export const warningSchema = z.object({
  code: z.union([z.literal("CREDIT_LIMIT"), z.literal("BALANCE_MISMATCH")]),
  message: z.string(),
  spoken: z.string(),
});
export type VoiceWarning = z.infer<typeof warningSchema>;

export const parseResponseSchema = z.object({
  intent: voiceIntentSchema,
  customerMatches: z.array(customerMatchSchema).default([]),
  newCustomerName: z.string().nullable().default(null),
  items: z.array(entryItemSchema).default([]),
  amount: z.number().nullable().default(null),
  statedBalance: z.number().nullable().default(null),
  confidence: z.number(),
  amountOptions: z.array(z.number()).nullable().default(null),
  missing: z.array(z.union([z.literal("customer"), z.literal("amount")])).default([]),
  spokenReadback: z.string(),
  spokenReply: z.string().nullable().default(null),
  requiresConfirmation: z.boolean(),
  autoSaveEligible: z.boolean(),
  requiresApproval: z.boolean(),
  warnings: z.array(warningSchema).default([]),
});
export type ParseResponse = z.infer<typeof parseResponseSchema>;

export const entryResponseSchema = z.object({
  entry: ledgerEntrySchema,
  balance: z.number(),
  spokenReply: z.string(),
});
export type EntryResponse = z.infer<typeof entryResponseSchema>;

// Enriched 409 body returned by servers that echo the original result.
// Not part of the strict contract; accepted leniently.
export const duplicateEntryBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }).optional(),
  entry: ledgerEntrySchema,
  balance: z.number(),
  spokenReply: z.string(),
});
export type DuplicateEntryBody = z.infer<typeof duplicateEntryBodySchema>;

export const reversalResponseSchema = z.object({
  reversal: ledgerEntrySchema,
  balance: z.number(),
  spokenReply: z.string(),
});
export type ReversalResponse = z.infer<typeof reversalResponseSchema>;

export const approveResponseSchema = z.object({
  entry: ledgerEntrySchema,
});
export type ApproveResponse = z.infer<typeof approveResponseSchema>;

export const lastEntryResponseSchema = z.object({
  entry: ledgerEntrySchema.nullable(),
});
export type LastEntryResponse = z.infer<typeof lastEntryResponseSchema>;

export const dailySummarySchema = z.object({
  date: z.string(),
  totalUdhaar: z.number(),
  totalJama: z.number(),
  cash: z.number(),
  upi: z.number(),
  spokenSummary: z.string(),
});
export type DailySummary = z.infer<typeof dailySummarySchema>;

export const duesResponseSchema = z.object({
  dues: z.array(
    z.object({
      customerId: z.string(),
      name: z.string(),
      balance: z.number(),
      promiseDate: z.string().nullable().optional(),
    }),
  ),
});
export type DuesResponse = z.infer<typeof duesResponseSchema>;

export const reminderResponseSchema = z.object({
  text: z.string(),
  whatsappUrl: z.string(),
});
export type ReminderResponse = z.infer<typeof reminderResponseSchema>;

export const stockItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  qty: z.number(),
  unit: z.string(),
  reorderLevel: z.number(),
  low: z.boolean(),
});
export type StockItem = z.infer<typeof stockItemSchema>;

export const stockResponseSchema = z.object({
  items: z.array(stockItemSchema),
});
export type StockResponse = z.infer<typeof stockResponseSchema>;

export const stockMovementResponseSchema = z.object({
  item: stockItemSchema,
  spokenReply: z.string(),
});
export type StockMovementResponse = z.infer<typeof stockMovementResponseSchema>;

export const transcribeResponseSchema = z.object({
  transcript: z.string(),
  confidence: z.number(),
});
export type TranscribeResponse = z.infer<typeof transcribeResponseSchema>;

export const demoScriptResponseSchema = z.object({
  utterances: z.array(
    z.object({ id: z.string(), transcript: z.string(), note: z.string() }),
  ),
});
export type DemoScriptResponse = z.infer<typeof demoScriptResponseSchema>;

export const errorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
