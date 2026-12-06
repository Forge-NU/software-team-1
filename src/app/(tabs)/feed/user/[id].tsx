import { UserProfileRoute } from '@/navigation/UserRoutes';

// /feed/user/[id], shared with the other tabs (see src/navigation/UserRoutes.tsx)
export default function FeedUserRoute() {
  return <UserProfileRoute base="/feed" />;
}
