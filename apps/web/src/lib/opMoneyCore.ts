import { FRANC_PER_SIFA } from "./moneyAccounts";

export function francPerSifa(): number {
  return FRANC_PER_SIFA;
}

/** A سيفا operation paid by أورانج موني / نيتا = a فرانك operation. */
export function isFrancOp(op: { currency: string; paymentMethod?: string }): boolean {
  return op.currency === "SIFA" && (op.paymentMethod === "orange" || op.paymentMethod === "nita");
}
