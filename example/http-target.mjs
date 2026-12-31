// Stores behind an HTTP API instead of JSON files.
// To use it, add "target": "http-target.mjs" to editor.config.json and set STORE_API_URL.
// The API gets the version we expect in If-Match and answers 412 when it is out of date.
const url = (slug) => `${process.env.STORE_API_URL}/stores/${encodeURIComponent(slug)}`;
const headers = () => (process.env.STORE_API_TOKEN ? { Authorization: `Bearer ${process.env.STORE_API_TOKEN}` } : {});

export default function httpTarget() {
  if (!process.env.STORE_API_URL) throw new Error('Set STORE_API_URL.');
  return {
    async read(slug) {
      const res = await fetch(url(slug), { headers: headers(), signal: AbortSignal.timeout(10_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Reading "${slug}" failed with status ${res.status}.`);
      return res.json();
    },
    async write(slug, document, expectedVersion) {
      const res = await fetch(url(slug), {
        method: 'PUT',
        headers: { ...headers(), 'Content-Type': 'application/json', 'If-Match': `"${expectedVersion}"` },
        body: JSON.stringify(document),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 412) throw new Error(`"${slug}" was changed by someone else in the meantime. Nothing was written.`);
      if (!res.ok) throw new Error(`Writing "${slug}" failed with status ${res.status}.`);
    },
  };
}
