/** Sezioni della Home in ordine, con "top" (Di tendenza) dopo "Continua a guardare" e la fila dei servizi che la segue. */
export function homeOrder(order: string[]): string[] {
  const r = order.indexOf("resume");
  const s = order.indexOf("services");
  const after = s >= 0 && s === r + 1 ? s : r;
  return after >= 0 ? [...order.slice(0, after + 1), "top", ...order.slice(after + 1)] : ["top", ...order];
}
