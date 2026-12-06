const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function check() {
  try {
    const result = await sql`
      SELECT setting_key, setting_value
      FROM store_settings
      WHERE setting_key LIKE 'profile.%'
    `
    console.log(result);
  } catch(e) {
    console.error(e.message);
  }
}
check();
