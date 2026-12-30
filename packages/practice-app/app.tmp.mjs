import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 900, height: 1100 } });
await page.goto('http://localhost:8765/index.html?test');
await page.evaluate(() => localStorage.setItem('pianomg-shared', JSON.stringify({ pupils: [{ id: 'p1', name: 'Woody' }], current: 'p1', input: 'keys', timing: { seconds: 0.21, checked: true } })));
await page.goto('http://localhost:8765/keyquest.html'); await page.waitForTimeout(800);
await page.click('#toGear'); await page.click('#toMirror'); await page.click('#mirrorDone'); await page.waitForTimeout(300);
let i=0;
for (const [hair, skin, hc] of [['hair12-1','#f7d9c4','#4a2f1f'],['hair4-6','#efc4a4','#ecd395'],['hair14-1','#6c412c','#231c18'],['hair11-2','#efc4a4','#d6a84c']]) {
  await page.evaluate(([h,s,c]) => { const k=JSON.parse(localStorage.getItem('keyquest-save')); k.players.forEach(p=>{p.look={...(p.look||{}),hair:h,skin:s,hairColour:c,face:null,beard:null,mark:null,eyes:'#6b4226',top:'top-tunic',bottoms:'bottoms-trousers',feet:'feet-boots'}}); localStorage.setItem('keyquest-save',JSON.stringify(k)); }, [hair,skin,hc]);
  await page.goto('http://localhost:8765/keyquest.html'); await page.waitForTimeout(600);
  await page.click('#toGear'); await page.waitForTimeout(1500);
  const url = await page.evaluate(() => document.querySelector('#hero canvas.doll').toDataURL());
  writeFileSync(`/tmp/doll/app-${i++}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
