import { useReverseGeocodeAddress } from '../../lib/reverseGeocode';

interface AttendanceAddressTextProps {
  lat: number | null | undefined;
  lng: number | null | undefined;
  storedAddress?: string | null;
  enabled?: boolean;
  className?: string;
}

export function AttendanceAddressText({
  lat,
  lng,
  storedAddress,
  enabled = true,
  className,
}: AttendanceAddressTextProps) {
  const { address } = useReverseGeocodeAddress(lat, lng, storedAddress, enabled);
  return (
    <span className={className} title={address}>
      {address}
    </span>
  );
}
