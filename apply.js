const fs = require('fs');
const { Pool } = require('@neondatabase/serverless');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const content = fs.readFileSync('scripts/044-create-tenant-roles-tables.sql', 'utf8');
  await pool.query(content);
  console.log('Migration applied');
  pool.end();
}
run().catch(console.error);
