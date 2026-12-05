"use client";

import { useEffect, useState } from "react";

export function useCooldown() {
  const [secondsRemaining, setSecondsRemaining] = useState(0);

  useEffect(() => {
    if (secondsRemaining <= 0) return;
    const timer = window.setTimeout(
      () => setSecondsRemaining((remaining) => Math.max(remaining - 1, 0)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [secondsRemaining]);

  return {
    secondsRemaining,
    startCooldown: (seconds = 60) => setSecondsRemaining(seconds),
  };
}
