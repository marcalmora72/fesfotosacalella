import './motion.css';

const query = window.matchMedia('(prefers-reduced-motion: reduce)');

/** El sistema demana menys moviment? (es pot canviar amb el joc obert) */
export function prefersReducedMotion(): boolean {
  return query.matches;
}
