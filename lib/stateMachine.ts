export type VoiceState = "idle"|"listening"|"transcribing"|"extracting"|"resolving"|"confirming"|"saving"|"speaking"|"error";
export const TRANSITIONS: Record<VoiceState, VoiceState[]> = {
  idle: ["listening","error"],
  listening: ["transcribing","extracting","idle","error"],
  transcribing: ["extracting","error","idle"],
  extracting: ["resolving","confirming","error","idle"],
  resolving: ["confirming","listening","error","idle"],
  confirming: ["saving","listening","idle","error"],
  saving: ["speaking","idle","error"],
  speaking: ["idle","listening"],
  error: ["idle","listening"],
};
export class VoiceMachine {
  state: VoiceState = "idle";
  history: VoiceState[] = ["idle"];
  constructor(private onChange?: (s: VoiceState)=>void) {}
  transition(next: VoiceState): boolean {
    if (!TRANSITIONS[this.state].includes(next)) return false;
    this.state = next; this.history.push(next); this.onChange?.(next); return true;
  }
  reset() { this.state = "idle"; this.history = ["idle"]; this.onChange?.("idle"); }
}
export function shouldAutoSave(amount: number | null, confidence: number): boolean {
  return amount != null && amount < 500 && confidence >= 0.8;
}
export function needsApproval(amount: number, role: string): boolean {
  return role === "helper" && amount > 2000;
}
export function exceedsLimit(balance: number, add: number, limit: number): boolean {
  return limit > 0 && balance + add > limit;
}
