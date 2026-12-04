import { CheckInPhotoRoute } from '@/navigation/CheckInRoutes';

// /saved/check-in, shared with the other tabs (see src/navigation/CheckInRoutes.tsx)
export default function Route() {
  return <CheckInPhotoRoute base="/saved" />;
}
