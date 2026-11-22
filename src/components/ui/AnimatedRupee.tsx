import { useEffect, useRef, useState } from 'react';
import { formatINR } from '../../lib/calculations/finance.ts';

interface AnimatedRupeeProps {
  value: number;
  decimals?: number;
  className?: string;
}

export function AnimatedRupee({ value, decimals = 0, className = '' }: AnimatedRupeeProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    const prefersReduced =
      typeof window === 'undefined' ||
      !window.matchMedia ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      currentRef.current = value;
      setDisplayValue(value);
      return;
    }

    const startVal = currentRef.current;
    const delta = value - startVal;
    if (Math.abs(delta) < 0.01) {
      currentRef.current = value;
      setDisplayValue(value);
      return;
    }

    const duration = 300;
    const startTime = performance.now();
    let frameId = 0;

    const tick = () => {
      const elapsed = Math.max(0, performance.now() - startTime);
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + delta * eased;
      currentRef.current = nextVal;
      setDisplayValue(nextVal);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        currentRef.current = value;
        setDisplayValue(value);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {formatINR(displayValue, decimals)}
    </span>
  );
}
