/**
 * Makes a user's training schedule count as if it was set up a week ago, so the app asks about
 * trainings that already ended today. For development and end-to-end tests only.
 *
 *   npm run schedule:backdate -w server -- <email>
 */
import { prisma } from '../src/lib/prisma';

const [email] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run schedule:backdate -w server -- <email>');
  process.exit(1);
}
const { count } = await prisma.scheduleSlot.updateMany({
  where: { user: { email: email.toLowerCase() } },
  data: { createdAt: new Date(Date.now() - 7 * 86_400_000) },
});
console.log(`Backdated ${count} planned trainings.`);
await prisma.$disconnect();
