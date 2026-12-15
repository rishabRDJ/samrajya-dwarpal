import 'reflect-metadata';
import { config } from 'dotenv';
import pg from 'pg';
import { DataSource } from 'typeorm';

config({ quiet: true });

// DB_SSL gates TLS the same way AppModule does: local Docker Postgres has no
// SSL and will reject a TLS handshake; Aiven/Render require it. Default off.
const sslOn = process.env.DB_SSL === 'true' || process.env.DB_SSL === '1';

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: sslOn ? { rejectUnauthorized: false } : false,
  // See app.module.ts for why the pg module is passed in explicitly.
  driver: pg,
  entities: ['dist/**/*.entity.js'],
  migrations: ['dist/migrations/*.js'],
  migrationsTableName: 'typeorm_migrations',
});
