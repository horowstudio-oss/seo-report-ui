function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function displayText(value) {
  if (typeof value !== 'string') return value;
  if (/^https?:\/\/\S+$/i.test(value)) return value;
  return value.replace(/\bopen[ -]?seo\b/gi, 'the audit tool');
}

function displayDetails(details) {
  if (typeof details === 'string') return displayText(details);
  if (Array.isArray(details)) return details.map(displayDetails);
  if (details && typeof details === 'object') {
    return Object.fromEntries(
      Object.entries(details).map(([key, value]) => [key, displayDetails(value)])
    );
  }
  return details;
}

export default {
  async fetch(request) {
    if (request.method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405);
    }

    const id = new URL(request.url).searchParams.get('id');
    if (!id || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
      return json({ error: 'Invalid report ID' }, 400);
    }

    const origin = process.env.AUDIT_API_ORIGIN;
    if (!origin) return json({ error: 'Report service is not configured' }, 503);

    try {
      const endpoint = new URL('/api/reports/' + encodeURIComponent(id), origin);
      const response = await globalThis.fetch(endpoint, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });

      if (response.status === 404) return json({ error: 'Report not found' }, 404);
      if (!response.ok) return json({ error: 'Report service unavailable' }, 502);

      const report = await response.json();
      if (report.id !== id || !Array.isArray(report.checks)) {
        return json({ error: 'Invalid report data' }, 502);
      }

      return json({
        id: report.id,
        url: report.url,
        finalUrl: report.finalUrl,
        domain: report.domain,
        createdAt: report.createdAt,
        score: report.score,
        grade: report.grade,
        categories: (report.categories ?? []).map(category => ({
          id: category.id,
          name: displayText(category.name),
          score: category.score,
          grade: category.grade,
        })),
        checks: report.checks.map(check => ({
          id: check.id,
          category: check.category,
          title: displayText(check.title),
          status: check.status,
          priority: check.priority,
          weight: check.weight,
          summary: displayText(check.summary),
          recommendation: displayText(check.recommendation),
          details: displayDetails(check.details),
        })),
      });
    } catch {
      return json({ error: 'Could not load report' }, 502);
    }
  },
};
