'use client';
import React, { useEffect, useRef } from 'react';

/** Fades/slides content in as it scrolls into view. Content is always visible without JS or with reduced motion. */
export function Reveal({ children, delay = 0, className = '', as: Tag = 'div' }: {
  children: React.ReactNode; delay?: number; className?: string; as?: 'div' | 'section' | 'li';
}) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { el.classList.add('in'); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { el.classList.add('in'); io.disconnect(); }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return React.createElement(Tag as string, {
    ref, className: `ga-reveal ${className}`, style: { transitionDelay: `${delay}ms` },
  }, children);
}
