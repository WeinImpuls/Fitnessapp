// Erzeugt die PNG-Symbole aus icon.svg (benötigt Playwright).
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const dir = `${__dirname}/../docs/icons/`;
(async () => {
  const svg = readFileSync(`${dir}icon.svg`, 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, size, source] of [
    ['icon-192', 192, svg], ['icon-512', 512, svg],
    ['maskable-512', 512, svg.replace('rx="112"', '').replace('<g ', '<g transform="translate(51 51) scale(.8)" ')]
  ]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${source}`);
    await page.screenshot({ path: `${dir}${name}.png`, omitBackground: true });
  }
  await browser.close();
})();
