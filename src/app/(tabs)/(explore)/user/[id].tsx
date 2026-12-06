import { UserProfileRoute } from '@/navigation/UserRoutes';

// /user/[id] in the Explore tab, shared with the other tabs (see src/navigation/UserRoutes.tsx)
export default function ExploreUserRoute() {
  return <UserProfileRoute base="" />;
}
