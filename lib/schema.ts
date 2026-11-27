import { z } from "zod";
export const ItemSchema = z.object({ name: z.string().min(1), qty: z.number().positive().default(1), unit: z.string().default("packet") });
export const ExtractSchema = z.object({
  intent: z.enum(["udhaar", "jama", "balance_query", "daily_summary", "undo", "stock_in", "unknown"]),
  customer: z.string().nullable().default(null),
  items: z.array(ItemSchema).default([]),
  amount: z.number().nonnegative().nullable().default(null),
  stated_balance: z.number().nonnegative().nullable().default(null),
  confidence: z.number().min(0).max(1).default(0.5),
  promise_date: z.string().nullable().default(null),
  ambiguous_amounts: z.array(z.number()).default([]),
  missing: z.array(z.enum(["customer", "amount"])).default([]),
});
export type Extracted = z.infer<typeof ExtractSchema>;
export const EntryInputSchema = z.object({
  customer_id: z.number().int().positive().nullable().optional(),
  customer_name: z.string().optional(),
  type: z.enum(["udhaar", "jama"]),
  amount: z.number().positive(),
  items: z.array(ItemSchema).default([]),
  transcript: z.string().default(""),
  confidence: z.number().min(0).max(1).default(0.5),
  created_by: z.enum(["owner", "helper"]).default("owner"),
  promise_date: z.string().nullable().optional(),
});
