/**
 * test/check_geo.js — Auditoría Exhaustiva de GEO (Generative Engine Optimization) y SEO Técnico
 * Verifica robots.txt (crawlers IA), llms.txt / llms-full.txt, JSON-LD @graph, dimensiones reales de imagen,
 * sitemap.xml, enlaces canónicos/alternativos, tablas semánticas y consistencia matemática de citas.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const DOMAIN = fs.readFileSync(path.join(ROOT, 'CNAME'), 'utf8').trim();
const BASE_URL = `https://${DOMAIN}`;

let passed = 0;
let failed = 0;

function check(name, fn) {
    try {
        fn();
        passed++;
        console.log(`  ✅ ${name}`);
    } catch (err) {
        failed++;
        console.error(`  ❌ ${name}`);
        console.error(`     ${err.message}`);
    }
}

function getJpegDimensions(filePath) {
    const buf = fs.readFileSync(filePath);
    for (let i = 0; i < buf.length - 9; i++) {
        if (buf[i] === 0xFF && (buf[i + 1] === 0xC0 || buf[i + 1] === 0xC2)) {
            return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
    }
    throw new Error('No se encontró cabecera JPEG SOF en ' + filePath);
}

function extractJsonLd(html) {
    const blocks = [];
    const re = /<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
        blocks.push(JSON.parse(m[1].trim()));
    }
    return blocks;
}

function urlToLocalPath(u) {
    if (!u.startsWith(BASE_URL)) return null;
    const rel = u.slice(BASE_URL.length).split('#')[0].split('?')[0];
    if (rel === '' || rel === '/') return path.join(ROOT, 'index.html');
    return path.join(ROOT, rel.replace(/^\//, ''));
}

console.log('\n================================================================');
console.log('🤖 AUDITORÍA EXHAUSTIVA GEO (GENERATIVE ENGINE OPTIMIZATION) & SEO');
console.log('================================================================\n');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const guiaHtml = fs.readFileSync(path.join(ROOT, 'guia-truco-uruguayo.html'), 'utf8');
const robotsTxt = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
const sitemapXml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const llmsTxt = fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8');
const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'llms-full.txt'), 'utf8');
const manifestJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

// 1. Gobernanza de Crawlers de IA en robots.txt
check('robots.txt cumple RFC 9309 y autoriza explícitamente crawlers de búsqueda IA (GEO)', () => {
    const requiredBots = [
        'OAI-SearchBot', 'ChatGPT-User', 'GPTBot',
        'Googlebot', 'Google-Extended', 'GoogleOther',
        'PerplexityBot', 'Perplexity-User',
        'ClaudeBot', 'Claude-Web', 'anthropic-ai',
        'Bingbot', 'Applebot', 'Applebot-Extended',
        'DuckAssistBot', 'Meta-ExternalAgent', 'YouBot'
    ];
    for (const bot of requiredBots) {
        const re = new RegExp(`User-agent:\\s*${bot.replace('-', '\\-')}[\\s\\S]*?Allow:\\s*\\/`, 'i');
        assert(re.test(robotsTxt), `Falta regla Allow: / para el crawler IA ${bot} en robots.txt`);
    }
    assert(robotsTxt.includes(`Sitemap: ${BASE_URL}/sitemap.xml`), 'Sitemap canónico ausente en robots.txt');
    assert(robotsTxt.includes('Disallow: /test/'), 'robots.txt debe bloquear /test/');

    let seenUserAgent = false;
    for (const rawLine of robotsTxt.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        if (/^User-agent:/i.test(line)) seenUserAgent = true;
        else if (/^(Allow|Disallow):/i.test(line)) {
            assert(seenUserAgent, `Directiva ${line} fuera de bloque User-agent`);
        }
    }
});

// 2. Estándar llms.txt y llms-full.txt + resolución real de URLs locales
check('llms.txt y llms-full.txt cumplen especificación Markdown y todas sus URLs existen en disco', () => {
    assert(/^#\s+.+/m.test(llmsTxt), 'llms.txt debe iniciar con encabezado H1 (#)');
    assert(/^>\s+.+/m.test(llmsTxt), 'llms.txt debe incluir resumen ejecutivo en blockquote (>)');
    assert((llmsTxt.match(/^##\s+.+/gm) || []).length >= 2, 'llms.txt debe organizar secciones con H2 (##)');
    assert(llmsFullTxt.length >= 6000, 'llms-full.txt debe contener la referencia completa autocontenida');

    const urlRe = new RegExp(`${BASE_URL.replace(/\./g, '\\.')}[^\\s)\\]"']*`, 'g');
    for (const [label, content] of [['llms.txt', llmsTxt], ['llms-full.txt', llmsFullTxt]]) {
        const urls = content.match(urlRe) || [];
        assert(urls.length >= 3, `${label} debe enlazar recursos canónicos`);
        for (const u of urls) {
            const cleanUrl = u.replace(/[.,;:]+$/, '');
            const local = urlToLocalPath(cleanUrl);
            assert(local && fs.existsSync(local), `URL rota en ${label}: ${cleanUrl} -> ${local}`);
        }
    }
});

// 3. Veracidad física de dimensiones de imagen (OpenGraph + JSON-LD + manifest.json)
check('Dimensiones físicas de assets/thumb.jpg coinciden con OpenGraph, JSON-LD y manifest.json', () => {
    const dim = getJpegDimensions(path.join(ROOT, 'assets/thumb.jpg'));
    for (const [name, html] of [['index.html', indexHtml], ['guia-truco-uruguayo.html', guiaHtml]]) {
        const wMatch = html.match(/<meta\s+property=["']og:image:width["']\s+content=["'](\d+)["']/i);
        const hMatch = html.match(/<meta\s+property=["']og:image:height["']\s+content=["'](\d+)["']/i);
        assert(wMatch && Number(wMatch[1]) === dim.width, `${name}: og:image:width debe ser ${dim.width}`);
        assert(hMatch && Number(hMatch[1]) === dim.height, `${name}: og:image:height debe ser ${dim.height}`);
    }
    assert.strictEqual(manifestJson.screenshots[0].sizes, `${dim.width}x${dim.height}`, 'manifest.json screenshot sizes debe coincidir');
});

// 4. Grafo JSON-LD en index.html y guia-truco-uruguayo.html
check('JSON-LD @graph en index.html es válido, preserva ImageObject GSC y expone VideoGame + FAQPage (8 Q&As)', () => {
    const blocks = extractJsonLd(indexHtml);
    assert.strictEqual(blocks.length, 1, 'index.html debe tener bloque JSON-LD');
    const graph = blocks[0]['@graph'];
    assert(Array.isArray(graph) && graph.length >= 5, 'index.html @graph debe definir Organization, Person, App, WebSite y FAQPage');

    const definedIds = new Set(graph.filter(n => n['@id']).map(n => n['@id']));
    assert(definedIds.has('https://www.servicioti.com.uy/#organization'));
    assert(definedIds.has('https://www.servicioti.com.uy/#andres-franchi'));
    assert(definedIds.has(`${BASE_URL}/#app`));
    assert(definedIds.has(`${BASE_URL}/#website`));

    const app = graph.find(n => n['@id'] === `${BASE_URL}/#app`);
    assert(Array.isArray(app['@type']) && app['@type'].includes('VideoGame') && app['@type'].includes('WebApplication'));
    assert(app.image && app.image.license && app.image.acquireLicensePage && app.image.creditText && app.image.copyrightNotice,
        'ImageObject debe preservar todos los metadatos de licencia de Google Search Console');

    const faq = graph.find(n => n['@type'] === 'FAQPage');
    assert(faq && Array.isArray(faq.mainEntity) && faq.mainEntity.length >= 8, 'FAQPage en index.html debe cubrir >= 8 preguntas clave');
    for (const q of faq.mainEntity) {
        assert(q.name && q.acceptedAnswer?.text?.length >= 80, `Respuesta demasiado corta en FAQ: ${q.name}`);
    }
});

check('JSON-LD @graph en guia-truco-uruguayo.html incluye Article, Dataset, HowTo, BreadcrumbList y FAQPage (10 Q&As)', () => {
    const blocks = extractJsonLd(guiaHtml);
    assert.strictEqual(blocks.length, 1);
    const graph = blocks[0]['@graph'];
    const types = new Set(graph.flatMap(n => Array.isArray(n['@type']) ? n['@type'] : [n['@type']]));
    for (const reqType of ['Organization', 'Person', 'BreadcrumbList', 'Article', 'Dataset', 'HowTo', 'FAQPage']) {
        assert(types.has(reqType), `Falta entidad Schema.org ${reqType} en guia-truco-uruguayo.html`);
    }
    const faq = graph.find(n => n['@type'] === 'FAQPage');
    assert(faq.mainEntity.length >= 10, 'guia-truco-uruguayo.html debe tener >= 10 preguntas frecuentes en JSON-LD');
});

// 5. Calidad semántica HTML, descubrimiento cruzado y exactitud de datos matemáticos citables
check('Estructura HTML semántica, enlaces bidireccionales y exactitud de estadísticas combinatorias (365.560 manos)', () => {
    assert(indexHtml.includes('href="guia-truco-uruguayo.html"'), 'index.html debe enlazar visiblemente a guia-truco-uruguayo.html');
    assert(indexHtml.includes(`${BASE_URL}/llms.txt`), 'index.html debe declarar link rel="alternate" hacia llms.txt');
    assert(guiaHtml.includes('href="/"'), 'guia-truco-uruguayo.html debe enlazar de regreso al juego (/)');

    assert.strictEqual((guiaHtml.match(/<h1\b/gi) || []).length, 1, 'guia-truco-uruguayo.html debe tener exactamente un H1');
    assert((guiaHtml.match(/<table\b/gi) || []).length >= 4, 'guia-truco-uruguayo.html debe incluir >= 4 tablas HTML comparativas/probabilísticas');
    assert((guiaHtml.match(/<caption\b/gi) || []).length >= 4, 'Todas las tablas deben tener <caption> descriptivo');

    const mustFacts = ['365.560', '56.760', '15,5269%', '33,87', '21,74', '47', '37'];
    for (const fact of mustFacts) {
        assert(guiaHtml.includes(fact), `Dato verificable ${fact} faltante en guia-truco-uruguayo.html`);
        assert(llmsFullTxt.includes(fact), `Dato verificable ${fact} faltante en llms-full.txt`);
    }
});

// 6. Sitemap XML válido y sincronizado con archivos reales
check('sitemap.xml referencia todas las páginas e imágenes canónicas existentes en disco', () => {
    const locs = [...sitemapXml.matchAll(/<(?:image:)?loc>([^<]+)<\/(?:image:)?loc>/g)].map(m => m[1].trim());
    assert(locs.includes(`${BASE_URL}/`), 'sitemap.xml debe incluir la raíz /');
    assert(locs.includes(`${BASE_URL}/guia-truco-uruguayo.html`), 'sitemap.xml debe incluir /guia-truco-uruguayo.html');
    for (const u of locs) {
        const local = urlToLocalPath(u);
        assert(local && fs.existsSync(local), `Recurso en sitemap.xml no existe en disco: ${u}`);
    }
});

console.log('\n================================================================');
console.log(`🏁 RESULTADO AUDITORÍA GEO: ${passed}/${passed + failed} controles aprobados.`);
console.log('================================================================\n');

if (failed > 0) process.exit(1);
