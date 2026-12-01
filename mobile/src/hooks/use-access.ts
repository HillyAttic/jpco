import { useCallback } from 'react';

import { useSession } from '@/contexts/auth';
import { FEATURES, type FeatureKey } from '@/lib/access';
import type { Role } from '@/lib/types';

export function useAccess() {
  const { session } = useSession();
  const role: Role = session?.role ?? 'employee';

  const can = useCallback(
    (key: FeatureKey) => {
      const def = FEATURES[key];
      if (!def) return false;
      return !def.roles || def.roles.includes(role);
    },
    [role]
  );

  return {
    role,
    uid: session?.user.uid ?? '',
    isAdmin: role === 'admin',
    isManager: role === 'manager' || role === 'admin',
    isEmployee: role === 'employee' || role === 'manager' || role === 'admin',
    can,
  };
}
