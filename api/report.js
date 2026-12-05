function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' }
  });
}

function publicValue(value) {
  if (typeof value === 'string') {
    if (/^https?:\/\/\S+$/i.test(value)) return value;
    return value.replace(/\bopen[ -]?seo\b/gi, 'the audit tool');
  }

  if (Array.isArray(value)) return value.map(publicValue);

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, publicValue(item)])
    );
  }

  return value;
}

function publicReport(report) {
  const {
    id, url, finalUrl, domain, createdAt, durationMs, score, grade,
    overview, sharing, categories = [], checks
  } = report;

  return publicValue({
    id, url, finalUrl, domain, createdAt, durationMs, score, grade, overview, sharing,
    categories: categories.map(({ id, name, score, grade, counts }) => ({
      id, name, score, grade, counts
    })),
    checks: checks.map(
      ({ id, category, title, status, priority, weight, summary, recommendation, details }) => ({
        id, category, title, status, priority, weight, summary, recommendation, details
      })
    )
  });
}

async function loadUxReport(id) {
  const webhookUrl = process.env.UX_REPORT_WEBHOOK_URL;
  const webhookKey = process.env.UX_REPORT_WEBHOOK_KEY;
  if (!webhookUrl || !webhookKey) {
  console.warn('[UX] Missing configuration', {
    hasUrl: Boolean(webhookUrl),
    hasKey: Boolean(webhookKey)
  });
  return null;
}
  try {
    const endpoint = new URL(webhookUrl);
    endpoint.searchParams.set('report_id', id);

    const response = await globalThis.fetch(endpoint, {
      headers: {
        Accept: 'application/json',
        'x-ux-report-key': webhookKey
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    });
    console.info('[UX] Webhook HTTP status', response.status);  
    if (!response.ok) return null;

    const result = await response.json();
    if (result?.report_id !== id || !Array.isArray(result.ux)) return null;

    return result.ux;
  } catch {
    return null;
  }
}

export default {
  async fetch(request) {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

    const id = new URL(request.url).searchParams.get('id');
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id ?? '')) {
      return json({ error: 'Invalid report ID' }, 400);
    }

    const origin = process.env.AUDIT_API_ORIGIN;
    if (!origin) return json({ error: 'Report service is not configured' }, 503);

    try {
      const endpoint = new URL('/api/reports/' + encodeURIComponent(id), origin);
      const response = await globalThis.fetch(endpoint, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      });

      if (response.status === 404) return json({ error: 'Report not found' }, 404);
      if (!response.ok) return json({ error: 'Report service unavailable' }, 502);

      const report = await response.json();
      if (report.id !== id || !Array.isArray(report.checks)) {
        return json({ error: 'Invalid report data' }, 502);
      }

      const ux = await loadUxReport(id);
      return json({ ...publicReport(report), ux });
    } catch {
      return json({ error: 'Could not load report' }, 502);
    }
  }
};
