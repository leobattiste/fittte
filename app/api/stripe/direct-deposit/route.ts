import { connectErrorResponse, connectResponse, connectService } from "@/lib/stripe-connect";

async function handle(req: Request) {
  try { return connectResponse(await connectService.directDeposit(req)); }
  catch (error) { return connectErrorResponse(error); }
}
export { handle as GET, handle as POST };
