import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export interface ShareFile {
  name: string;
  bytes: Uint8Array;
  mime: string;
}

function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/**
 * Hand files to the device's share sheet (email, Drive, WhatsApp…). In the Android app they are
 * written to the app's cache first; in a browser, the browser's own sharing is used if it can take
 * files, otherwise each file is downloaded. Returns what happened, for the screen.
 */
export async function shareFiles(title: string, text: string, files: readonly ShareFile[]): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const uris: string[] = [];
    for (const f of files) {
      const written = await Filesystem.writeFile({ path: f.name, data: base64(f.bytes), directory: Directory.Cache });
      uris.push(written.uri);
    }
    await Share.share({ title, text, files: uris, dialogTitle: title });
    return 'Choose where to send it: email, Google Drive or a message all work.';
  }
  const asFiles = files.map((f) => new File([f.bytes as BlobPart], f.name, { type: f.mime }));
  if (navigator.canShare?.({ files: asFiles })) {
    await navigator.share({ title, text, files: asFiles });
    return 'Shared.';
  }
  for (const f of files) {
    const url = URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.mime }));
    const a = Object.assign(document.createElement('a'), { href: url, download: f.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return `Downloaded ${files.map((f) => f.name).join(' and ')}.`;
}
