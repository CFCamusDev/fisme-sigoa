import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const COMPOSE_PATH = resolve(REPO_ROOT, 'docker-compose.yml');

function readCompose(): string {
  return readFileSync(COMPOSE_PATH, 'utf8').replace(/\r\n/g, '\n');
}

function serviceBlock(compose: string, service: string): string {
  const lines = compose.split('\n');
  const start = lines.findIndex((line) => line === `  ${service}:`);
  if (start === -1) {
    throw new Error(`Servicio ${service} no encontrado`);
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {0,2}\S/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
}

describe('docker-compose postgres-test service (T-088-02)', () => {
  it('defines postgres-test in tmpfs with durability off', () => {
    const block = serviceBlock(readCompose(), 'postgres-test');

    expect(block).toContain('- test');
    expect(block).toContain('image: postgres:16');
    expect(block).toContain("restart: 'no'");
    expect(block).toContain('/var/lib/postgresql/data');
    expect(block).toContain('tmpfs:');
    expect(block).toContain('shm_size: 512m');
    expect(block).toContain('memory: 1536M');
    expect(block).toContain('fsync=off');
    expect(block).toContain('synchronous_commit=off');
    expect(block).toContain('full_page_writes=off');
    expect(block).toContain('shared_buffers=256MB');
    expect(block).toContain('max_connections=200');
  });

  it('publishes only on loopback', () => {
    const block = serviceBlock(readCompose(), 'postgres-test');

    expect(block).toContain("'127.0.0.1:5434:5432'");
  });

  it('keeps the development database untouched', () => {
    const devBlock = serviceBlock(readCompose(), 'postgres');

    expect(devBlock).not.toContain('profiles:');
    expect(devBlock).not.toContain('tmpfs:');
    expect(devBlock).not.toContain('fsync=off');
    expect(devBlock).toContain('pg_data:/var/lib/postgresql/data');
    expect(devBlock).toContain('memory: 512M');
  });
});
