import { useCallback, useRef, useState } from 'react';

export function useActionCooldown(cooldownMs = 1200) {
  const lastRunRef = useRef(0);
  const [coolingDown, setCoolingDown] = useState(false);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      const now = Date.now();
      if (now - lastRunRef.current < cooldownMs) {
        return;
      }
      lastRunRef.current = now;
      setCoolingDown(true);
      try {
        await action();
      } finally {
        setTimeout(() => setCoolingDown(false), cooldownMs);
      }
    },
    [cooldownMs]
  );

  return { coolingDown, run };
}
