import type { ServiceCategory } from '@linkmap/api-contract';

/**
 * Services and data stores LinkMap recognises. A use is found by the library a file imports
 * (`modules`, matched as a prefix), the host a URL calls (`hosts`), the scheme of a connection
 * string (`schemes`, e.g. postgres://), or a container image in docker-compose (`images`).
 */
export interface CatalogueEntry {
  id: string;
  name: string;
  category: ServiceCategory;
  modules: string[];
  hosts?: RegExp;
  schemes?: string[];
  images?: RegExp;
}

export const CATALOGUE: CatalogueEntry[] = [
  // ---- AI, payments, messaging, cloud ----
  {
    id: 'vertex-ai',
    name: 'Google Vertex AI',
    category: 'ai',
    modules: [
      '@google-cloud/vertexai',
      'vertexai',
      'google.cloud.aiplatform',
      'com.google.cloud.vertexai',
    ],
    hosts: /aiplatform\.googleapis\.com$/,
  },
  {
    id: 'gemini',
    name: 'Google Gemini API',
    category: 'ai',
    modules: [
      '@google/genai',
      '@google/generative-ai',
      'google.genai',
      'google.generativeai',
      'com.google.ai.client.generativeai',
      'com.google.genai',
    ],
    hosts: /generativelanguage\.googleapis\.com$/,
  },
  {
    id: 'anthropic',
    name: 'Claude API (Anthropic)',
    category: 'ai',
    modules: ['@anthropic-ai/sdk', 'anthropic', 'com.anthropic'],
    hosts: /(^|\.)anthropic\.com$/,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    category: 'ai',
    modules: ['openai', 'com.openai'],
    hosts: /(^|\.)openai\.com$/,
  },
  {
    id: 'stripe',
    name: 'Stripe',
    category: 'payments',
    modules: ['stripe', 'com.stripe', '@stripe/stripe-js'],
    hosts: /(^|\.)stripe\.com$/,
  },
  {
    id: 'firebase',
    name: 'Firebase',
    category: 'cloud',
    modules: ['firebase', 'firebase-admin', 'firebase_admin', 'com.google.firebase'],
    hosts: /(firebaseio\.com|firebase\.googleapis\.com|firestore\.googleapis\.com)$/,
  },
  {
    id: 'supabase',
    name: 'Supabase',
    category: 'database',
    modules: ['@supabase/supabase-js', 'supabase'],
    hosts: /\.supabase\.co$/,
  },
  {
    id: 'aws',
    name: 'Amazon Web Services',
    category: 'cloud',
    modules: ['@aws-sdk', 'aws-sdk', 'boto3', 'software.amazon.awssdk', 'com.amazonaws'],
    hosts: /\.amazonaws\.com$/,
  },
  {
    id: 'azure',
    name: 'Microsoft Azure',
    category: 'cloud',
    modules: ['@azure', 'azure', 'com.azure', 'com.microsoft.azure'],
    hosts: /\.azure\.com$|\.windows\.net$/,
  },
  {
    id: 'twilio',
    name: 'Twilio',
    category: 'messaging',
    modules: ['twilio', 'com.twilio'],
    hosts: /(^|\.)twilio\.com$/,
  },
  {
    id: 'sendgrid',
    name: 'SendGrid',
    category: 'messaging',
    modules: ['@sendgrid', 'sendgrid', 'com.sendgrid'],
    hosts: /(^|\.)sendgrid\.com$/,
  },
  {
    id: 'google-cloud',
    name: 'Google Cloud',
    category: 'cloud',
    modules: ['@google-cloud', 'googleapis', 'google.cloud', 'com.google.cloud', 'com.google.api'],
    hosts: /\.googleapis\.com$/,
  },

  // ---- databases ----
  {
    id: 'postgresql',
    name: 'PostgreSQL',
    category: 'database',
    modules: [
      'pg',
      'postgres',
      '@neondatabase/serverless',
      'psycopg2',
      'psycopg',
      'asyncpg',
      'org.postgresql',
    ],
    schemes: ['postgres', 'postgresql', 'jdbc:postgresql'],
    images: /^(postgres|postgis\/postgis|bitnami\/postgresql)\b/,
  },
  {
    id: 'mysql',
    name: 'MySQL',
    category: 'database',
    modules: ['mysql', 'mysql2', 'pymysql', 'mysql.connector', 'MySQLdb', 'com.mysql'],
    schemes: ['mysql', 'mariadb', 'jdbc:mysql', 'jdbc:mariadb'],
    images: /^(mysql|mariadb|bitnami\/mysql)\b/,
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    category: 'database',
    modules: ['mongodb', 'mongoose', 'pymongo', 'motor', 'org.mongodb', 'com.mongodb'],
    schemes: ['mongodb', 'mongodb+srv'],
    images: /^(mongo|bitnami\/mongodb)\b/,
  },
  {
    id: 'sql-server',
    name: 'SQL Server',
    category: 'database',
    modules: ['mssql', 'tedious', 'pyodbc', 'com.microsoft.sqlserver'],
    schemes: ['mssql', 'sqlserver', 'jdbc:sqlserver'],
    images: /^mcr\.microsoft\.com\/mssql/,
  },
  {
    id: 'sqlite',
    name: 'SQLite',
    category: 'database',
    modules: ['sqlite3', 'better-sqlite3', 'sqlite', 'node:sqlite', 'androidx.room', 'org.xerial'],
    schemes: ['sqlite', 'jdbc:sqlite'],
  },
  {
    id: 'oracle',
    name: 'Oracle Database',
    category: 'database',
    modules: ['oracledb', 'cx_Oracle', 'oracle.jdbc'],
    schemes: ['jdbc:oracle'],
  },
  {
    id: 'cassandra',
    name: 'Cassandra',
    category: 'database',
    modules: ['cassandra-driver', 'cassandra', 'com.datastax'],
    schemes: ['cassandra'],
    images: /^cassandra\b/,
  },
  {
    id: 'dynamodb',
    name: 'Amazon DynamoDB',
    category: 'database',
    modules: ['@aws-sdk/client-dynamodb', '@aws-sdk/lib-dynamodb', 'dynamoose'],
    hosts: /^dynamodb\.[\w-]+\.amazonaws\.com$/,
  },

  // ---- caches, queues, search, storage ----
  {
    id: 'redis',
    name: 'Redis',
    category: 'cache',
    modules: ['redis', 'ioredis', '@upstash/redis', 'redis.clients', 'io.lettuce', 'org.redisson'],
    schemes: ['redis', 'rediss'],
    images: /^(redis|bitnami\/redis|valkey\/valkey)\b/,
  },
  {
    id: 'memcached',
    name: 'Memcached',
    category: 'cache',
    modules: ['memcached', 'pymemcache', 'memjs'],
    images: /^memcached\b/,
  },
  {
    id: 'kafka',
    name: 'Kafka',
    category: 'queue',
    modules: ['kafkajs', 'kafka-python', 'confluent_kafka', 'aiokafka', 'org.apache.kafka'],
    schemes: ['kafka'],
    images: /^(bitnami\/kafka|confluentinc\/cp-kafka|apache\/kafka)\b/,
  },
  {
    id: 'rabbitmq',
    name: 'RabbitMQ',
    category: 'queue',
    modules: ['amqplib', 'amqp-connection-manager', 'pika', 'aio_pika', 'com.rabbitmq'],
    schemes: ['amqp', 'amqps'],
    images: /^(rabbitmq|bitnami\/rabbitmq)\b/,
  },
  {
    id: 'nats',
    name: 'NATS',
    category: 'queue',
    modules: ['nats', 'nats.py', 'io.nats'],
    schemes: ['nats'],
    images: /^nats\b/,
  },
  {
    id: 'sqs',
    name: 'Amazon SQS',
    category: 'queue',
    modules: ['@aws-sdk/client-sqs'],
    hosts: /^sqs\.[\w-]+\.amazonaws\.com$/,
  },
  {
    id: 'elasticsearch',
    name: 'Elasticsearch',
    category: 'search',
    modules: ['@elastic/elasticsearch', 'elasticsearch', 'co.elastic', 'org.elasticsearch'],
    images: /^(elasticsearch|docker\.elastic\.co\/elasticsearch)/,
  },
  {
    id: 'opensearch',
    name: 'OpenSearch',
    category: 'search',
    modules: ['@opensearch-project/opensearch', 'opensearchpy'],
    images: /^opensearchproject\/opensearch\b/,
  },
  {
    id: 's3',
    name: 'Amazon S3',
    category: 'storage',
    modules: ['@aws-sdk/client-s3'],
    hosts: /(^|\.)s3[.-][\w.-]*amazonaws\.com$|^s3\.amazonaws\.com$/,
  },
  {
    id: 'minio',
    name: 'MinIO',
    category: 'storage',
    modules: ['minio', 'io.minio'],
    images: /^(minio\/minio|bitnami\/minio)\b/,
  },
];

/** Most specific first, so "@aws-sdk/client-s3" is S3, not AWS in general. */
const BY_MODULE = CATALOGUE.flatMap((entry) => entry.modules.map((m) => ({ m, entry }))).sort(
  (a, b) => b.m.length - a.m.length,
);

export function serviceForModule(module: string): CatalogueEntry | undefined {
  return BY_MODULE.find(
    ({ m }) => module === m || module.startsWith(`${m}/`) || module.startsWith(`${m}.`),
  )?.entry;
}

export function serviceForHost(host: string): CatalogueEntry | undefined {
  // Specific services (S3, SQS, DynamoDB) before the cloud they run in.
  const matches = CATALOGUE.filter((s) => s.hosts?.test(host));
  return matches.find((s) => s.category !== 'cloud') ?? matches[0];
}

export function serviceForScheme(scheme: string): CatalogueEntry | undefined {
  const s = scheme.toLowerCase();
  return CATALOGUE.find((entry) => entry.schemes?.includes(s));
}

export function serviceForImage(image: string): CatalogueEntry | undefined {
  return CATALOGUE.find((entry) => entry.images?.test(image));
}

export function serviceById(id: string): CatalogueEntry | undefined {
  return CATALOGUE.find((entry) => entry.id === id);
}
