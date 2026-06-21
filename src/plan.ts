export class PlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanError';
  }
}

export interface Section {
  name: string;
  weight: number;
  min: number;
  max: number | null;
}

export interface Plan {
  sections: Section[];
}

export interface Allocation {
  name: string;
  weight: number;
  min: number;
  max: number | null;
  allocated: number;
}

export interface PlanResult {
  window: number;
  allocated: number;
  unused: number;
  allocations: Allocation[];
}

type SectionKey = 'weight' | 'min' | 'max';

const KEYS: Record<string, SectionKey> = {
  weight: 'weight',
  share: 'weight',
  min: 'min',
  floor: 'min',
  max: 'max',
  cap: 'max',
};

const HEADER = /^\[([a-z0-9][a-z0-9._-]{0,39})\]$/i;
const PAIR = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(\d+)$/;

export function parsePlan(text: string): Plan {
  const sections: Section[] = [];
  const seen = new Set<string>();
  let current: Section | null = null;
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    const where = `line ${index + 1}`;
    if (line === '' || line.startsWith('#') || line.startsWith(';')) {
      continue;
    }
    const header = HEADER.exec(line);
    if (header !== null) {
      const name = header[1].toLowerCase();
      if (seen.has(name)) {
        throw new PlanError(`${where}: duplicate section ${name}`);
      }
      seen.add(name);
      current = { name, weight: 1, min: 0, max: null };
      sections.push(current);
      continue;
    }
    const pair = PAIR.exec(line);
    if (pair === null) {
      throw new PlanError(`${where}: expected key = value`);
    }
    if (current === null) {
      throw new PlanError(`${where}: setting outside a section`);
    }
    const key = KEYS[pair[1].toLowerCase()];
    if (key === undefined) {
      throw new PlanError(`${where}: unknown setting ${pair[1]}`);
    }
    const value = Number.parseInt(pair[2], 10);
    if (key === 'weight') {
      current.weight = value;
    } else if (key === 'min') {
      current.min = value;
    } else {
      current.max = value;
    }
  }
  if (sections.length === 0) {
    throw new PlanError('plan contains no sections');
  }
  for (const section of sections) {
    if (section.max !== null && section.max < section.min) {
      throw new PlanError(`section ${section.name}: max is below min`);
    }
  }
  return { sections };
}

function room(section: Section): number {
  if (section.max === null) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.max(0, section.max - section.min);
}

function distribute(sections: Section[], total: number): Map<string, number> {
  const extra = new Map<string, number>();
  let remaining = total;
  let open = sections.filter((section) => room(section) > 0);
  let guard = 0;
  while (remaining > 1e-9 && open.length > 0 && guard < 64) {
    guard += 1;
    const weightSum = open.reduce((acc, section) => acc + Math.max(section.weight, 0), 0);
    const even = weightSum <= 0;
    const denom = even ? open.length : weightSum;
    let moved = 0;
    const still: Section[] = [];
    for (const section of open) {
      const weight = even ? 1 : Math.max(section.weight, 0);
      const share = (remaining * weight) / denom;
      const used = extra.get(section.name) ?? 0;
      const space = room(section) - used;
      const take = Math.min(share, space);
      extra.set(section.name, used + take);
      moved += take;
      if (space - take > 1e-9) {
        still.push(section);
      }
    }
    if (moved <= 1e-9) {
      break;
    }
    remaining -= moved;
    open = still;
  }
  return extra;
}

export function planBudget(plan: Plan, window: number): PlanResult {
  if (!Number.isInteger(window) || window <= 0) {
    throw new PlanError(`window must be a positive integer, got ${window}`);
  }
  if (plan.sections.length === 0) {
    throw new PlanError('plan contains no sections');
  }
  const minimums = plan.sections.reduce((acc, section) => acc + section.min, 0);
  if (minimums > window) {
    throw new PlanError(`minimums total ${minimums}, window is ${window}`);
  }
  const extra = distribute(plan.sections, window - minimums);
  const rows = plan.sections.map((section) => {
    const exact = section.min + (extra.get(section.name) ?? 0);
    const floor = Math.floor(exact + 1e-9);
    return { section, floor, fraction: exact - floor };
  });
  let leftover = window - rows.reduce((acc, row) => acc + row.floor, 0);
  const byFraction = [...rows].sort((left, right) => {
    if (right.fraction !== left.fraction) {
      return right.fraction - left.fraction;
    }
    return left.section.name.localeCompare(right.section.name);
  });
  for (const row of byFraction) {
    if (leftover <= 0) {
      break;
    }
    const cap = row.section.max;
    if (cap !== null && row.floor + 1 > cap) {
      continue;
    }
    row.floor += 1;
    leftover -= 1;
  }
  const allocations: Allocation[] = rows.map((row) => ({
    name: row.section.name,
    weight: row.section.weight,
    min: row.section.min,
    max: row.section.max,
    allocated: row.floor,
  }));
  const allocated = allocations.reduce((acc, item) => acc + item.allocated, 0);
  return { window, allocated, unused: window - allocated, allocations };
}

export function formatTable(result: PlanResult): string {
  const header = ['section', 'allocated', 'share', 'min', 'max'];
  const body = result.allocations.map((item) => [
    item.name,
    String(item.allocated),
    `${((item.allocated / result.window) * 100).toFixed(1)}%`,
    String(item.min),
    item.max === null ? '-' : String(item.max),
  ]);
  const widths = header.map((cell, column) =>
    Math.max(cell.length, ...body.map((row) => row[column].length)),
  );
  const lines = [header, ...body].map((row) =>
    row
      .map((cell, column) => cell.padEnd(widths[column]))
      .join('  ')
      .trimEnd(),
  );
  return `${lines.join('\n')}\n`;
}

export function formatJson(result: PlanResult): string {
  return JSON.stringify(result, null, 2);
}
