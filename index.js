const puppeteer = require('puppeteer');
const fs = require('fs');
const { Parser } = require('json2csv');

(async () => {
    const rubro = 'Peluqueria de autor y Estetica';
    const zona = 'Pilar';

    console.log(`🚀 Iniciando Agente 'Escala Total' con Filtro de Celulares...`);

    const browser = await puppeteer.launch({
        headless: false,
        args: ['--start-maximized']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 768 });

    const query = encodeURIComponent(`${rubro} en ${zona}`);
    await page.goto(`https://www.google.com/maps/search/${query}`);

    const esperar = (ms) => new Promise(r => setTimeout(r, ms));

    console.log("⏳ Cargando lista de locales...");
    await esperar(5000);

    await page.evaluate(async () => {
        const wrapper = document.querySelector('div[role="feed"]');
        if (wrapper) {
            for (let i = 0; i < 2; i++) {
                wrapper.scrollBy(0, 1000);
                await new Promise(r => setTimeout(r, 2000));
            }
        }
    });

    const resultados = [];
    const locales = await page.$$('div[role="article"] a.hfpxzc');

    console.log(`👀 Analizando ${locales.length} locales...`);

    for (let i = 0; i < Math.min(locales.length, 15); i++) {
        try {
            await locales[i].click();
            await esperar(4000);

            const data = await page.evaluate(() => {
                const nombre = document.querySelector('h1.DUwDvf')?.innerText;
                const direccion = document.querySelector('button[data-item-id="address"]')?.innerText || "No disponible";
                const btnTel = document.querySelector('button[data-tooltip="Copiar el número de teléfono"]');
                const telefonoRaw = btnTel ? btnTel.innerText.trim() : null;
                const btnWeb = document.querySelector('a[data-tooltip="Abrir el sitio web"]');
                const urlWeb = btnWeb ? btnWeb.href.toLowerCase() : null;

                if (!telefonoRaw) return null;

                // --- LÓGICA DE FILTRADO DE WHATSAPP ---
                let esCelular = false;
                let numLimpio = telefonoRaw.replace(/\D/g, ''); // Solo números

                // Si tiene "15" es celular (ej: 011 15-xxxx-xxxx)
                if (telefonoRaw.includes('15')) esCelular = true;

                // Si empieza con 11 (CABA/GBA) y tiene 10 dígitos totales
                if (numLimpio.startsWith('11') && numLimpio.length === 10) esCelular = true;
                if (numLimpio.startsWith('011') && numLimpio.length === 11) {
                    numLimpio = numLimpio.substring(1); // Sacamos el 0
                    esCelular = true;
                }

                // Si empieza con 230 (Pilar) suele ser fijo, 
                // A menos que tenga el formato de celular (10 dígitos sin el 0)
                if (numLimpio.startsWith('230') && numLimpio.length > 9) esCelular = true;

                // Limpieza final para el link de WhatsApp (Formato 549...)
                let waLink = numLimpio;
                if (numLimpio.startsWith('0')) waLink = numLimpio.substring(1);
                if (waLink.startsWith('15')) waLink = waLink.substring(2);

                // Si el número tiene 10 dígitos (ej 1162760994), le ponemos el 549
                if (waLink.length === 10) {
                    waLink = '549' + waLink;
                } else if (!waLink.startsWith('54')) {
                    waLink = '54' + waLink;
                }

                const redes = ['instagram.com', 'facebook.com', 'linktr.ee', 'wa.me', 'whatsapp.com'];
                const esRedSocial = urlWeb && redes.some(red => urlWeb.includes(red));
                const necesitaWeb = !urlWeb || esRedSocial;

                if (necesitaWeb) {
                    return {
                        Nombre: nombre,
                        Direccion: direccion,
                        TelefonoOriginal: telefonoRaw,
                        WhatsApp: `https://wa.me/${waLink}`,
                        EsCelular: esCelular ? 'SI' : 'DUDOSO (Fijo?)',
                        Estado: 'Pendiente',
                        Tipo: esRedSocial ? 'Tiene Redes' : 'Sin Web'
                    };
                }
                return null;
            });

            if (data) {
                resultados.push(data);
                console.log(`✅ ${data.EsCelular === 'SI' ? 'CEL' : 'FIJO'}: ${data.Nombre}`);
            }
        } catch (err) {
            console.log(`❌ Error en local ${i + 1}`);
        }
    }

    fs.writeFileSync('prospectos.json', JSON.stringify(resultados, null, 2));

    try {
        const parser = new Parser();
        const csv = parser.parse(resultados);
        fs.writeFileSync('control_ventas_pilar.csv', csv);
        console.log(`\n📊 CSV Creado con columna 'EsCelular' para filtrar.`);
    } catch (err) {
        console.error("Error creando el CSV:", err);
    }

    await browser.close();
})();