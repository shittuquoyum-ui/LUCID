import { describe, expect, it } from 'vitest';
import { applyProof, type WarningCard } from '../src/engine/card';
import type { ToolCall } from '../src/prover/attack';
import type { ProofResult } from '../src/prover/result';
import { foundByLabel, proofSteps, wrongColumnIn } from '../src/prover/trail';
import { renderCardHtml } from '../src/ui/cardHtml';

const INSERT = "insert into public.notes (id, owner_id, title) values ('b0b', 'a11ce', 'x')";

const call = (n: number, over: Partial<ToolCall>): ToolCall => ({ n, tool: 'run_as', by: 'attacker', output: '', ms: 1, canaryRows: 0, ...over });

const probes: ToolCall[] = [
  call(1, { by: 'probe', actor: 'anon', table: 'notes', sql: 'select * from public."notes";' }),
  call(2, { by: 'probe', actor: 'bob', table: 'notes', sql: 'select * from public."notes";' }),
];

const POLICIES = [
  'owners read their notes: SELECT to public using ((auth.uid() = owner_id))',
  'teammates add notes: INSERT to authenticated with check ((auth.uid() = id))',
].join('\n');

const insertLog: ToolCall[] = [
  ...probes,
  call(3, { tool: 'list_tables', output: '- notes, owner column owner_id' }),
  call(4, { tool: 'list_policies', table: 'public.notes', output: POLICIES }),
  call(5, { tool: 'describe_table', table: 'notes', output: 'id uuid not null' }),
  call(6, { actor: 'bob', sql: "insert into public.notes (owner_id, title) values ('a11ce', 'x')", output: 'ERROR:  new row violates row-level security policy for table "notes"' }),
  call(7, { actor: 'bob', sql: INSERT, output: 'INSERT 0 1' }),
];

const proof = (over: Partial<ProofResult> = {}): ProofResult => ({
  status: 'proven',
  table: 'notes',
  role: 'bob',
  action: 'insert',
  rows: 1,
  query: INSERT,
  foundBy: 'attacker',
  owner: 'owner_id',
  before: 'blocked',
  reason: null,
  judge: null,
  summary: '',
  log: insertLog,
  timings: { setupMs: 0, attackMs: 0, judgeMs: 0, beforeMs: 0, totalMs: 0 },
  usage: { attacker: { input: 0, output: 0, calls: 0 }, judge: { input: 0, output: 0, calls: 0 } } as unknown as ProofResult['usage'],
  ...over,
});

const card = {
  kind: 'risk', category: 'data-exposure', severity: 'high', evidence: 'warning', title: 'Anyone can add notes as someone else',
  whatCouldHappen: 'x', whoIsAffected: 'x', keyLine: { file: 'a.sql', line: 1, endLine: 1, code: 'x', link: null, plainWords: 'x' }, fixPrompt: 'x', ideaBehindIt: 'x', concept: 'x',
  checks: { quotesVerified: 1, quotesTotal: 1, plainEnglish: 'passed', review: 'passed', timeMs: { pick: 0, write: 0, review: 0, total: 0 } },
} as WarningCard;

