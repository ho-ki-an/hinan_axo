// template.html に計算エンジン(engine.js)と初期データ(sample.json)を埋め込んで index.html を作る
// 使い方: node extract_engine.mjs ../kai_hinan_b1_repo/index.html && node build.mjs
import fs from "fs";
const t = fs.readFileSync("template.html", "utf8");
const eng = fs.readFileSync("engine.js", "utf8");
const sample = fs.readFileSync("sample.json", "utf8").trim();
fs.writeFileSync("index.html", t.replace("/*__ENGINE__*/", () => eng).replace("/*__SAMPLE__*/", () => sample));
console.log("index.html written");
