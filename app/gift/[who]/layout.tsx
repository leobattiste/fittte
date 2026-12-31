import { barberMeta } from "@/lib/barber-meta";

type Props = { params: Promise<{ who: string }>; children: React.ReactNode };
export const generateMetadata = async ({ params }: Pick<Props, "params">) => barberMeta((await params).who, "gift");
export default function Layout({ children }: Props) { return children; }
