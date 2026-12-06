import {
  cleanupFixtureStorage,
  cleanupSql,
  runLocalSql,
  setupFixtureAdministrator,
  setupSql,
} from "./support/local-supabase.mjs";

export default async function globalSetup() {
  await cleanupFixtureStorage();
  runLocalSql(setupSql);
  try {
    await setupFixtureAdministrator();
  } catch (error) {
    await cleanupFixtureStorage();
    runLocalSql(cleanupSql);
    throw error;
  }
}
