import Link from 'next/link';

export const metadata = { title: 'Page not found · GeoAlert' };

export default function NotFound() {
  return (
    <div className="ga-container" style={{ maxWidth: 640, paddingTop: 'clamp(40px,8vw,96px)', paddingBottom: 80 }}>
      <p className="ga-eyebrow-h">Error 404</p>
      <h1 className="ga-page-title" style={{ fontSize: 'clamp(1.8rem,4vw,2.5rem)', marginBottom: 12 }}>
        We couldn’t find that page
      </h1>
      <p style={{ fontSize: '1.05rem', lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 28 }}>
        The link may be old or mistyped. If you are looking for an alert, these will get you there.
      </p>
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 32 }}>
        <Link href="/map" className="ga-btn ga-btn-primary">Open the live map</Link>
        <Link href="/crisis" className="ga-btn ga-btn-soft">Crisis Mode</Link>
        <Link href="/" className="ga-btn ga-btn-soft">Home</Link>
      </p>
      <form action="/map" method="get" role="search" className="h-search">
        <label htmlFor="nf-q">Search a place or event</label>
        <div>
          <input id="nf-q" name="q" type="search" placeholder="e.g. Mumbai, flood, earthquake" />
          <button type="submit" className="ga-btn ga-btn-soft">Search</button>
        </div>
      </form>
      <p style={{ marginTop: 28, fontSize: '.9rem', color: 'var(--text-muted)' }}>
        In immediate danger? Call your local emergency number first.
      </p>
    </div>
  );
}
