import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { databaseUrl } from './config.js';
import { hashPassword } from './auth.js';

const { Pool } = pg;

const url = new URL(databaseUrl);
if (url.searchParams.get("sslmode") === "require") url.searchParams.set("sslmode", "verify-full");

const pool = new Pool({
  connectionString: url.toString(),
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 20000
});

pool.on('error', error => {
  console.error('Database connection error:', error.code);
});

export const roles = [
  'ADMIN',
  'CITIZEN',
  'VOLUNTEER',
  'MEDIATOR',
  'COLLECTOR',
  'DEPARTMENT_WORKER'
];

export const permissions = {
  CITIZEN: ['report', 'feedback', 'communicate'],
  VOLUNTEER: ['report', 'assist', 'communicate', 'forward'],
  MEDIATOR: ['review', 'assign', 'assist', 'communicate'],
  COLLECTOR: ['coordinate', 'assist', 'finance'],
  DEPARTMENT_WORKER: ['work', 'communicate'],
  ADMIN: []
};

export function id(prefix) {
  return `${prefix}-${randomUUID()}`;
}

function firstDatabase() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD;

  if (
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !password ||
    password.trim().length < 20 ||
    password.length > 128
  ) {
    throw new Error('Valid initial admin credentials are required.');
  }

  return {
    schema: 2,
    users: [{
      id: id('user'),
      username: 'admin',
      role: 'ADMIN',
      name: 'Platform administrator',
      email,
      active: true,
      passwordHash: hashPassword(password)
    }],
    areas: [],
    issues: [],
    posts: [],
    notifications: [],
    feedback: [],
    disabled: {},
    revoked: {},
    categories: [
      'Roads',
      'Water supply',
      'Electricity',
      'Waste management',
      'Public safety',
      'Healthcare',
      'Drainage',
      'Streetlights',
      'Environment',
      'Transport',
      'Other'
    ],
    departments: [
      'Municipal Administration',
      'Water Supply',
      'Electricity',
      'Roads and Municipal Engineering',
      'Sanitation and Garbage',
      'Drainage',
      'Streetlights',
      'Public Health',
      'Environment',
      'Transport',
      'Other Public Services'
    ]
  };
}

function validateDatabase(db) {
  const collections = [
    'users',
    'issues',
    'areas',
    'posts',
    'notifications',
    'categories',
    'departments',
    'feedback'
  ];

  if (
    db?.schema !== 2 ||
    !db.disabled ||
    !collections.every(key => Array.isArray(db[key])) ||
    !db.users.some(u => u.active && u.role === 'ADMIN' && u.passwordHash)
  ) {
    throw new Error('Unsupported or incomplete database.');
  }

  return db;
}

export async function initializeStorage() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    await client.query(`
      LOCK TABLE voice2govt_live.app_state
      IN SHARE ROW EXCLUSIVE MODE
    `);

    const result = await client.query(`
      SELECT data
      FROM voice2govt_live.app_state
      WHERE id = 1
    `);

    if (result.rowCount === 0) {
      await client.query(`
        INSERT INTO voice2govt_live.app_state (id, data)
        VALUES (1, $1::jsonb)
      `, [JSON.stringify(firstDatabase())]);
    } else {
      validateDatabase(result.rows[0].data);
    }

    await client.query('COMMIT');

    delete process.env.INITIAL_ADMIN_PASSWORD;
    delete process.env.INITIAL_ADMIN_EMAIL;

    console.log('Neon PostgreSQL storage initialized successfully.');

  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function storageReady() {
  const result = await pool.query(`
    SELECT 1
    FROM voice2govt_live.app_state
    WHERE id = 1
  `);

  if (result.rowCount !== 1) {
    throw new Error('Database not initialized.');
  }
}

export async function readDatabase() {
  const result = await pool.query(`
    SELECT data
    FROM voice2govt_live.app_state
    WHERE id = 1
  `);

  return validateDatabase(result.rows[0]?.data);
}

export async function updateDatabase(mutator) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const result = await client.query(`
      SELECT data
      FROM voice2govt_live.app_state
      WHERE id = 1
      FOR UPDATE
    `);

    const db = validateDatabase(result.rows[0]?.data);
    const output = await mutator(db);

    validateDatabase(db);

    await client.query(`
      UPDATE voice2govt_live.app_state
      SET data = $1::jsonb,
          updated_at = NOW()
      WHERE id = 1
    `, [JSON.stringify(db)]);

    await client.query('COMMIT');

    return output;

  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}