import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function initSmoothScroll() {
  if (prefersReducedMotion()) return null;
  const lenis = new Lenis({ autoRaf: false, lerp: 0.1, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  const update = (time) => lenis.raf(time * 1000);
  gsap.ticker.add(update);
  gsap.ticker.lagSmoothing(0);
  return {
    lenis,
    destroy() {
      gsap.ticker.remove(update);
      lenis.destroy();
    }
  };
}

export function animateViewReveal(el) {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { opacity: 0, y: 6 },
    { opacity: 1, y: 0, duration: 0.16, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}

export function animateFromOrigin(el, originEl, { duration = 0.24 } = {}) {
  if (!el || prefersReducedMotion()) return;
  if (!originEl?.getBoundingClientRect) {
    animateViewReveal(el);
    return;
  }
  const oRect = originEl.getBoundingClientRect();
  const eRect = el.getBoundingClientRect();
  const dx = (oRect.left + oRect.width / 2) - (eRect.left + eRect.width / 2);
  const dy = (oRect.top + oRect.height / 2) - (eRect.top + eRect.height / 2);
  gsap.fromTo(
    el,
    { opacity: 0, scale: 0.96, x: dx * 0.16, y: dy * 0.16 },
    { opacity: 1, scale: 1, x: 0, y: 0, duration, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}

export function animatePopoverOpen(el, triggerEl) {
  if (!el || prefersReducedMotion()) return;
  let origin = 'bottom left';
  if (triggerEl?.getBoundingClientRect) {
    const tr = triggerEl.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const ox = Math.max(0, Math.min(er.width, tr.left + tr.width / 2 - er.left));
    const oy = Math.max(0, Math.min(er.height, tr.top + tr.height / 2 - er.top));
    origin = `${Math.round(ox)}px ${Math.round(oy)}px`;
  }
  gsap.fromTo(
    el,
    { opacity: 0, scale: 0.94, y: 6, transformOrigin: origin },
    { opacity: 1, scale: 1, y: 0, duration: 0.18, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}

export function animateHeartPop(btn) {
  if (!btn || prefersReducedMotion()) return;
  gsap.fromTo(
    btn,
    { scale: 1 },
    { scale: 1.24, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1, clearProps: 'transform' }
  );
}

export function animateToast(el) {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { opacity: 0, y: 10, scale: 0.96 },
    { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}

export function animateCardsStagger(container, selector) {
  if (!container || prefersReducedMotion()) return;
  const nodes = [...container.querySelectorAll(selector)].slice(0, 10);
  if (!nodes.length) return;
  gsap.fromTo(
    nodes,
    { opacity: 0, y: 8 },
    { opacity: 1, y: 0, duration: 0.16, stagger: 0.015, ease: 'power3.out', clearProps: 'transform,opacity' }
  );
}
