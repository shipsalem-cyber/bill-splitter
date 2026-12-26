import { useRoute } from './route';
import { ReceiptPage } from './screens/ReceiptPage';
import { NewTrip } from './screens/NewTrip';
import { SettlePage } from './screens/SettlePage';
import { TripList } from './screens/TripList';
import { TripPage } from './screens/TripPage';

export function App() {
  const route = useRoute();
  switch (route.page) {
    case 'new': return <NewTrip />;
    case 'trip': return <TripPage key={route.tripId} tripId={route.tripId} />;
    case 'receipt': return <ReceiptPage key={route.receiptId} tripId={route.tripId} receiptId={route.receiptId} />;
    case 'settle': return <SettlePage key={route.tripId} tripId={route.tripId} />;
    default: return <TripList />;
  }
}
