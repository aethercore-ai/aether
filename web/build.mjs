// Builds public/index.html: the landing page with the terminal and the docs embedded as base64 frames (the template's
// single-file router). __CONFIG__ stays in place; the server fills it on every request from data/config.json.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, "..", "public");
fs.mkdirSync(out, { recursive: true });
const b64 = (f) => Buffer.from(fs.readFileSync(path.join(here, f), "utf8")).toString("base64");
const page = fs.readFileSync(path.join(here, "index.src.html"), "utf8").replace("__TPLAPP__", () => b64("app.html")).replace("__TPLDOCS__", () => b64("docs.html"));
if (!page.includes("__CONFIG__")) throw new Error("config placeholder missing");
// version the long-cached assets so a deploy is picked up at once
const hash = (f) => (crypto.createHash("sha256").update(fs.readFileSync(path.join(here, "assets", f))).digest("hex").slice(0, 10));
const versioned = (html) => ["chrome.js", "motion.js", "coin.js", "coin-still.webp", "logo-a-512.webp", "logo-a-160.png", "chrome-bg.jpg", "og.jpg"].reduce((h, f) => h.split("/assets/" + f + "\"").join("/assets/" + f + "?v=" + hash(f) + "\""), html);
fs.writeFileSync(path.join(out, "index.html"), versioned(page));
for (const [src, dst] of [["app.html", "frame-terminal.html"], ["docs.html", "frame-docs.html"]]) fs.writeFileSync(path.join(out, dst), fs.readFileSync(path.join(here, src), "utf8"));
fs.mkdirSync(path.join(out, "assets"), { recursive: true });
const copy = (src, dst) => { fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(src)) { const s = path.join(src, f), d = path.join(dst, f); if (fs.statSync(s).isDirectory()) copy(s, d); else if (!/.(txt|map)$/.test(f) && !/^logo-source/.test(f)) fs.copyFileSync(s, d); } };
copy(path.join(here, "assets"), path.join(out, "assets"));
console.log("built public/index.html", (page.length / 1024).toFixed(0) + " KB");
