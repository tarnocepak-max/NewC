import { createPortal } from 'react-dom';
import { WatermarkCameraModal, type WatermarkCameraResult } from '../installer/WatermarkCameraModal';

interface ChatCameraModalProps {
  open: boolean;
  woLabel: string;
  installerName: string;
  onCapture: (result: WatermarkCameraResult) => void;
  onClose: () => void;
}

/**
 * Wrapper portal untuk memakai ulang WatermarkCameraModal (cap GPS & waktu)
 * di dalam LiveChat teknisi tanpa mengubah komponen kamera existing.
 */
export function ChatCameraModal({
  open,
  woLabel,
  installerName,
  onCapture,
  onClose,
}: ChatCameraModalProps) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <WatermarkCameraModal
      open={open}
      title="Foto Kamera LiveChat"
      headerPrefix="WO"
      woNumber={woLabel}
      installerName={installerName}
      initialFacingMode="environment"
      requireGps
      onCapture={onCapture}
      onClose={onClose}
    />,
    document.body,
  );
}
