import assert from 'node:assert/strict';
import {
  canUserUploadChatAttachment,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from '../src/lib/chatAttachmentRules.js';
import {
  buildSafeCameraFileName,
  compressImageBlobToMaxBytes,
  isCameraOnlyChatAttachmentRole,
  validateWatermarkCameraResult,
} from '../src/lib/chatCameraPhoto.js';
import { prepareGalleryChatFiles } from '../src/lib/chatGalleryPhoto.js';
import type { UserProfile } from '../src/types/app.js';

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

function makeUser(role: UserProfile['role']): UserProfile {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    email: `${role}@test.local`,
    fullName: `User ${role}`,
    role,
    contractorId: null,
    contractorName: null,
    area: null,
    quota: null,
    active: true,
    mustChangePassword: false,
  };
}

function makeBlob(sizeBytes: number, type = 'image/jpeg'): Blob {
  return new Blob([new Uint8Array(Math.max(0, sizeBytes))], { type });
}

const VALID_FIX = {
  lat: -6.200001,
  lng: 106.816666,
  accuracyM: 8,
  capturedAtIso: '2026-12-22T15:00:00.000Z',
};

async function runTests(): Promise<void> {
  await testCase('Izin lampiran LiveChat: superadmin, dispatch, dan installer boleh Kamera & Galeri; leader tetap ditolak', () => {
    assert.equal(canUserUploadChatAttachment(makeUser('superadmin')), true);
    assert.equal(canUserUploadChatAttachment(makeUser('dispatch')), true);
    assert.equal(canUserUploadChatAttachment(makeUser('installer')), true);
    assert.equal(canUserUploadChatAttachment(makeUser('leader')), false);
    assert.equal(canUserUploadChatAttachment(null), false);

    assert.equal(isCameraOnlyChatAttachmentRole('installer'), false);
    assert.equal(isCameraOnlyChatAttachmentRole('superadmin'), false);
    assert.equal(isCameraOnlyChatAttachmentRole('dispatch'), false);
    assert.equal(isCameraOnlyChatAttachmentRole('leader'), false);
    assert.equal(isCameraOnlyChatAttachmentRole(null), false);
  });

  await testCase('validateWatermarkCameraResult menerima foto valid dengan cap GPS dan waktu', () => {
    const res = validateWatermarkCameraResult(
      { blob: makeBlob(120_000), fix: VALID_FIX, capturedAtIso: '2026-12-22T15:00:00.000Z' },
      0,
    );
    assert.equal(res.ok, true);
  });

  await testCase('validateWatermarkCameraResult menolak foto tanpa cap GPS atau timestamp invalid', () => {
    const noFix = validateWatermarkCameraResult(
      { blob: makeBlob(10_000), fix: null, capturedAtIso: '2026-12-22T15:00:00.000Z' },
      0,
    );
    assert.equal(noFix.ok, false);
    assert.match(noFix.error, /gps/i);

    const nanFix = validateWatermarkCameraResult(
      {
        blob: makeBlob(10_000),
        fix: { ...VALID_FIX, lat: Number.NaN },
        capturedAtIso: '2026-12-22T15:00:00.000Z',
      },
      0,
    );
    assert.equal(nanFix.ok, false);

    const badTime = validateWatermarkCameraResult(
      { blob: makeBlob(10_000), fix: VALID_FIX, capturedAtIso: 'bukan-tanggal' },
      0,
    );
    assert.equal(badTime.ok, false);
    assert.match(badTime.error, /waktu/i);
  });

  await testCase('validateWatermarkCameraResult menolak blob kosong dan melebihi 5 foto', () => {
    const empty = validateWatermarkCameraResult(
      { blob: makeBlob(0), fix: VALID_FIX, capturedAtIso: '2026-12-22T15:00:00.000Z' },
      0,
    );
    assert.equal(empty.ok, false);

    const overMax = validateWatermarkCameraResult(
      { blob: makeBlob(10_000), fix: VALID_FIX, capturedAtIso: '2026-12-22T15:00:00.000Z' },
      MAX_ATTACHMENTS_PER_MESSAGE,
    );
    assert.equal(overMax.ok, false);
    assert.match(overMax.error, /5 foto/i);
  });

  await testCase('compressImageBlobToMaxBytes melewati foto <= 5 MB tanpa re-encode', async () => {
    let calls = 0;
    const input = makeBlob(250_000, 'image/jpeg');
    const out = await compressImageBlobToMaxBytes(input, MAX_ATTACHMENT_BYTES, async () => {
      calls += 1;
      return makeBlob(100_000, 'image/jpeg');
    });
    assert.equal(out.ok, true);
    assert.equal(calls, 0);
    assert.equal(out.blob.size, 250_000);
  });

  await testCase('compressImageBlobToMaxBytes mengompres bertahap hingga <= 5 MB', async () => {
    const attempts: Array<{ scale: number; quality: number }> = [];
    const huge = makeBlob(MAX_ATTACHMENT_BYTES + 1024, 'image/jpeg');
    const out = await compressImageBlobToMaxBytes(huge, MAX_ATTACHMENT_BYTES, async (_blob, scale, quality) => {
      attempts.push({ scale, quality });
      if (attempts.length < 3) return makeBlob(MAX_ATTACHMENT_BYTES + 500, 'image/jpeg');
      return makeBlob(1_200_000, 'image/jpeg');
    });
    assert.equal(out.ok, true);
    assert.equal(attempts.length, 3);
    assert.equal(out.blob.size, 1_200_000);
    assert.equal(out.mimeType, 'image/jpeg');
  });

  await testCase('compressImageBlobToMaxBytes gagal aman jika tetap > 5 MB atau encoder error', async () => {
    const huge = makeBlob(MAX_ATTACHMENT_BYTES + 1024, 'image/jpeg');
    const stillBig = await compressImageBlobToMaxBytes(huge, MAX_ATTACHMENT_BYTES, async () =>
      makeBlob(MAX_ATTACHMENT_BYTES + 10, 'image/jpeg'),
    );
    assert.equal(stillBig.ok, false);
    assert.match(stillBig.error, /5 MB/i);

    const threw = await compressImageBlobToMaxBytes(huge, MAX_ATTACHMENT_BYTES, async () => {
      throw new Error('canvas boom');
    });
    assert.equal(threw.ok, false);
  });

  await testCase('buildSafeCameraFileName menghasilkan nama aman sesuai ekstensi MIME', () => {
    assert.equal(buildSafeCameraFileName('2026-12-22T15:26:29.000Z', 'image/jpeg'), 'kamera-gps-20261222-152629.jpg');
    assert.equal(buildSafeCameraFileName('2026-12-22T15:26:29.000Z', 'image/webp'), 'kamera-gps-20261222-152629.webp');
    assert.equal(buildSafeCameraFileName('invalid', 'image/png'), 'kamera-gps.png');
  });

  await testCase('prepareGalleryChatFiles menerima multi-file JPG/PNG/WEBP <= 5 MB tanpa re-encode dan tanpa prefix kamera-gps', async () => {
    let reencodeCalls = 0;
    const files = [
      new File([new Uint8Array(100_000)], 'tiang-1.jpg', { type: 'image/jpeg' }),
      new File([new Uint8Array(80_000)], 'fat.png', { type: 'image/png' }),
      new File([new Uint8Array(60_000)], 'rumah.webp', { type: 'image/webp' }),
    ];
    const res = await prepareGalleryChatFiles(files, 0, {
      reencode: async () => {
        reencodeCalls += 1;
        return makeBlob(10_000, 'image/jpeg');
      },
      createPreviewUrl: (f) => `blob:test/${f.name}`,
    });
    assert.equal(res.accepted.length, 3);
    assert.equal(res.errors.length, 0);
    assert.equal(res.compressedCount, 0);
    assert.equal(reencodeCalls, 0);
    assert.equal(res.accepted[0].fileName, 'tiang-1.jpg');
    assert.equal(res.accepted[1].mimeType, 'image/png');
    assert.equal(res.accepted[2].mimeType, 'image/webp');
    assert.equal(res.accepted.every((a) => !a.fileName.startsWith('kamera-gps')), true);
  });

  await testCase('prepareGalleryChatFiles mengompres foto galeri > 5 MB tanpa watermark dan menjaga file valid lain', async () => {
    let reencodeCalls = 0;
    const big = new File([new Uint8Array(MAX_ATTACHMENT_BYTES + 2048)], 'foto-besar.png', {
      type: 'image/png',
    });
    const small = new File([new Uint8Array(50_000)], 'kecil.jpg', { type: 'image/jpeg' });
    const res = await prepareGalleryChatFiles([big, small], 0, {
      reencode: async () => {
        reencodeCalls += 1;
        return makeBlob(900_000, 'image/jpeg');
      },
      createPreviewUrl: (f) => `blob:test/${f.name}`,
    });
    assert.equal(reencodeCalls, 1);
    assert.equal(res.compressedCount, 1);
    assert.equal(res.errors.length, 0);
    assert.equal(res.accepted.length, 2);
    assert.equal(res.accepted[0].fileName, 'foto-besar.jpg');
    assert.equal(res.accepted[0].sizeBytes, 900_000);
    assert.equal(res.accepted[0].mimeType, 'image/jpeg');
    assert.equal(res.accepted[0].fileName.startsWith('kamera-gps'), false);
  });

  await testCase('prepareGalleryChatFiles menolak format tidak didukung, file kosong, gagal kompres, dan batas 5 foto', async () => {
    const pdf = new File([new Uint8Array(1000)], 'dokumen.pdf', { type: 'application/pdf' });
    const svg = new File([new Uint8Array(500)], 'vektor.svg', { type: 'image/svg+xml' });
    const empty = new File([new Uint8Array(0)], 'kosong.jpg', { type: 'image/jpeg' });
    const stillBig = new File([new Uint8Array(MAX_ATTACHMENT_BYTES + 5000)], 'raksasa.jpg', {
      type: 'image/jpeg',
    });
    const ok1 = new File([new Uint8Array(20_000)], 'ok1.jpg', { type: 'image/jpeg' });
    const ok2 = new File([new Uint8Array(20_000)], 'ok2.jpg', { type: 'image/jpeg' });

    const res = await prepareGalleryChatFiles([pdf, svg, empty, stillBig, ok1, ok2], 4, {
      reencode: async () => makeBlob(MAX_ATTACHMENT_BYTES + 100, 'image/jpeg'),
      createPreviewUrl: (f) => `blob:test/${f.name}`,
    });

    assert.equal(res.accepted.length, 1);
    assert.equal(res.accepted[0].fileName, 'ok1.jpg');
    assert.equal(res.errors.some((e) => e.includes('dokumen.pdf') && /tidak didukung/i.test(e)), true);
    assert.equal(res.errors.some((e) => e.includes('vektor.svg') && /tidak didukung/i.test(e)), true);
    assert.equal(res.errors.some((e) => e.includes('kosong.jpg') && /kosong/i.test(e)), true);
    assert.equal(res.errors.some((e) => e.includes('raksasa.jpg') && /5 MB/i.test(e)), true);
    assert.equal(res.errors.some((e) => /maksimal 5 foto/i.test(e)), true);
  });

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
