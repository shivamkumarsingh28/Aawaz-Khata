import { amountToWords } from "./numbers";

export function readBack(customer: string, amount: number, type: "jama" | "udhaar"): string {
  return `${customer} ke khate mein ${amountToWords(amount)} ${type === "jama" ? "jama" : "udhaar"} likhun? Haan ya galat bolein.`;
}
export function savedReply(customer: string, amount: number, balance: number): string {
  return `${customer} ke khate mein ₹${amount} jud gaye. Total baki ₹${balance} hai.`;
}
export function balanceReply(customer: string, balance: number): string {
  return `${customer} ka total ₹${balance} baki hai.`;
}
export function dailyReply(udhaar: number, jama: number): string {
  return `Aaj ka kul udhaar ₹${udhaar} hua. Jama ₹${jama}.`;
}
export function limitWarning(customer: string, limit: number, nextBalance: number): string {
  return `${customer} ka limit ₹${limit} hai, ab ₹${nextBalance} ho jayega. Phir bhi likhun?`;
}
