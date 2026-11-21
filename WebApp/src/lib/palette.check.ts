// node src/lib/palette.check.ts
import assert from "node:assert";
import { PRESETS, readPalette, writePalette, mix } from "./palette.ts";

assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
const mine = "body { color: red; }\n";
// Platea senza palette create: nessun blocco, il CSS dell'amministratore resta com'è.
assert.equal(writePalette(mine, { active: "Platea", custom: [] }), mine);
// Giro completo: scrivo, rileggo, il CSS a mano resta intatto.
const custom = [{ ...PRESETS[2], name: "Mia */ palette" }];
const css = writePalette(mine, { active: "Oceano", custom });
assert.match(css, /:root:root \{ --pal-luce: #5eead4;/);
const back = readPalette(css);
assert.equal(back.rest, mine);
assert.equal(back.state.active, "Oceano");
assert.equal(back.state.custom[0].p1, PRESETS[2].p1);
// Riscrivere non duplica il blocco.
assert.equal(writePalette(back.rest, back.state), css);
// CSS senza blocco.
assert.deepEqual(readPalette(mine), { state: { active: "Platea", custom: [] }, rest: mine });
console.log("palette ok");
