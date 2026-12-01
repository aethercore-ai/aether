// Assembles web/index.src.html from web/landing.tpl.html + the shared scripts (web/landing.main.js, web/landing.router.js)
// and the traced outline of the mark (web/assets/logo-path.txt). Run before web/build.mjs.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), r = (f) => fs.readFileSync(path.join(here, f), "utf8");
const out = r("landing.tpl.html").replace("__MAIN__", () => r("landing.main.js")).replace("__ROUTER__", () => r("landing.router.js")).replace("__LOGOPATH__", () => r("assets/logo-path.txt").trim());
fs.writeFileSync(path.join(here, "index.src.html"), out); console.log("assembled index.src.html", out.length);