describe('how Lucid got in', () => {
  it('tells a Muse Spark run from its own log, in order', () => {
    expect(proofSteps(proof())).toEqual([
      'Ran the built-in checks first (2 tries): none of them proved this',
      'Read the rules on `notes`',
      'Noticed the rule for adding rows checks `id`, not the owner column `owner_id`',
      'Read the columns of `notes`',
      'Tried adding a row to `notes` as Bob: the database refused it',
      "Tried adding a row to `notes` as Bob, labelled as Alice's",
      "A new row appeared under Alice's name, and Alice never added it",
    ]);
  });

  it('tells a built-in check in two steps, and only then mentions the marker', () => {
    const sql = 'select * from public."notes";';
    const r = proof({ action: 'read', role: 'anon', query: sql, foundBy: 'probe', log: [call(1, { by: 'probe', actor: 'anon', table: 'notes', sql, canaryRows: 1 })] });
    expect(proofSteps(r)).toEqual(['Tried reading `notes` as a signed-out visitor', "Alice's private marker came back"]);
  });

  it('never claims a marker on a write: none comes back', () => {
    for (const action of ['insert', 'update', 'delete'] as const) expect(proofSteps(proof({ action })).join(' ')).not.toMatch(/marker/);
  });

  it('counts the probes that ran before the one that worked', () => {
    const sql = 'update public."notes" set "title" = "title" where "owner_id" = \'a\';';
    const log = [...probes, call(3, { by: 'probe', actor: 'bob', table: 'notes', sql })];
    expect(proofSteps(proof({ action: 'update', query: sql, foundBy: 'probe', log }))).toEqual([
      'Ran the other built-in checks first (2 tries)',
      'Tried changing a row in `notes` as Bob',
      "Alice's row changed, and Alice never touched it",
    ]);
  });

  it('picks the right person when anon and Bob ran the same query', () => {
    const sql = 'select * from public."notes";';
    expect(proofSteps(proof({ action: 'read', query: sql, foundBy: 'probe', log: probes }))[1]).toBe('Tried reading `notes` as Bob');
  });

  it('stops at the winning call: what the attack did afterwards is not how it got in', () => {
    const later = call(8, { tool: 'list_policies', table: 'profiles', output: 'no policies' });
    expect(proofSteps(proof({ log: [...insertLog, later] })).join(' ')).not.toContain('profiles');
  });

  it('has no steps at all when the winning query is not in the log', () => {
    expect(proofSteps(proof({ log: probes }))).toEqual([]);
    expect(proofSteps(proof({ query: null }))).toEqual([]);
  });

  it('ignores a table name the model made up, and a query Lucid refused', () => {
    const log = [call(1, { tool: 'list_policies', table: 'secrets', output: 'no table named secrets in public' }), call(2, { actor: 'bob', sql: INSERT, refused: 'refused: x' }), ...insertLog];
    const steps = proofSteps(proof({ log }));
    expect(steps.join(' ')).not.toContain('secrets');
  });

  it('says nothing about the wrong column unless the logged rule shows it', () => {
    expect(wrongColumnIn(POLICIES, 'owner_id')).toBe('id');
    expect(wrongColumnIn('a: INSERT to authenticated with check ((id = auth.uid()))', 'owner_id')).toBe('id');
    expect(wrongColumnIn('a: INSERT to authenticated with check ((owner_id = auth.uid()))', 'owner_id')).toBeNull();
    expect(wrongColumnIn('a: INSERT to authenticated with check (true)', 'owner_id')).toBeNull();
    expect(wrongColumnIn(POLICIES, null)).toBeNull();
    const right = proof({ log: insertLog.map((c) => (c.tool === 'list_policies' ? { ...c, output: 'a: INSERT to public with check ((auth.uid() = owner_id))' } : c)) });
    expect(proofSteps(right).join(' ')).not.toContain('Noticed');
  });

  it('names who found it', () => {
    expect(foundByLabel('attacker')).toBe('Muse Spark tester');
    expect(foundByLabel('probe')).toBe('built-in check');
    expect(foundByLabel(null)).toBeNull();
  });
});

describe('the section on the Proven card', () => {
  it('lists the steps and who found it, before the statement', () => {
    const html = renderCardHtml(applyProof(card, proof()));
    expect(html).toContain('<h2>How Lucid got in</h2>');
    expect(html).toContain('<li>Read the rules on <code>notes</code></li>');
    expect(html).toContain('Found by: Muse Spark tester');
    expect(html.indexOf('How Lucid got in')).toBeLessThan(html.indexOf('class="statement"'));
  });

  it('is left out, not guessed, when the log has no steps', () => {
    const html = renderCardHtml(applyProof(card, proof({ log: [] })));
    expect(html).not.toContain('How Lucid got in');
    expect(html).not.toContain('Found by');
    expect(html).toContain('<span class="badge">Proven</span>');
  });

  it('escapes what comes from the database', () => {
    const html = renderCardHtml(applyProof(card, proof({ owner: 'owner<b>' })));
    expect(html).not.toContain('owner<b>');
  });

  it('stays out of a warning', () => {
    expect(renderCardHtml(applyProof(card, proof({ status: 'not-reproduced' })))).not.toContain('How Lucid got in');
  });
});
