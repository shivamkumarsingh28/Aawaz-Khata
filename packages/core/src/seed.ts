import type { CustomerLike } from "./customers";

export const SEED_CUSTOMERS: [string, string[], string, number][] = [
  ["Suresh Kumar (gali 3)", ["Suresh","Suresh gali 3","Suresh Kumar"], "9876543210", 2000],
  ["Suresh Doodhwala", ["Suresh doodhwala","Doodhwala Suresh","Suresh"], "9876543211", 3000],
  ["Mukesh Verma", ["Mukesh","Mukesh bhai"], "9876543212", 2000],
  ["Ramesh Gupta", ["Ramesh"], "9876543213", 1500],
  ["Sharma Ji", ["Sharma","Sharma ji","Mr Sharma"], "9876543214", 5000],
  ["Priya Devi", ["Priya","Priya didi"], "9876543215", 1000],
  ["Amit Yadav", ["Amit"], "9876543216", 2000],
  ["Sunita Kumari", ["Sunita"], "9876543217", 1000],
  ["Rajesh Singh", ["Rajesh"], "9876543218", 2500],
  ["Kavita Sharma", ["Kavita"], "9876543219", 1500],
];
export const SEED_STOCK: [string, number, string, number][] = [
  ["doodh",40,"packet",10],["aata",60,"kg",10],["namak",8,"packet",10],["cheeni",25,"kg",5],
  ["chawal",30,"kg",5],["tel",12,"litre",5],["biscuit",50,"packet",10],["chai",3,"packet",5],
];
export interface SeedEntry {
  customerId: number;
  type: "jama" | "udhaar";
  amount: number;
  items: {name:string;qty:number;unit:string}[];
  createdDaysAgo: number;
  paymentMode: "cash" | "upi" | "udhaar";
}
export function createSeedEntries(): SeedEntry[] {
  const rows: SeedEntry[] = [];
  const itemsCycle = [[{name:"doodh",qty:2,unit:"packet"}],[{name:"aata",qty:5,unit:"kg"}],[{name:"namak",qty:1,unit:"packet"}],[{name:"cheeni",qty:1,unit:"kg"}],[]] as const;
  let seedVal = 42;
  const rnd = () => { seedVal = (seedVal * 1103515245 + 12345) % 2147483648; return seedVal / 2147483648; };
  for (let day = 29; day >= 0; day--) {
    const n = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const customerId = 1 + Math.floor(rnd() * 10);
      const isJama = rnd() > 0.65;
      const amount = [100,150,200,250,500,300,450][Math.floor(rnd()*7)];
      const items = [...itemsCycle[Math.floor(rnd()*itemsCycle.length)]];
      rows.push({ customerId, type:isJama ? "jama" : "udhaar", amount, items, createdDaysAgo:day, paymentMode:isJama ? (rnd()>0.5?"upi":"cash") : "udhaar" });
    }
  }
  rows.push({ customerId:1, type:"udhaar", amount:350, items:[{name:"doodh",qty:2,unit:"packet"}], createdDaysAgo:0, paymentMode:"udhaar" });
  return rows;
}
export const SEED_CUSTOMER_LIKE: CustomerLike[] = SEED_CUSTOMERS.map(([name, aliases, phone, credit_limit], index) => ({
  id:index+1, name, aliases, phone, credit_limit,
}));
