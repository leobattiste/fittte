import { Website, websiteMeta } from "@/components/barber-website";

type Props = { params: Promise<{ who: string }> };
export const generateMetadata = async ({ params }: Props) => websiteMeta((await params).who);
export default async function BarberWebsite({ params }: Props) { return <Website who={(await params).who} />; }
