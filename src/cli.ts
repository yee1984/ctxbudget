import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { formatJson, formatTable, parsePlan, planBudget, PlanError } from './plan.ts';
import { fetchPlanText } from './remote.ts';

const DEFAULT_WINDOW = 8192;

const HELP = [
  'budget - plan context window token budgets',
  '',
  'usage: budget <plan.ini> [--window 8192] [--json]',
  '       budget --url <address> [--window 8192] [--json]',
  '',
  'options:',
  '  -w, --window <tokens>  total context window (default 8192)',
  '      --url <address>    read the plan over http(s) instead of disk',
  '      --json             print machine readable output',
  '  -h, --help             show this text',
  '',
].join('\n');

function readArgs(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      window: { type: 'string', short: 'w' },
      url: { type: 'string' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
}

function fail(message: string): number {
  process.stderr.write(`${message}\n`);
  return 2;
}

export async function run(argv: string[]): Promise<number> {
  let parsed: ReturnType<typeof readArgs>;
  try {
    parsed = readArgs(argv);
  } catch (error) {
    return fail((error as Error).message);
  }
  const { values, positionals } = parsed;
  if (values.help === true) {
    process.stdout.write(HELP);
    return 0;
  }
  if (positionals.length > 1) {
    return fail('pass exactly one plan file');
  }
  const fromUrl = typeof values.url === 'string' ? values.url : null;
  const fromDisk = positionals.length === 1 ? positionals[0] : null;
  if (fromUrl !== null && fromDisk !== null) {
    return fail('use either a plan file or --url, not both');
  }
  if (fromUrl === null && fromDisk === null) {
    return fail('no plan given, try --help');
  }
  const window = values.window === undefined ? DEFAULT_WINDOW : Number(values.window);
  if (!Number.isInteger(window) || window <= 0) {
    return fail(`window must be a positive integer, got ${values.window}`);
  }
  let text: string;
  try {
    text = fromUrl !== null
      ? await fetchPlanText(fromUrl)
      : await readFile(fromDisk as string, 'utf8');
  } catch (error) {
    process.stderr.write(`cannot read plan: ${(error as Error).message}\n`);
    return 1;
  }
  try {
    const plan = parsePlan(text);
    const result = planBudget(plan, window);
    process.stdout.write(values.json === true ? `${formatJson(result)}\n` : formatTable(result));
    return 0;
  } catch (error) {
    if (error instanceof PlanError) {
      return fail(error.message);
    }
    throw error;
  }
}

process.exitCode = await run(process.argv.slice(2));
