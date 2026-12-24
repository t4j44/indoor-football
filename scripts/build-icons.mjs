// Rebuilds the home-screen icons from public/favicon.svg. Needs Chrome.
import { existsSync, readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
const executablePath = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const svg = readFileSync('public/favicon.svg', 'utf8').replace('rx="14"', '');
const b = await puppeteer.launch({ executablePath, headless: true }), p = await b.newPage();
for (const n of [180, 192, 512]) {
  await p.setViewport({ width: n, height: n });
  await p.setContent(`<style>body{margin:0;background:#075f78}svg{display:block;width:100vw}</style>${svg}`);
  await p.screenshot({ path: `public/icon-${n}.png` });
}
await b.close();
