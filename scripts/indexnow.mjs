// Tell Bing/Yandex (IndexNow) about changed pages: node scripts/indexnow.mjs /vs/pov /terms   (no args = every sitemap URL)
import { readFileSync } from 'node:fs';
const key = 'ef6af6e0b7c1e6d7cc727bd476189ea6', host = 'toastroll.com';
const urls = process.argv.length > 2 ? process.argv.slice(2).map(p => `https://${host}${p}`)
  : [...readFileSync('dist/client/sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList: urls }) });
console.log(r.status, urls.length, 'urls');
