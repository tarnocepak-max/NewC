import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';
import {
  getDraftByWoId,
  getLegacyOfflineData,
  type LegacyDraftResolution,
  type LegacyOfflineSummary,
} from '../../lib/installerDb';
import {
  claimLegacyWoWithServerCheck,
  verifyLegacyWoAssignments,
  type VerifyLegacyWoAssignmentsResult,
} from '../../lib/installerOps';
import { formatDateTimeWIB } from '../../lib/date';
import type { InstallerWoDraft } from '../../types/app';
import { Button, Modal } from '../ui';

interface LegacyOfflineBannerProps {
  userId: string;
  userLabel: string;
  isOnline: boolean;
  onClaimed: () => void;
}

interface PendingClaimState {
  woId: string;
  woNumber: string;
  draftCount: number;
  uploadCount: number;
  reportCount: number;
  legacyDraft: InstallerWoDraft | null;
  existingDraft: InstallerWoDraft | null;
  error: string | null;
  submitting: boolean;
}

function summarizeDraft(draft: InstallerWoDraft): string {
  const parts: string[] = [];
  if (draft.snOnt) parts.push(`SN: ${draft.snOnt}`);
  if (draft.opmDbm) parts.push(`OPM: ${draft.opmDbm}`);
  if (draft.result) parts.push(`Hasil: ${draft.result}`);
  if (draft.note) parts.push(`Catatan: ${draft.note.slice(0, 60)}`);
  if (draft.signatureBlob) parts.push('Ada tanda tangan');
  parts.push(`Diubah: ${formatDateTimeWIB(draft.updatedAt)}`);
  return parts.join(' · ');
}

