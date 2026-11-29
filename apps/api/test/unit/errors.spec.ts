import { normalizeMessage, routeShape, topFrame } from '../../src/modules/errors/errors.module';

describe('grouping errors', () => {
  it('ids, numbers and quoted values do not split one error into many', () => {
    const a = normalizeMessage('Job 7d6717fa-22d1-45bc-b0c9-daec89c85c9f not found (attempt 3)');
    const b = normalizeMessage('Job 86e227e9-20fd-4c41-887d-1e7ccfab0f4a not found (attempt 12)');
    expect(a).toBe(b);
    expect(normalizeMessage("Cannot read properties of undefined (reading 'map')")).toBe(normalizeMessage('Cannot read properties of undefined (reading "length")'));
  });
  it('where it happened, without line numbers', () => {
    expect(topFrame('TypeError: x\n    at render (https://unret.ro/_next/app.js:12:345)\n    at other (b.js:1:1)')).toBe('render (https://unret.ro/_next/app.js');
    expect(topFrame('Error\n    at node_modules/react/x.js:1:1\n    at Jobs (app/jobs.tsx:20:5)')).toBe('Jobs (app/jobs.tsx');
    expect(topFrame(undefined)).toBe('');
  });
  it('addresses: ids become [id], query strings are dropped', () => {
    expect(routeShape('/jobs/7d6717fa-22d1-45bc-b0c9-daec89c85c9f?tab=pay')).toBe('/jobs/[id]');
    expect(routeShape('GET /api/v1/requests/123/offers')).toBe('GET /api/v1/requests/[n]/offers');
  });
});
