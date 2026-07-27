import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

/** Charge apps/api/.env sans dépendance dotenv (simple & portable). */
export function config(): void {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(__dirname, '../.env'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim();
      if (!(key in process.env)) process.env[key] = value;
    }
    break;
  }
}
