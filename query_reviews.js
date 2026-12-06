const { neon } = require('@neondatabase/serverless');

const sql = neon(process.env.DATABASE_URL);

async function check() {
  try {
    const tableExists = await sql`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'reviews'
      )
    `
    console.log("Table exists:", tableExists);
    
    if (tableExists[0]?.exists) {
      const rows = await sql`SELECT * FROM reviews LIMIT 5`;
      console.log("Rows:", rows);
    }
  } catch(e) {
    console.error(e);
  }
}
check();
