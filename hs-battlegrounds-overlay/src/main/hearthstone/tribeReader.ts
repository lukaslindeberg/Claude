/**
 * Reads the lobby's tribes from the hero-pick screen ("In this game: Beasts, ...").
 * Hearthstone's log doesn't contain them, but the game prints them on screen.
 *
 * Windows only: captures the Hearthstone window (not the screen, so the overlay is not
 * in the picture), crops the banner under "Choose a Hero" (and the hover panel at the lower
 * right as a fallback), and runs Windows' own
 * OCR (Windows.Media.Ocr via PowerShell). Nothing is stored or sent anywhere; the
 * temporary image is deleted right after.
 */
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desktopCapturer, nativeImage, type NativeImage } from 'electron';
import type { Tribe } from '@shared/types';
import { createLogger } from '../logger';
import { parseLobbyTribesText, parseTribeBannerText } from './tribeText';

const log = createLogger('tribes');

/**
 * Parts of the window searched (fractions of width / height), in order:
 * - the banner under "Choose a Hero" that always lists the lobby's tribes (top centre);
 * - the "In this game / Not in this game" panel shown while hovering it (lower right).
 */
const REGIONS = [
  { name: 'banner', x0: 0.3, x1: 0.7, y0: 0.1, y1: 0.27, parse: (t: string) => parseTribeBannerText(t) },
  { name: 'panel', x0: 0.55, x1: 1, y0: 0.55, y1: 1, parse: (t: string) => parseLobbyTribesText(t)?.inGame },
];
const OCR_TIMEOUT_MS = 20_000;

const OCR_SCRIPT = String.raw`
param([string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$lang = New-Object Windows.Globalization.Language 'en-US'
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
if ($null -eq $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$stream.Dispose()
foreach ($line in $result.Lines) { $line.Text }
`;

export function tribeReaderSupported(): boolean {
  return process.platform === 'win32';
}

/** Light text on dark stone -> dark text on white, 2x larger: OCR reads it far better. */
function prepare(img: NativeImage): NativeImage {
  const { width, height } = img.getSize();
  const big = img.resize({ width: width * 2, height: height * 2, quality: 'best' });
  const size = big.getSize();
  const px = big.toBitmap(); // BGRA
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.114 * px[i] + 0.587 * px[i + 1] + 0.299 * px[i + 2];
    const v = 255 - Math.min(255, Math.max(0, (lum - 60) * 1.6));
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  return nativeImage.createFromBitmap(px, { width: size.width, height: size.height });
}

/** True for an (almost) uniform image, e.g. a black capture of a GPU-rendered window. */
function isBlank(img: NativeImage): boolean {
  const px = img.toBitmap();
  let min = 255;
  let max = 0;
  for (let i = 0; i < px.length; i += 4 * 97) {
    const v = px[i + 1];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return max - min < 12;
}

async function captureGameWindow(size: { width: number; height: number }): Promise<NativeImage | undefined> {
  const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: size, fetchWindowIcons: false });
  const src = sources.find((s) => s.name === 'Hearthstone') ?? sources.find((s) => /^hearthstone$/i.test(s.name.trim()));
  if (!src || src.thumbnail.isEmpty()) return undefined;
  return src.thumbnail;
}

function runOcr(scriptPath: string, imagePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Path', imagePath], {
      windowsHide: true,
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('OCR timed out'));
    }, OCR_TIMEOUT_MS);
    child.stdout.on('data', (d) => (out += String(d)));
    child.stderr.on('data', (d) => (err += String(d)));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`OCR exited with ${code}: ${err.trim().split('\n')[0] ?? ''}`));
    });
  });
}

export interface TribeReadResult {
  tribes?: Tribe[];
  /** Why nothing was read (for the diagnostics log). */
  reason?: string;
}

/** One attempt: capture, crop, OCR, parse. `windowSize` is the game window in screen pixels. */
export async function readLobbyTribes(
  windowSize: { width: number; height: number },
  debugImagePath?: string,
  /** Hides the overlay for the capture (some systems capture what is on screen, overlay included); returns the restore function. */
  hideOverlay?: () => Promise<() => void>,
): Promise<TribeReadResult> {
  if (!tribeReaderSupported()) return { reason: 'not supported on this platform' };
  const restore = hideOverlay ? await hideOverlay() : undefined;
  let shot: NativeImage | undefined;
  try {
    shot = await captureGameWindow(windowSize);
  } finally {
    restore?.();
  }
  if (!shot) return { reason: 'Hearthstone window not capturable' };
  const { width, height } = shot.getSize();
  const dir = await fs.mkdtemp(join(tmpdir(), 'tavern-lens-'));
  const scriptPath = join(dir, 'ocr.ps1');
  const reasons: string[] = [];
  try {
    await fs.writeFile(scriptPath, OCR_SCRIPT, 'utf8');
    for (const r of REGIONS) {
      const crop = shot.crop({
        x: Math.round(width * r.x0),
        y: Math.round(height * r.y0),
        width: Math.round(width * (r.x1 - r.x0)),
        height: Math.round(height * (r.y1 - r.y0)),
      });
      if (isBlank(crop)) {
        reasons.push(`${r.name}: captured image is blank (window capture not supported for this window?)`);
        if (debugImagePath) await fs.writeFile(debugImagePath, crop.toPNG()).catch(() => undefined);
        continue;
      }
      const png = prepare(crop).toPNG();
      const imagePath = join(dir, `${r.name}.png`);
      await fs.writeFile(imagePath, png);
      const text = await runOcr(scriptPath, imagePath);
      const tribes = r.parse(text);
      if (tribes?.length) return { tribes };
      reasons.push(`${r.name}: OCR read "${text.replace(/\s+/g, ' ').trim().slice(0, 160)}"`);
      // Kept for the diagnostics export: the banner crop (what should have the tribes).
      if (debugImagePath && r.name === 'banner') await fs.writeFile(debugImagePath, png).catch(() => undefined);
    }
    return { reason: `tribes not recognised; ${reasons.join('; ')}` };
  } finally {
    void fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
