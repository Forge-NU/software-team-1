import { UserProfileRoute } from '@/navigation/UserRoutes';

// /saved/user/[id], shared with the other tabs (see src/navigation/UserRoutes.tsx)
export default function SavedUserRoute() {
  return <UserProfileRoute base="/saved" />;
}
