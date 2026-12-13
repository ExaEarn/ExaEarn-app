import http from 'k6/http';
import { check, sleep } from 'k6';

const baseUrl = __ENV.API_BASE_URL || 'https://api.exaearn.com';

export const options = {
  stages: [
    { duration: '2m', target: 50 },
    { duration: '5m', target: 100 },
    { duration: '10m', target: 300 },
    { duration: '5m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.005'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
  },
};

export default function () {
  const response = http.get(`${baseUrl}/up`, {
    headers: { 'Accept': 'application/json' },
  });

  check(response, {
    'API health returns 200': (r) => r.status === 200,
  });

  sleep(1);
}
