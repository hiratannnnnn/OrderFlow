import {
  cleanupFixtureStorage,
  cleanupSql,
  runLocalSql,
} from "./support/local-supabase.mjs";

export default async function globalTeardown() {
  await cleanupFixtureStorage();
  runLocalSql(cleanupSql);
}