export function LegacyOfflineBanner({
  userId,
  userLabel,
  isOnline,
  onClaimed,
}: LegacyOfflineBannerProps) {
  const [summary, setSummary] = useState<LegacyOfflineSummary | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerifyLegacyWoAssignmentsResult | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pendingClaim, setPendingClaim] = useState<PendingClaimState | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadLegacy = useCallback(async () => {
    try {
      const next = await getLegacyOfflineData();
      setDbError(null);
      setSummary(next);
      return next;
    } catch (err) {
      setDbError(
        err instanceof Error
          ? err.message
          : 'Gagal membuka penyimpanan offline. Tutup tab MoraJaws lama lalu muat ulang.',
      );
      setSummary(null);
      return null;
    }
  }, []);

  const verifyWithServer = useCallback(
    async (woIds: string[]) => {
      if (!userId || woIds.length === 0) {
        setVerifyResult(null);
        return;
      }
      if (!isOnline) {
        setVerifyResult({
          status: 'offline',
          assignedWoNumbers: new Map(),
          error: 'Sedang offline. Data lama tetap disimpan aman dan belum dapat diklaim.',
        });
        return;
      }
      setVerifying(true);
      try {
        const res = await verifyLegacyWoAssignments(woIds, userId, { isOnline });
        setVerifyResult(res);
      } finally {
        setVerifying(false);
      }
    },
    [isOnline, userId],
  );

  useEffect(() => {
    let active = true;
    setPendingClaim(null);
    setFeedback(null);
    setVerifyResult(null);
    void loadLegacy().then((next) => {
      if (!active || !next || next.woIds.length === 0) return;
      void verifyWithServer(next.woIds);
    });
    return () => {
      active = false;
    };
  }, [loadLegacy, verifyWithServer]);

  const handleRefresh = useCallback(async () => {
    setFeedback(null);
    const next = await loadLegacy();
    if (next && next.woIds.length > 0) {
      await verifyWithServer(next.woIds);
    }
  }, [loadLegacy, verifyWithServer]);

  const openClaimConfirm = useCallback(
    async (woId: string) => {
      if (!summary || !verifyResult || verifyResult.status !== 'ok') return;
      const woNumber = verifyResult.assignedWoNumbers.get(woId);
      if (!woNumber) return;

      const legacyDraft = summary.data.drafts.find((d) => d.woId === woId) ?? null;
      const uploadCount = summary.data.uploads.filter((u) => u.woId === woId).length;
      const reportCount = summary.data.reports.filter((r) => r.woId === woId).length;
      const existingDraft = legacyDraft ? await getDraftByWoId(woId, userId) : null;

      setPendingClaim({
        woId,
        woNumber,
        draftCount: legacyDraft ? 1 : 0,
        uploadCount,
        reportCount,
        legacyDraft,
        existingDraft,
        error: null,
        submitting: false,
      });
    },
    [summary, userId, verifyResult],
  );

  const executeClaim = useCallback(
    async (resolution: LegacyDraftResolution) => {
      if (!pendingClaim) return;
      setPendingClaim((prev) => (prev ? { ...prev, submitting: true, error: null } : null));
      const res = await claimLegacyWoWithServerCheck({
        woId: pendingClaim.woId,
        targetUserId: userId,
        draftResolution: resolution,
        deps: { isOnline },
      });
      if (!res.ok) {
        setPendingClaim((prev) =>
          prev
            ? {
                ...prev,
                submitting: false,
                legacyDraft: res.legacyDraft ?? prev.legacyDraft,
                existingDraft: res.existingDraft ?? prev.existingDraft,
                error: res.error || 'Klaim gagal. Data lama tetap disimpan aman.',
              }
            : null,
        );
        return;
      }

      const claimedWoNumber = pendingClaim.woNumber;
      setPendingClaim(null);
      setFeedback(
        resolution === 'keep_existing'
          ? `Data non-draft untuk WO ${claimedWoNumber} diklaim. Draft baru dipertahankan dan draft lama tetap tersimpan.`
          : `Data offline lama untuk WO ${claimedWoNumber} berhasil diklaim ke akun Anda.`,
      );
      const next = await loadLegacy();
      if (next && next.woIds.length > 0) {
        await verifyWithServer(next.woIds);
      } else {
        setVerifyResult(null);
      }
      onClaimed();
    },
    [isOnline, loadLegacy, onClaimed, pendingClaim, userId, verifyWithServer],
  );

  if (dbError) {
    return (
      <section
        role="alert"
        aria-label="Kendala Penyimpanan Offline"
        className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[14px] p-3.5 text-[13px] space-y-2 shadow-[var(--shadow-tactile-card)]"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-display font-semibold">Penyimpanan offline tertahan</p>
            <p className="text-[12px] opacity-90">{dbError}</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleRefresh()}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
          >
            Coba Lagi
          </Button>
        </div>
      </section>
    );
  }

  if ((!summary || summary.totalCount === 0) && !feedback) {
    return null;
  }

  const hasCollision = Boolean(pendingClaim?.legacyDraft && pendingClaim?.existingDraft);

  return (
    <>
      <section
        aria-label="Data Offline Lama"
        className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[14px] p-3.5 text-[13px] space-y-2.5 shadow-[var(--shadow-tactile-card)]"
      >
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="min-w-0 flex items-start gap-2.5 flex-1">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            )}
            <div className="min-w-0 space-y-0.5">
              {summary && summary.totalCount > 0 ? (
                <>
                  <p className="font-display font-semibold">
                    {summary.totalCount} data offline lama belum bertuan
                  </p>
                  <p className="text-[12px] opacity-90 tabular-nums">
                    {summary.draftCount} draft · {summary.uploadCount} foto/berkas ·{' '}
                    {summary.reportCount} laporan. Tidak dikirim dan tidak dihapus otomatis.
                  </p>
                </>
              ) : (
                <p className="font-display font-semibold text-status-done">{feedback}</p>
              )}
              {feedback && summary && summary.totalCount > 0 && (
                <p className="text-[12px] text-status-done font-medium">{feedback}</p>
              )}
              {summary && summary.totalCount > 0 && verifyResult?.status === 'offline' && (
                <p className="text-[12px] opacity-90">{verifyResult.error}</p>
              )}
              {summary && summary.totalCount > 0 && verifyResult?.status === 'error' && (
                <p className="text-[12px] text-status-cancel">{verifyResult.error}</p>
              )}
            </div>
          </div>

          {summary && summary.totalCount > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? 'Tutup' : 'Periksa'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={verifying}
                loadingText="Cek…"
                onClick={() => void handleRefresh()}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
              >
                Cek Ulang
              </Button>
            </div>
          )}
        </div>

        {expanded && summary && summary.totalCount > 0 && (
          <div className="border-t border-current/15 pt-2.5 space-y-2 text-[12px]">
            {summary.woIds.map((woId) => {
              const draftCount = summary.data.drafts.filter((d) => d.woId === woId).length;
              const uploadCount = summary.data.uploads.filter((u) => u.woId === woId).length;
              const reportCount = summary.data.reports.filter((r) => r.woId === woId).length;
              const verifiedWoNumber =
                verifyResult?.status === 'ok'
                  ? verifyResult.assignedWoNumbers.get(woId)
                  : undefined;

              return (
                <div
                  key={woId}
                  className="flex items-center justify-between gap-2.5 flex-wrap bg-surface/90 border border-border rounded-[10px] px-3 py-2.5 text-ink"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-semibold truncate">
                      WO {verifiedWoNumber || woId}
                    </p>
                    <p className="text-ink-secondary tabular-nums">
                      {draftCount} draft · {uploadCount} foto/berkas · {reportCount} laporan
                    </p>
                    {verifying ? (
                      <p className="text-ink-muted">Memverifikasi penugasan di server…</p>
                    ) : verifyResult?.status === 'offline' ? (
                      <p className="text-status-pending">
                        Offline — data tetap disimpan aman, tidak dikirim.
                      </p>
                    ) : verifyResult?.status === 'error' ? (
                      <p className="text-status-cancel">
                        Gagal verifikasi server — data tetap disimpan aman.
                      </p>
                    ) : verifiedWoNumber ? (
                      <p className="text-status-done inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        <span>Terverifikasi ditugaskan ke akun Anda</span>
                      </p>
                    ) : (
                      <p className="text-ink-muted">
                        WO tidak ditugaskan ke akun ini. Data tetap disimpan, tidak dikirim.
                      </p>
                    )}
                  </div>

                  {verifiedWoNumber && isOnline && !verifying && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void openClaimConfirm(woId)}
                    >
                      Klaim
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Modal
        open={Boolean(pendingClaim)}
        onClose={() => {
          if (!pendingClaim?.submitting) setPendingClaim(null);
        }}
        title={
          hasCollision
            ? 'Konfirmasi Tabrakan Draft'
            : `Klaim Data Offline WO ${pendingClaim?.woNumber ?? ''}`
        }
        subtitle={`Akun aktif: ${userLabel}`}
        size="md"
        submitting={Boolean(pendingClaim?.submitting)}
        footer={
          pendingClaim && (
            <div className="flex flex-wrap justify-end gap-2 w-full">
              <Button
                variant="secondary"
                size="sm"
                disabled={pendingClaim.submitting}
                onClick={() => setPendingClaim(null)}
              >
                Batal
              </Button>
              {hasCollision ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={pendingClaim.submitting}
                    onClick={() => void executeClaim('keep_existing')}
                  >
                    Pertahankan Draft Baru
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={pendingClaim.submitting}
                    onClick={() => void executeClaim('replace_with_legacy')}
                  >
                    Pakai Draft Lama
                  </Button>
                </>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  loading={pendingClaim.submitting}
                  onClick={() => void executeClaim('abort_on_conflict')}
                >
                  Konfirmasi Klaim
                </Button>
              )}
            </div>
          )
        }
      >
        {pendingClaim && (
          <div className="space-y-3 text-[13px] text-ink">
            <p>
              Server mengonfirmasi <strong>WO {pendingClaim.woNumber}</strong> ditugaskan ke akun
              Anda. Data yang akan diklaim: <strong>{pendingClaim.draftCount} draft</strong>,{' '}
              <strong>{pendingClaim.uploadCount} foto/berkas</strong>, dan{' '}
              <strong>{pendingClaim.reportCount} laporan</strong>.
            </p>

            {hasCollision && pendingClaim.legacyDraft && pendingClaim.existingDraft && (
              <div className="space-y-2 border border-status-pending-border bg-status-pending-bg rounded-[10px] p-3 text-status-pending">
                <p className="font-semibold">
                  Draft baru untuk WO ini sudah ada. Data tidak akan ditimpa otomatis.
                </p>
                <div className="space-y-1 text-[12px] text-ink">
                  <p>
                    <strong>Draft lama:</strong> {summarizeDraft(pendingClaim.legacyDraft)}
                  </p>
                  <p>
                    <strong>Draft baru:</strong> {summarizeDraft(pendingClaim.existingDraft)}
                  </p>
                </div>
                <p className="text-[12px]">
                  Jika memilih <strong>Pertahankan Draft Baru</strong>, draft lama tetap tersimpan
                  aman di perangkat tanpa dihapus.
                </p>
              </div>
            )}

            {pendingClaim.error && (
              <p className="text-[12px] text-status-cancel border border-status-cancel-border bg-status-cancel-bg rounded-[10px] p-2.5">
                {pendingClaim.error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
