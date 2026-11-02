/**
 * "How Lucid got in": the steps of a proof in plain English. Plain code reads
 * the run's own tool log and fills in fixed sentences. No model writes a word
 * here, and the `why` a model gives for a call is never kept in the log. A
 * step exists only because a logged call did it; a run whose winning query is
 * not in its log has no steps at all.
 */
import type { Actor, ToolCall } from './attack';
import type { ProofResult } from './result';

export type FoundBy = 'Muse Spark tester' | 'built-in check';

export const foundByLabel = (by: ProofResult['foundBy']): FoundBy | null => (by === 'attacker' ? 'Muse Spark tester' : by === 'probe' ? 'built-in check' : null);

type Trail = Pick<ProofResult, 'log' | 'query' | 'foundBy' | 'role' | 'action' | 'rows' | 'table' | 'owner'>;

const WHO: Record<Actor, string> = { anon: 'a signed-out visitor', bob: 'Bob' };

const plainTable = (name: string) => name.replace(/^public\./i, '').replace(/"/g, '');

/** What a query is after, as far as its text says: the first table, view or function it names. */
const targetOf = (sql: string, fallback: string): string => {
  const m = sql.match(/\b(?:into|from|update)\s+((?:"?\w+"?\.)?"?\w+"?)/i);
  return m ? plainTable(m[1]!) : fallback;
};

const kindOf = (sql: string): 'insert' | 'update' | 'delete' | 'read' => {
  const word = sql.trim().split(/\s+/)[0]?.toLowerCase();
  return word === 'insert' || word === 'update' || word === 'delete' ? word : 'read';
};

/** "Tried adding a row to `notes` as Bob", without saying how it went. */
const attempt = (sql: string, actor: Actor, fallback: string): string => {
  const on = `\`${targetOf(sql, fallback)}\``;
  const as = `as ${WHO[actor]}`;
  return { insert: `Tried adding a row to ${on} ${as}`, update: `Tried changing a row in ${on} ${as}`, delete: `Tried deleting a row from ${on} ${as}`, read: `Tried reading ${on} ${as}` }[kindOf(sql)];
};

/**
 * A rule for adding rows that compares the signed-in person with some other
 * column than the owner column, read from a logged list_policies answer:
 * `… INSERT to authenticated with check ((auth.uid() = id))`.
 */
export const wrongColumnIn = (policies: string, owner: string | null | undefined): string | null => {
  if (!owner) return null;
  for (const line of policies.split('\n')) {
    if (!/:\s*(?:INSERT|ALL)\b/.test(line)) continue;
    const check = line.split(' with check ')[1];
    if (!check) continue;
    const compared = [...check.matchAll(/auth\.uid\(\)\s*\)?\s*=\s*(?:\w+\.)?"?(\w+)"?|(?:\w+\.)?"?(\w+)"?\s*=\s*\(?\s*(?:select\s+)?auth\.uid\(\)/gi)].map((m) => m[1] ?? m[2]!);
    if (compared.length && !compared.includes(owner)) return compared[0]!;
  }
  return null;
};

/** One step for one call of the attacker model before the winning one, or none. */
const stepsFor = (c: ToolCall, r: Trail, fallback: string): string[] => {
  if (c.tool === 'run_as') return [`${attempt(c.sql ?? '', c.actor ?? 'anon', fallback)}: ${/^ERROR:/m.test(c.output) ? 'the database refused it' : 'no proof from that one'}`];
  // An answer about no such table is the model's mistake, not something Lucid read.
  if (!c.table || c.output.startsWith('no table named')) return [];
  const table = plainTable(c.table);
  if (c.tool === 'describe_table') return [`Read the columns of \`${table}\``];
  if (c.tool !== 'list_policies') return [];
  const wrong = r.action === 'insert' && table === r.table ? wrongColumnIn(c.output, r.owner) : null;
  return [`Read the rules on \`${table}\``, ...(wrong ? [`Noticed the rule for adding rows checks \`${wrong}\`, not the owner column \`${r.owner}\``] : [])];
};

/** The last line: what the ground truth saw. A write has no marker to show, so it never claims one. */
const landed = (r: Trail): string => {
  const many = r.rows > 1;
  return {
    read: `Alice's private marker came back${many ? ` in ${r.rows} rows` : ''}`,
    insert: `${many ? `${r.rows} new rows` : 'A new row'} appeared under Alice's name, and Alice never added ${many ? 'them' : 'it'}`,
    update: `${many ? `${r.rows} of Alice's rows` : "Alice's row"} changed, and Alice never touched ${many ? 'them' : 'it'}`,
    delete: `${many ? `${r.rows} of Alice's rows` : "Alice's row"} disappeared, and Alice never deleted ${many ? 'them' : 'it'}`,
  }[r.action!];
};

export const proofSteps = (r: Trail): string[] => {
  if (!r.query || !r.role || !r.action || !r.table) return [];
  const wins = (c: ToolCall) => c.tool === 'run_as' && !c.refused && c.by === r.foundBy && c.actor === r.role && c.sql === r.query;
  const at = r.log.map(wins).lastIndexOf(true);
  if (at < 0) return [];

  const before = r.log.slice(0, at);
  const checks = before.filter((c) => c.by === 'probe').length;
  const tries = `${checks} ${checks === 1 ? 'try' : 'tries'}`;
  const first = r.foundBy === 'attacker' ? [`Ran the built-in checks first (${tries}): none of them proved this`] : checks ? [`Ran the other built-in checks first (${tries})`] : [];
  const middle = before.filter((c) => c.by === 'attacker').flatMap((c) => stepsFor(c, r, r.table!));
  const won = `${attempt(r.query, r.role, r.table)}${r.action === 'insert' ? ", labelled as Alice's" : ''}`;
  return [...new Set([...first, ...middle, won, landed(r)])];
};
