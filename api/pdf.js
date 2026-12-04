

const reportOrigin = 'https://seo-report-ui-six.vercel.app';

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { Allow: 'GET' }
      });
    }

    const params = new URL(request.url).searchParams;
    const id = params.get('id') ?? '';
    const lang = params.get('lang') === 'en' ? 'en' : 'ar';

    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
      return new Response('Invalid report ID', { status: 400 });
    }

    const reportUrl = new URL('/', reportOrigin);
    reportUrl.searchParams.set('report', id);
    reportUrl.searchParams.set('lang', lang);

    let browser;

    try {
      const { default: chromium } = await import('@sparticuz/chromium');
      const { default: puppeteer } = await import('puppeteer-core');
      browser = await puppeteer.launch({
        args: chromium.args,
        executablePath: await chromium.executablePath(),
        headless: 'shell'
      });

      const page = await browser.newPage();
      await page.setRequestInterception(true);
      page.on('request', intercepted => {
        const url = new URL(intercepted.url());
        const allowed = [
          reportOrigin,
          'https://fonts.googleapis.com',
          'https://fonts.gstatic.com'
        ].includes(url.origin);
        return allowed ? intercepted.continue() : intercepted.abort();
      });

      await page.goto(reportUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 20000
      });
      await page.waitForSelector('#live-filters', { timeout: 15000 });

      if (lang === 'ar') {
        await page.addStyleTag({
          url: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;700&display=swap'
        });
        await page.addStyleTag({
          content: 'body { font-family: "Noto Sans Arabic", Arial, sans-serif; }'
        });
        await page.evaluate(() => document.fonts.ready);
      }

      await page.evaluate(() => {
        document.querySelectorAll('main details').forEach(section => {
          section.open = true;
        });
      });
      await page.emulateMediaType('print');

await page.evaluate(() => {
  const main = document.querySelector('main');
  main.setAttribute('dir', document.documentElement.lang === 'ar' ? 'rtl' : 'ltr');
  document.documentElement.setAttribute('dir', 'ltr');
  document.body.replaceChildren(main);
  window.scrollTo(0, 0);
});

await page.addStyleTag({
  content: `
    @page { size: A4 portrait; margin: 10mm; }
    html, body {
      direction: ltr !important;
      width: 190mm !important;
      min-width: 0 !important;
      max-width: 190mm !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    body > main {
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      contain: inline-size;
    }
    main * {
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }
    main table {
      width: 100% !important;
      table-layout: fixed !important;
    }
    main img {
      max-width: 100% !important;
    }
  `
});
      const pdf = await page.pdf({
        format: 'A4',
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false
      });

      return new Response(pdf, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="audit-${id}-${lang}.pdf"`,
          'Cache-Control': 'no-store'
        }
      });
    } catch (error) {
      console.error('PDF export failed', error);
      return new Response('Could not generate the PDF', { status: 502 });
    } finally {
      if (browser) await browser.close();
    }
  }
};
