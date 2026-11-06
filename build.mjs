// Gera public/index.html com todo o jogo embutido (um único arquivo)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replace('<!--BUNDLE-->', () => `<script>${js}</script>`);
mkdirSync('public', { recursive: true });
writeFileSync('public/index.html', html);
console.log('public/index.html', (html.length / 1024).toFixed(0) + ' KB');
