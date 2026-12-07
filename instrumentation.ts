/** Start the autonomous company worker with the Node server, not on a page visit. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startCompanyScheduler } = await import("./src/server/companyScheduler");
  startCompanyScheduler();
}
