import Link from 'next/link';
import type { Metadata } from 'next';
import { LiveAlertPreview } from '@/components/LiveAlertPreview';
import { HeroGlobe } from '@/components/HeroGlobe';
import { IndiaNow } from '@/components/IndiaNow';
import { TopicCounts } from '@/components/TopicCounts';

export const metadata: Metadata = {
  title: 'GeoAlert — what is happening on Earth right now',
  description: 'Active weather warnings and open natural events from official sources, with plain steps to stay safe — also offline.',
};

export default function Home() {
  return (
    <div>
      <section className="ga-container h-hero" aria-labelledby="hero-h">
        <div>
          <h1 id="hero-h" className="h-title">What is happening on Earth, right now.</h1>
          <p className="h-lede">
            Earthquakes, storms, floods and fires on one map, starting with India. Each entry says who reported it, how recent it is and what to do.
          </p>
          <form action="/map" method="get" role="search" className="h-search">
            <label htmlFor="hero-q">Search a place or event</label>
            <div>
              <input id="hero-q" name="q" type="search" autoComplete="off" placeholder="Kerala, earthquake, Japan" />
              <button type="submit" className="ga-btn ga-btn-primary">Search</button>
            </div>
          </form>
          <p className="h-quick">
            <Link href="/map?region=india">Open the India map</Link>. In a hurry? <Link href="/crisis">Crisis Mode</Link> is a text-only list that loads on a weak connection and can check whether an alert covers where you are.
          </p>
        </div>
        <div className="h-globe"><HeroGlobe /></div>
      </section>

      <section className="h-sec" aria-labelledby="india-h">
        <div className="ga-container h-cols">
          <div>
            <h2 id="india-h" className="h-h2">In and around India</h2>
            <p className="h-sub">Official warnings first, then open natural events observed by NASA.</p>
          </div>
          <div><IndiaNow /></div>
        </div>
      </section>

      <section className="h-sec" aria-labelledby="now-h">
        <div className="ga-container h-cols">
          <div>
            <h2 id="now-h" className="h-h2">Active alerts now</h2>
            <p className="h-sub">All sources. Urgent official warnings always come first; moderate, minor and unrated items are ordered on your device.</p>
          </div>
          <div><LiveAlertPreview /></div>
        </div>
      </section>

      <section className="h-sec" aria-labelledby="world-h">
        <div className="ga-container h-cols">
          <div>
            <h2 id="world-h" className="h-h2">Events around the world</h2>
            <p className="h-sub">Open events tracked by NASA’s Earth Observatory, by type. NASA does not rate severity, so we don’t either.</p>
          </div>
          <div><TopicCounts /></div>
        </div>
      </section>

      <section className="h-sec" aria-labelledby="num-h">
        <div className="ga-container h-cols">
          <div>
            <h2 id="num-h" className="h-h2">Emergency numbers</h2>
            <p className="h-sub">Call these first. GeoAlert is for information only.</p>
          </div>
          <div>
            <dl className="h-nums">
              <div><dt>112</dt><dd>India: one number for police, fire and ambulance</dd></div>
              <div><dt>108</dt><dd>India: emergency ambulance</dd></div>
              <div><dt>1078</dt><dd>India: disaster management helpline</dd></div>
              <div><dt>911</dt><dd>United States and Canada</dd></div>
            </dl>
            <p className="h-quick"><Link href="/crisis">Numbers for more countries</Link> are in Crisis Mode.</p>
          </div>
        </div>
      </section>

      <section className="h-sec" aria-labelledby="prep-h">
        <div className="ga-container h-cols">
          <div>
            <h2 id="prep-h" className="h-h2">Before you need it</h2>
            <p className="h-sub">Two minutes now saves time in an emergency.</p>
          </div>
          <dl className="h-prep">
            <div>
              <dt>See what applies to you</dt>
              <dd>Open <Link href="/crisis">Crisis Mode</Link> and choose “Use my location”. Your position is rounded to about 1 km and never leaves your browser.</dd>
            </div>
            <div>
              <dt>Keep alerts without signal</dt>
              <dd>Choose “Save alerts on this device” in Crisis Mode. They stay readable offline until you remove them on the <Link href="/privacy">privacy page</Link>.</dd>
            </div>
            <div>
              <dt>Make it comfortable to read</dt>
              <dd>The Display menu in the top bar sets text size, contrast and reduced motion. It works with keyboards and screen readers.</dd>
            </div>
            <div>
              <dt>Know the limits</dt>
              <dd>GeoAlert only repeats what its sources publish and can be minutes behind. In danger, call your local emergency number first.</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="h-sec" aria-labelledby="src-h">
        <div className="ga-container h-cols">
          <div>
            <h2 id="src-h" className="h-h2">Where the data comes from</h2>
            <p className="h-sub">Nothing is made up or scored by us. Every entry names its source.</p>
          </div>
          <ul className="h-sources">
            <li><b>NDMA Sachet</b> — India’s national alert system: state disaster authorities and central agencies.</li>
            <li><b>India Meteorological Department</b> — CAP weather warnings, when the feed publishes them.</li>
            <li><b>National Weather Service</b> — United States weather warnings.</li>
            <li><b>GDACS</b> — global disaster alerts (UN and European Commission).</li>
            <li><b>USGS</b> — recent earthquakes, worldwide.</li>
            <li><b>NASA EONET</b> — open natural events: storms, fires, volcanoes, floods.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
