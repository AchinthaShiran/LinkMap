import { describe, expect, it } from 'vitest';
import { serviceForHost, serviceForModule } from '../src/catalogue.js';
import { findConnections, isConfigFile } from '../src/connections.js';

describe('findConnections', () => {
  it('reads database URLs without keeping credentials', () => {
    const text = 'X=1\nDATABASE_URL=postgresql+asyncpg://admin:s3cret@db.internal:5432/shop?ssl=1';
    const [found] = findConnections('.env', text);
    expect(found?.service.id).toBe('postgresql');
    expect(found?.line).toBe(2);
    expect(found?.detail).toBe('postgresql://db.internal:5432/shop');
    expect(found?.host).toBe('db.internal:5432');
    expect(JSON.stringify(found)).not.toContain('s3cret');
  });

  it('reads JDBC, Redis and Mongo URLs', () => {
    const text =
      'spring.datasource.url=jdbc:mysql://mysql:3306/app\nredis=redis://cache:6379\nmongo=mongodb+srv://u:p@cluster0.example.net/db';
    const ids = findConnections('application.properties', text).map((c) => c.service.id);
    expect(ids).toEqual(['mysql', 'redis', 'mongodb']);
  });

  it('reads compose images only in compose files', () => {
    const compose =
      'services:\n  db:\n    image: postgres:16\n  q:\n    image: "rabbitmq:3-management"';
    const found = findConnections('docker-compose.yml', compose);
    expect(found.map((c) => c.service.id)).toEqual(['postgresql', 'rabbitmq']);
    expect(found[0]?.detail).toBe('image postgres:16');
    expect(findConnections('notes.yml', compose)).toEqual([]);
  });

  it('does not treat a bare image tag as a URL', () => {
    expect(findConnections('.env', 'TAG=postgres:16')).toEqual([]);
  });

  it('reads Django and Prisma settings', () => {
    const django = "'ENGINE': 'django.db.backends.postgresql',";
    expect(findConnections('settings.py', django)[0]?.service.id).toBe('postgresql');
    const prisma = 'datasource db {\n  provider = "sqlserver"\n}';
    expect(findConnections('schema.prisma', prisma)[0]?.service.id).toBe('sql-server');
  });
});

describe('isConfigFile', () => {
  it('picks config files by name', () => {
    for (const name of [
      '.env.local',
      'compose.yaml',
      'application-dev.yml',
      'appsettings.json',
      'alembic.ini',
    ]) {
      expect(isConfigFile(`a/${name}`), name).toBe(true);
    }
    expect(isConfigFile('src/index.ts')).toBe(false);
  });
});

describe('catalogue', () => {
  it('prefers the specific service over the cloud vendor', () => {
    expect(serviceForHost('my-bucket.s3.amazonaws.com')?.id).toBe('s3');
    expect(serviceForModule('@aws-sdk/client-s3')?.id).toBe('s3');
  });
});
