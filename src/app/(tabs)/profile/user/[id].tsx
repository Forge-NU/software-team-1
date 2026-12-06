import { UserProfileRoute } from '@/navigation/UserRoutes';

// /profile/user/[id], shared with the other tabs (see src/navigation/UserRoutes.tsx)
export default function ProfileUserRoute() {
  return <UserProfileRoute base="/profile" />;
}
