const { Pool } = require('@neondatabase/serverless');
const fs = require('fs');

async function run() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const query = fs.readFileSync('scripts/042-create-notification-tables.sql', 'utf8');
    await pool.query(query);
    console.log("Migration successful");
  } catch(e) {
    console.error("Migration failed:", e);
  } finally {
    await pool.end();
  }
}
run();
