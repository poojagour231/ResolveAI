import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allocateTicketId, loadStore, updateStore } from './storage';
import { buildSampleSeedData } from './sampleData';

const temporaryDirectories: string[] = [];

function createStorePath(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'resolveai-store-test-'));
  temporaryDirectories.push(directory);
  return path.join(directory, 'store.json');
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('local store integrity', () => {
  it('serializes concurrent ticket ID allocations without losing updates', async () => {
    const storePath = createStorePath();
    const ids = await Promise.all(
      Array.from({ length: 20 }, () =>
        updateStore((store) => allocateTicketId(store), storePath)
      )
    );

    expect(new Set(ids).size).toBe(20);
    expect(loadStore(storePath).nextTicketSeq).toBe(1021);
  });

  it('advances a stale ticket sequence past IDs already in the store', async () => {
    const storePath = createStorePath();
    const existingTicket = buildSampleSeedData(() => 'CMP-1500').complaints[0];
    await updateStore((store) => {
      store.complaints.push(existingTicket);
      store.nextTicketSeq = 1001;
    }, storePath);

    const nextId = await updateStore((store) => allocateTicketId(store), storePath);

    expect(nextId).toBe('CMP-1501');
  });

  it('leaves an existing malformed store untouched instead of resetting customer data', () => {
    const storePath = createStorePath();
    fs.writeFileSync(storePath, '{"complaints":[', 'utf8');

    expect(() => loadStore(storePath)).toThrow('Stored data was not modified');
    expect(fs.readFileSync(storePath, 'utf8')).toBe('{"complaints":[');
  });
});
