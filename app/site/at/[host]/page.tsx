import { Website, websiteMeta, whoIsAt } from "@/components/barber-website";

/** A barber's website at an address of their own. middleware.ts brings visitors here. */
type Props = { params: Promise<{ host: string }> };
const who = async (p: Props) => whoIsAt(decodeURIComponent((await p.params).host).toLowerCase());
export const generateMetadata = async (p: Props) => websiteMeta(await who(p));
export default async function OwnAddress(p: Props) { return <Website who={await who(p)} away />; }
