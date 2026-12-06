const { neon } = require('@neondatabase/serverless');
const sql = neon(process.env.DATABASE_URL);
sql`select count(*) from whatsapp_messages;`.then(console.log).catch(console.error);
