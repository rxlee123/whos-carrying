// A realistic brief PDF to upload in the demo, made from the sample brief text.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../src/sample.ts', import.meta.url), 'utf8');
const brief = src.match(/brief: `([\s\S]*?)`,/)[1];
const [title, ...rest] = brief.split('\n');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = `<html><body style="font:11.5pt/1.55 'Liberation Sans',Arial,sans-serif;margin:0;color:#111">
<div style="border-bottom:2px solid #333;padding-bottom:8px;margin-bottom:18px;font:bold 10pt Arial;color:#555">FACULTY OF BUSINESS · SEMESTER 2, 2026</div>
<h1 style="font:bold 17pt Arial;margin:0 0 16px">${esc(title)}</h1>
<div style="white-space:pre-wrap">${esc(rest.join('\n').trim())}</div></body></html>`;
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent(html);
await p.pdf({ path: 'BUS2003_Group_Assignment_Brief.pdf', format: 'A4', margin: { top: '22mm', bottom: '22mm', left: '22mm', right: '22mm' } });
await b.close();
console.log('ok');
