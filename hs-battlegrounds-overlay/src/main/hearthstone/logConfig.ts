/**
 * Hearthstone's log.config (makes sure the client writes Power.log) and client.config (lifts
 * the client's 10 MB log size limit: past it Hearthstone writes "Truncating log, which has
 * reached the size limit of 10000KB" and stops logging until it restarts, which froze the
 * overlay mid-game in long Duos games).
 *
 * Pure string transforms (`ensureIniSettings`) + thin fs wrappers. No Electron imports.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AppStatus } from '@shared/types';

/** Settings required in the `[Power]` section, in the order they are written. */
export const REQUIRED_POWER_SETTINGS: ReadonlyArray<readonly [string, string]> = [
  ['LogLevel', '1'],
  ['FilePrinting', 'true'],
  ['ConsolePrinting', 'false'],
  ['ScreenPrinting', 'false'],
  ['Verbose', 'true'],
];

export function logConfigPath(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local');
    return join(local, 'Blizzard', 'Hearthstone', 'log.config');
  }
  if (platform === 'darwin') return join(homedir(), 'Library', 'Preferences', 'Blizzard', 'Hearthstone', 'log.config');
  return undefined;
}

const SECTION_RE = /^\s*\[([^\]]+)\]\s*$/;
const KV_RE = /^\s*([A-Za-z0-9_.]+)\s*=\s*(.*?)\s*$/;

function sameValue(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Settings required in client.config's `[Log]` section: no Power.log size limit. */
export const REQUIRED_CLIENT_LOG_SETTINGS: ReadonlyArray<readonly [string, string]> = [['FileSizeLimit.Int', '-1']];

/** client.config sits in the Hearthstone install folder. */
export function clientConfigPath(installDir: string | undefined): string | undefined {
  return installDir ? join(installDir, 'client.config') : undefined;
}

/** Ensures a `[Power]` section with the required settings exists (see `ensureIniSettings`). */
export function ensurePowerLogConfig(content: string): { content: string; changed: boolean } {
  return ensureIniSettings(content, 'Power', REQUIRED_POWER_SETTINGS);
}

/** Ensures client.config's `[Log]` section lifts the log size limit (see `ensureIniSettings`). */
export function ensureClientLogConfig(content: string): { content: string; changed: boolean } {
  return ensureIniSettings(content, 'Log', REQUIRED_CLIENT_LOG_SETTINGS);
}

/**
 * Ensures a `[section]` with the given settings exists. All other sections, comments and
 * lines are preserved verbatim, as is the line ending style.
 */
export function ensureIniSettings(content: string, section: string, settings: ReadonlyArray<readonly [string, string]>): { content: string; changed: boolean } {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.length ? content.split(/\r?\n/) : [];
  // A trailing newline produces a final empty element; remember it to restore later.
  const hadTrailingNewline = lines.length > 0 && lines[lines.length - 1] === '';
  if (hadTrailingNewline) lines.pop();

  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const m = SECTION_RE.exec(lines[i]);
    if (m && m[1].trim().toLowerCase() === section.toLowerCase()) {
      start = i;
      break;
    }
  }

  let changed = false;
  if (start < 0) {
    // Append a fresh section, separated by a blank line from existing content.
    if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('');
    lines.push(`[${section}]`);
    for (const [k, v] of settings) lines.push(`${k}=${v}`);
    changed = true;
  } else {
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      if (SECTION_RE.test(lines[i])) {
        end = i;
        break;
      }
    }
    const missing: string[] = [];
    for (const [key, value] of settings) {
      let found = false;
      for (let i = start + 1; i < end; i++) {
        const m = KV_RE.exec(lines[i]);
        if (!m || m[1].toLowerCase() !== key.toLowerCase()) continue;
        if (found) {
          // Duplicate key: drop it so the client can't pick the wrong one.
          lines.splice(i, 1);
          end--;
          i--;
          changed = true;
          continue;
        }
        found = true;
        if (!sameValue(m[2], value)) {
          lines[i] = `${key}=${value}`;
          changed = true;
        }
      }
      if (!found) missing.push(`${key}=${value}`);
    }
    if (missing.length) {
      // Insert after the section's last non-blank line.
      let insertAt = end;
      while (insertAt > start + 1 && lines[insertAt - 1].trim() === '') insertAt--;
      lines.splice(insertAt, 0, ...missing);
      changed = true;
    }
  }
  if (!changed) return { content, changed: false };
  return { content: lines.join(eol) + eol, changed: true };
}

/**
 * Creates/patches log.config on disk. Returns:
 *  - 'ok'        file already correct
 *  - 'updated'   file existed and was patched (restart Hearthstone if it is running)
 *  - 'missing-restart-required' file did not exist and was created
 *  - 'unknown'   platform without a known location
 *  - 'error'     could not read/write
 */
export function ensureLogConfigFile(path: string | undefined = logConfigPath()): AppStatus['logConfig'] {
  return ensureConfigFile(path, ensurePowerLogConfig);
}

/** Creates/patches client.config in the install folder (same results as `ensureLogConfigFile`). */
export function ensureClientConfigFile(installDir: string | undefined): AppStatus['logConfig'] {
  return ensureConfigFile(clientConfigPath(installDir), ensureClientLogConfig);
}

function ensureConfigFile(path: string | undefined, transform: (content: string) => { content: string; changed: boolean }): AppStatus['logConfig'] {
  if (!path) return 'unknown';
  try {
    const existed = existsSync(path);
    const before = existed ? readFileSync(path, 'utf8') : '';
    const { content, changed } = transform(before);
    if (!changed) return 'ok';
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tl-tmp`;
    writeFileSync(tmp, content, 'utf8');
    renameSync(tmp, path);
    return existed ? 'updated' : 'missing-restart-required';
  } catch {
    return 'error';
  }
}

/** The line Hearthstone writes when it stops logging at the size limit. */
export const LOG_TRUNCATED_RE = /Truncating log, which has reached the size limit/;
