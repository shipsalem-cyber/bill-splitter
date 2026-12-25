import { useRoute } from './route';
import { NewTrip } from './screens/NewTrip';
import { TripList } from './screens/TripList';
import { TripPage } from './screens/TripPage';

export function App() {
  const route = useRoute();
  switch (route.page) {
    case 'new': return <NewTrip />;
    case 'trip': return <TripPage key={route.tripId} tripId={route.tripId} />;
    default: return <TripList />;
  }
}
