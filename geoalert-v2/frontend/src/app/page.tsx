import Link from 'next/link';
import type { Metadata } from 'next';
import { LiveAlertPreview } from '@/components/LiveAlertPreview';
import { HeroGlobe } from '@/components/HeroGlobe';
import { Reveal } from '@/components/Reveal';

export const metadata: Metadata = {
  title: 'GeoAlert — Explore what’s happening on Earth',
  description: 'Live emergency alerts and natural events from official sources, explained simply — with clear steps to stay safe, even offline.',
};

const TOPICS = [
  { emoji: '🔥', title: 'Wildfires',  blurb: 'Active fires and smoke around the world.',  q: 'wildfire', tone: '#ea580c' },
  { emoji: '🌀', title: 'Storms',     blurb: 'Hurricanes, cyclones and severe weather.',   q: 'storm',    tone: '#0e7490' },
  { emoji: '🌋', title: 'Volcanoes',  blurb: 'Eruptions and volcanic activity.',           q: 'volcano',  tone: '#e11d48' },
  { emoji: '🌊', title: 'Floods',     blurb: 'Rising water and flash-flood events.',       q: 'flood',    tone: '#2563eb' },
  { emoji: '🧊', title: 'Sea ice',    blurb: 'Icebergs and changing polar ice.',           q: 'iceberg',  tone: '#0891b2' },
  { emoji: '☀️', title: 'Drought',    blurb: 'Long dry spells affecting regions.',        q: 'drought',  tone: '#d97706' },
];

const STEPS = [
  { n: '1', title: 'Look around', desc: 'Spin the globe or search a place. Every event is plotted where it is happening.' },
  { n: '2', title: 'Understand it', desc: 'Plain-language summaries, how recent it is, and whether the source is official.' },
  { n: '3', title: 'Be ready', desc: 'Get clear “what to do” steps, save alerts for offline, or switch to the light Crisis Mode.' },
];

const FEATURES = [
  { icon: '🛡️', title: 'Official sources first', desc: 'Government and NASA feeds are clearly marked. Community reports are labelled, never mixed in silently.' },
  { icon: '⏱️', title: 'Always fresh', desc: 'Updates every couple of minutes, with a clear note when something may be out of date.' },
  { icon: '📴', title: 'Works offline', desc: 'Save alerts to your device and read them with no signal when it matters most.' },
  { icon: '♿', title: 'Comfortable for everyone', desc: 'Bigger text, high contrast, reduced motion, full keyboard and screen-reader support.' },
  { icon: '🔒', title: 'Private by design', desc: 'Your location stays on your device. No ads, no tracking.' },
  { icon: '⚡', title: 'Crisis Mode', desc: 'A lightweight text-only view that loads quickly on weak connections.' },
];

export default function Home() {
  return (
    <div>
      {/* HERO */}
      <section className="ga-container ga-hero2" aria-labelledby="hero-h">
        <div className="ga-hero2-copy">
          <div className="ga-pill"><span className="ga-live-dot" aria-hidden="true" />Live · Official sources · Works offline</div>
          <h1 id="hero-h" className="ga-hero-title">
            Explore what’s happening on Earth.
            <span className="ga-grad"> Stay ready for what matters.</span>
          </h1>
          <p className="ga-lead">
            Live alerts and natural events from official sources — wildfires, storms, floods, volcanoes and more —
            explained simply, with clear steps to stay safe.
          </p>

          <form action="/map" method="get" role="search" className="ga-search-hero">
            <label htmlFor="hero-q" className="sr-only">Search a place or event</label>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input id="hero-q" name="q" type="search" autoComplete="off" placeholder="Try “Texas”, “wildfire” or “Japan”…" />
            <button type="submit" className="ga-btn ga-btn-primary">Explore</button>
          </form>

          <div className="ga-chips" aria-label="Popular topics">
            {TOPICS.slice(0, 4).map(t => (
              <Link key={t.q} href={`/map?layer=world&q=${t.q}`} className="ga-chip"><span aria-hidden="true">{t.emoji}</span>{t.title}</Link>
            ))}
          </div>

          <p className="ga-hero-note">
            Need information fast? <Link href="/crisis" style={{ fontWeight: 700 }}>Open Crisis Mode →</Link>
          </p>
        </div>

        <div className="ga-hero2-visual"><HeroGlobe /></div>
      </section>

      {/* TOPICS */}
      <section className="ga-section" aria-labelledby="topics-h">
        <div className="ga-container">
          <Reveal>
            <p className="ga-kicker">Explore</p>
            <h2 id="topics-h" className="ga-h2">Start with what you’re curious about</h2>
            <p className="ga-sub">Pick a topic to see where it’s happening right now.</p>
          </Reveal>
          <div className="ga-topic-grid">
            {TOPICS.map((t, i) => (
              <Reveal key={t.q} delay={i * 50}>
                <Link href={`/map?layer=world&q=${t.q}`} className="ga-topic" style={{ ['--tone' as string]: t.tone }}>
                  <span className="ga-topic-emoji" aria-hidden="true">{t.emoji}</span>
                  <span className="ga-topic-title">{t.title}</span>
                  <span className="ga-topic-blurb">{t.blurb}</span>
                  <span className="ga-topic-go">See on map <span aria-hidden="true">→</span></span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* RIGHT NOW */}
      <section className="ga-section ga-section-alt" aria-labelledby="now-h">
        <div className="ga-container ga-split">
          <Reveal>
            <p className="ga-kicker">Right now</p>
            <h2 id="now-h" className="ga-h2">Official warnings, as they’re issued</h2>
            <p className="ga-sub" style={{ marginBottom: 20 }}>
              The most severe active alerts, each with its source and what to do. Tap any of them to open it on the map.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link href="/map" className="ga-btn ga-btn-primary ga-btn-lg">Open the live map</Link>
              <Link href="/crisis" className="ga-btn ga-btn-ghost ga-btn-lg">Crisis Mode</Link>
            </div>
          </Reveal>
          <Reveal delay={100}><LiveAlertPreview /></Reveal>
        </div>
      </section>

      {/* HOW */}
      <section className="ga-section" aria-labelledby="how-h">
        <div className="ga-container">
          <Reveal>
            <p className="ga-kicker">How it works</p>
            <h2 id="how-h" className="ga-h2">Three calm steps</h2>
          </Reveal>
          <ol className="ga-steps">
            {STEPS.map((s, i) => (
              <Reveal as="li" key={s.n} delay={i * 80} className="ga-step">
                <span className="ga-step-n" aria-hidden="true">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* FEATURES */}
      <section className="ga-section ga-section-alt" aria-labelledby="feat-h">
        <div className="ga-container">
          <Reveal>
            <p className="ga-kicker">Why GeoAlert</p>
            <h2 id="feat-h" className="ga-h2">Built to be trusted, and easy to use</h2>
          </Reveal>
          <div className="ga-feature-grid">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={i * 50}>
                <div className="ga-feature-card2">
                  <span className="ga-feature-icon" aria-hidden="true">{f.icon}</span>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="ga-container" style={{ paddingTop: 'clamp(40px,6vw,72px)', paddingBottom: 'clamp(40px,6vw,72px)' }}>
        <Reveal>
          <div className="ga-cta">
            <h2>Take a look around.</h2>
            <p>Spin the globe, pick a topic, or search where you live. It only takes a moment.</p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link href="/map" className="ga-btn ga-btn-lg ga-cta-btn">Explore the map</Link>
              <Link href="/crisis" className="ga-btn ga-btn-lg ga-cta-btn-ghost">Crisis Mode</Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
