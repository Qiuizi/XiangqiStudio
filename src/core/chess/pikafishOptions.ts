export interface PikafishOptionSupport {
  name: string;
  option_type: string;
  min?: number;
  max?: number;
  vars: string[];
}

/** Do not apply options copied from older builds when the new engine no longer offers them. */
export function supportedPikafishOptions(
  advertised: PikafishOptionSupport[],
  requested: [string, string][],
): [string, string][] {
  const byName = new Map(advertised.map(option => [option.name, option]));
  const selected = new Map<string, string>();
  for (const [name, value] of requested) {
    const opt = byName.get(name);
    // Binary + matching network is an installation invariant, not a generic UCI override.
    if (!opt || name.toLowerCase() === 'evalfile' || selected.has(name) || /[\n\r\0]/.test(name + value)) continue;
    switch (opt.option_type) {
      case 'spin': {
        if (!/^-?\d+$/.test(value)) continue;
        const n = Number(value);
        if (!Number.isSafeInteger(n)) continue;
        selected.set(name, String(Math.max(opt.min ?? -Infinity, Math.min(opt.max ?? Infinity, n))));
        break;
      }
      case 'check':
        if (value === 'true' || value === 'false') selected.set(name, value);
        break;
      case 'combo':
        if (opt.vars.includes(value)) selected.set(name, value);
        break;
      case 'button':
        if (!value) selected.set(name, value);
        break;
      default:
        selected.set(name, value);
    }
  }
  return Array.from(selected);
}
