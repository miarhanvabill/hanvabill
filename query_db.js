const { neon } = require('@neondatabase/serverless');

async function check() {
  const sql = neon(process.env.DATABASE_URL);
  try {
    const rows = await sql`SELECT setting_key, setting_value FROM store_settings LIMIT 20`;
    console.log("DB Rows:", rows);
  } catch (err) {
    console.error(err);
  }
}
check();
