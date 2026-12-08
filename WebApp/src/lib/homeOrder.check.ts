// Ordine delle sezioni della Home: `node WebApp/src/lib/homeOrder.check.ts`.
import assert from "node:assert/strict";
import { homeOrder } from "./homeOrder.ts";

// "Di tendenza" (top) segue la fila dei servizi quando questa sta subito dopo "Continua a guardare"…
assert.deepEqual(homeOrder(["resume", "services", "recent"]), ["resume", "services", "top", "recent"]);
// …o è in cima senza "Continua a guardare".
assert.deepEqual(homeOrder(["services", "recent"]), ["services", "top", "recent"]);
// Altrimenti dopo "Continua a guardare", o in testa.
assert.deepEqual(homeOrder(["recent", "resume"]), ["recent", "resume", "top"]);
assert.deepEqual(homeOrder(["recent"]), ["top", "recent"]);
assert.deepEqual(homeOrder(["recent", "services"]), ["top", "recent", "services"]);
console.log("homeOrder ok");
