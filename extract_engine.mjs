// kai_hinan_b1 の計算エンジン(告示テーブル〜ENGINE_END)と建具展開関数を抜き出して engine.js に書き出す
import fs from "fs";
const src = fs.readFileSync(process.argv[2], "utf8");
const a = src.indexOf("const WALKCAT"), b = src.indexOf("ENGINE_END");
let eng = src.slice(a, b).replace(/\/\*\s*$/, "");
const fnOf = name => { const i = src.indexOf("function " + name + "("); const j = src.indexOf("\n}", i); return src.slice(i, j + 2); };
eng += "\n" + fnOf("doorSpecFrom") + "\n" + fnOf("resolveModel") + "\n";
eng += 'function esc(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");}\n';
fs.writeFileSync("engine.js", eng);
console.log("engine.js", eng.length, "chars");
