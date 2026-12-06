import { useEffect, useState } from 'react';

import { getSearchOrigin, type SearchOrigin } from '@/lib/checkIn';

// The user's location, or the campus fallback if permission is denied. Null until it resolves
export function useUserLocation() {
  const [location, setLocation] = useState<SearchOrigin | null>(null);
  useEffect(() => {
    getSearchOrigin().then(setLocation);
  }, []);
  return location;
}
