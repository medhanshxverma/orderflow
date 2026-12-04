import {readFileSync,writeFileSync} from 'node:fs';
import {landing} from '../public/landing.js';
const path=new URL('../public/index.html',import.meta.url);
const html=readFileSync(path,'utf8');
writeFileSync(path,html.replace(/(<main id="main" tabindex="-1">)[\s\S]*?(<\/main>)/,'$1'+landing()+'$2'));
