import { barberMeta } from "@/lib/barber-meta";

type Props = { params: Promise<{ username: string }>; children: React.ReactNode };
export const generateMetadata = async ({ params }: Pick<Props, "params">) => barberMeta((await params).username, "photos");
export default function Layout({ children }: Props) { return children; }
