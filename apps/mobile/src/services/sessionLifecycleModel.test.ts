import { shouldAutoLock } from "./sessionLifecycleModel";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function runSessionLifecycleModelTests() {
  assert(!shouldAutoLock(300, 299), "The five-minute default must not lock before its timeout.");
  assert(shouldAutoLock(300, 300), "The app must lock once the selected timeout elapses.");
  assert(shouldAutoLock(0, 0), "Users who explicitly choose Immediate must retain immediate locking.");
  assert(!shouldAutoLock(-1, 900), "Invalid lock intervals must not trigger an automatic lock.");
  return "App auto-lock checks passed (default timeout, elapsed timeout, explicit immediate, invalid interval).";
}
