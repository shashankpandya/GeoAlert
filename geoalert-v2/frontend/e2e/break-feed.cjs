// Test-only preload: every request to NDMA SACHET fails.
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url ?? String(input);
  return url.includes('sachet.ndma.gov.in') ? Promise.reject(new TypeError('blocked by test')) : real(input, init);
};
